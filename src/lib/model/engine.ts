import { bsCall, bsPut, premiumE8 } from "./bs";
import { buildPath } from "./paths";
import { COLLAR, COVERED_CALL, HEDGED, PROTECTIVE_PUT, PUT_CLOSED_EARLY, holdPnl, inputsHashOf, leafHash, merkleRoot, strategyPnl } from "./leaf";
import { MODEL_VERSION, type DayPoint, type Decision, type LeafScenario, type ScenarioResult, type ScenarioSpec, type SetInputs, type SetResult, type StrategyKind } from "./types";

/*
 * The scenario matrix: one strategy, one set of rule-based decisions, many price paths. Deterministic: the same inputs
 * text always gives the same leaves and root, which is what the ledger contract commits.
 *
 * The agent is a fixed list of rules (no model decides anything):
 *   R1 Gate, volatility cap    open the option legs only when the volatility input <= cap
 *   R2 Gate, premium budget    open them only when the net premium <= budget % of capital
 *   R3 Strike                  put at entry x (1 - putOtm), call at entry x (1 + callOtm)
 *   R4 Size                    legs cover coverPct of the holding
 *   R5 Exit, take the floor    sell the put early once its modelled value >= takeProfitX x premium (0 = off)
 *   R6 Expiry                  settle at intrinsic value on the last day
 */

const ZERO_ADDR = "0x0000000000000000000000000000000000000000" as const;
const KIND_CODE: Record<StrategyKind, number> = { "protective-put": PROTECTIVE_PUT, "covered-call": COVERED_CALL, collar: COLLAR };
export const STRATEGY_LABEL: Record<StrategyKind, string> = {
  "protective-put": "Protective put",
  "covered-call": "Covered call",
  collar: "Collar",
};
const usd = (e8: bigint) => Number(e8) / 1e8;
const fmt = (n: number, d = 2) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Canonical text of the inputs: fixed key order, no whitespace. This exact text is hashed and published. */
export function canonicalInputs(i: SetInputs): string {
  const o = {
    app: "aotera",
    model: i.model,
    underlying: { label: i.underlying.label, feed: i.underlying.feed.toLowerCase(), anchorRound: i.underlying.anchorRound, spotE8: i.underlying.spotE8, spotAt: i.underlying.spotAt },
    strategy: i.strategy,
    capitalUsd: i.capitalUsd,
    days: i.days,
    ratePct: i.ratePct,
    vol: i.vol.window ? { source: i.vol.source, pct: i.vol.pct, window: i.vol.window } : { source: i.vol.source, pct: i.vol.pct },
    rules: {
      putOtmPct: i.rules.putOtmPct,
      callOtmPct: i.rules.callOtmPct,
      coverPct: i.rules.coverPct,
      volCapPct: i.rules.volCapPct,
      budgetPct: i.rules.budgetPct,
      takeProfitX: i.rules.takeProfitX,
    },
    scenarios: i.scenarios.map((s) =>
      s.kind === "history" ? { id: s.id, kind: s.kind, label: s.label, rounds: s.rounds, answers: s.answers } : { id: s.id, kind: s.kind, label: s.label, movePct: s.movePct ?? 0 },
    ),
  };
  return JSON.stringify(o);
}

/** Range checks shared by the studio form, the API and the chain reader. Returns the first problem, or null. */
export function validateInputs(i: SetInputs): string | null {
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (i.app !== "aotera" || i.model !== MODEL_VERSION) return "Unknown model version.";
  if (!(i.strategy in KIND_CODE)) return "Unknown strategy.";
  if (!/^[0-9]{1,20}$/.test(i.underlying.spotE8) || BigInt(i.underlying.spotE8) <= 0n) return "Entry price must be a positive number.";
  if (BigInt(i.underlying.spotE8) > 10n ** 20n) return "Entry price is out of range.";
  if (i.underlying.feed && !/^0x[0-9a-f]{40}$/.test(i.underlying.feed)) return "Feed must be an address.";
  if (!/^[0-9]{1,30}$/.test(i.underlying.anchorRound)) return "Anchor round must be a round id.";
  if (!num(i.capitalUsd) || !Number.isInteger(i.capitalUsd) || i.capitalUsd < 100 || i.capitalUsd > 100_000_000) return "Virtual capital must be a whole number from 100 to 100,000,000.";
  if (!Number.isInteger(i.days) || i.days < 2 || i.days > 120) return "Days to expiry must be 2 to 120.";
  if (!num(i.ratePct) || i.ratePct < 0 || i.ratePct > 20) return "Rate must be 0 to 20 %.";
  if (!num(i.vol.pct) || i.vol.pct < 1 || i.vol.pct > 400) return "Volatility must be 1 to 400 %.";
  const r = i.rules;
  if (!num(r.putOtmPct) || r.putOtmPct < 0 || r.putOtmPct > 60) return "Put distance must be 0 to 60 %.";
  if (!num(r.callOtmPct) || r.callOtmPct < 0.5 || r.callOtmPct > 200) return "Call distance must be 0.5 to 200 %.";
  if (!Number.isInteger(r.coverPct) || r.coverPct < 1 || r.coverPct > 100) return "Cover must be 1 to 100 %.";
  if (!num(r.volCapPct) || r.volCapPct < 0 || r.volCapPct > 400) return "Volatility cap must be 0 to 400 %.";
  if (!num(r.budgetPct) || r.budgetPct < 0 || r.budgetPct > 100) return "Premium budget must be 0 to 100 %.";
  if (!num(r.takeProfitX) || r.takeProfitX < 0 || r.takeProfitX > 50) return "Take-the-floor multiple must be 0 to 50.";
  if (i.scenarios.length < 1 || i.scenarios.length > 12) return "A set holds 1 to 12 scenarios.";
  const ids = new Set<string>();
  for (const s of i.scenarios) {
    if (!/^[a-z0-9-]{1,24}$/.test(s.id) || ids.has(s.id)) return "Scenario ids must be short and unique.";
    ids.add(s.id);
    if (s.label.length < 1 || s.label.length > 40) return "Scenario names must be 1 to 40 characters.";
    if (s.kind === "history") {
      if (!i.underlying.feed) return "A history scenario needs a Chainlink feed.";
      if (s.rounds?.length !== i.days + 1 || s.answers?.length !== i.days + 1) return "A history scenario needs one round per day.";
      if (s.rounds.some((x) => !/^[0-9]{1,30}$/.test(x)) || s.answers.some((x) => !/^[0-9]{1,30}$/.test(x) || BigInt(x) <= 0n)) return "History rounds must be positive numbers.";
    } else if (!num(s.movePct) || (s.movePct ?? 0) < -90 || (s.movePct ?? 0) > 300) return "Scenario moves must be -90 to 300 %.";
  }
  return null;
}

export function runSet(inputs: SetInputs): SetResult {
  const problem = validateInputs(inputs);
  if (problem) throw new Error(problem);
  const inputsText = canonicalInputs(inputs);
  const inputsHash = inputsHashOf(inputsText);
  const kind = KIND_CODE[inputs.strategy];
  const withPut = kind !== COVERED_CALL;
  const withCall = kind !== PROTECTIVE_PUT;
  const s0E8 = BigInt(inputs.underlying.spotE8);
  const s0 = usd(s0E8);
  const { days, ratePct } = inputs;
  const volPct = inputs.vol.pct;
  const r = inputs.rules;
  const units = (BigInt(inputs.capitalUsd) * 10n ** 26n) / s0E8;
  const coverBps = r.coverPct * 100;
  const hedgedUnitsAll = (units * BigInt(coverBps)) / 10_000n;
  const unitsF = Number(units) / 1e18;

  // R3: strikes (rounded to whole cents so they read cleanly).
  const putStrike = withPut ? (BigInt(Math.round(s0 * (1 - r.putOtmPct / 100) * 100)) * 1_000_000n) : 0n;
  const callStrike = withCall ? (BigInt(Math.round(s0 * (1 + r.callOtmPct / 100) * 100)) * 1_000_000n) : 0n;
  const bs = (strike: bigint, d: number, spot = s0) => ({ spot, strike: usd(strike), days: d, ratePct, volPct });
  let putPremium = withPut ? premiumE8(bsPut(bs(putStrike, days))) : 0n;
  let callPremium = withCall ? premiumE8(bsCall(bs(callStrike, days))) : 0n;
  if (withPut && putPremium > putStrike) putPremium = putStrike;
  if (withCall && callPremium > s0E8) callPremium = s0E8;

  const setDecisions: Decision[] = [];
  const vin: [string, string][] = [
    ["volatility", `${fmt(volPct, 1)} % (${inputs.vol.source === "realized" ? `realized, ${inputs.vol.window ?? days} days of Chainlink rounds` : "set by hand"})`],
    ["cap", r.volCapPct > 0 ? `${fmt(r.volCapPct, 1)} %` : "none"],
  ];
  const volOk = r.volCapPct <= 0 || volPct <= r.volCapPct;
  setDecisions.push({
    day: 0,
    rule: "R1",
    stage: "Gate",
    verdict: volOk ? "pass" : "block",
    text: volOk ? "Volatility is within the cap: the agent may open the option legs." : "Volatility is above the cap: the agent opens nothing and simply holds.",
    inputs: vin,
  });
  const hedgedF = Number(hedgedUnitsAll) / 1e18;
  const netPremiumUsd = (usd(putPremium) - usd(callPremium)) * hedgedF;
  const budgetUsd = (r.budgetPct / 100) * inputs.capitalUsd;
  const budgetOk = r.budgetPct <= 0 || netPremiumUsd <= budgetUsd;
  if (volOk) {
    setDecisions.push({
      day: 0,
      rule: "R2",
      stage: "Gate",
      verdict: budgetOk ? "pass" : "block",
      text: budgetOk ? "The net premium fits the budget." : "The net premium is over budget: the agent opens nothing and simply holds.",
      inputs: [
        ["net premium", `$${fmt(netPremiumUsd)}`],
        ["budget", r.budgetPct > 0 ? `$${fmt(budgetUsd)} (${fmt(r.budgetPct, 1)} % of capital)` : "none"],
      ],
    });
  }
  const hedged = volOk && budgetOk;
  if (hedged) {
    const sIn: [string, string][] = [["entry", `$${fmt(s0)}`]];
    if (withPut) sIn.push(["put strike", `$${fmt(usd(putStrike))} (${fmt(r.putOtmPct, 1)} % below)`], ["put premium", `$${fmt(usd(putPremium), 4)} per unit`]);
    if (withCall) sIn.push(["call strike", `$${fmt(usd(callStrike))} (${fmt(r.callOtmPct, 1)} % above)`], ["call premium", `$${fmt(usd(callPremium), 4)} per unit`]);
    sIn.push(["model", `Black-Scholes, ${days} days, rate ${fmt(ratePct, 2)} %, vol ${fmt(volPct, 1)} %`]);
    setDecisions.push({ day: 0, rule: "R3", stage: "Strike", verdict: "set", text: "Strikes set from the entry price.", inputs: sIn });
    setDecisions.push({
      day: 0,
      rule: "R4",
      stage: "Size",
      verdict: "set",
      text: `Legs cover ${r.coverPct} % of the holding.`,
      inputs: [
        ["holding", `${fmt(unitsF, 6)} units ($${fmt(inputs.capitalUsd, 0)} virtual)`],
        ["covered", `${fmt(hedgedF, 6)} units`],
      ],
      cashUsd: -netPremiumUsd,
    });
  } else {
    putPremium = 0n;
    callPremium = 0n;
  }
  const hedgedUnits = hedged ? hedgedUnitsAll : 0n;

  const scenarios: ScenarioResult[] = inputs.scenarios.map((spec, index) =>
    runScenario({ spec, index, inputs, kind, withPut, withCall, hedged, units, coverBps: hedged ? coverBps : 0, hedgedF: hedged ? hedgedF : 0, s0E8, putStrike, callStrike, putPremium, callPremium }),
  );
  const leaves = scenarios.map((s) => leafHash(inputsHash, s.leaf));
  return { inputs, inputsText, inputsHash, units, hedgedUnits, hedged, putStrike, callStrike, putPremium, callPremium, setDecisions, scenarios, leaves, root: merkleRoot(leaves) };
}

type Ctx = {
  spec: ScenarioSpec;
  index: number;
  inputs: SetInputs;
  kind: number;
  withPut: boolean;
  withCall: boolean;
  hedged: boolean;
  units: bigint;
  coverBps: number;
  hedgedF: number;
  s0E8: bigint;
  putStrike: bigint;
  callStrike: bigint;
  putPremium: bigint;
  callPremium: bigint;
};

function runScenario(c: Ctx): ScenarioResult {
  const { inputs, spec } = c;
  const { days, ratePct } = inputs;
  const volPct = inputs.vol.pct;
  const pricesE8 = buildPath(spec, c.s0E8, days);
  const s0 = usd(c.s0E8);
  const K = usd(c.putStrike);
  const C = usd(c.callStrike);
  const pp = usd(c.putPremium);
  const cp = usd(c.callPremium);
  const unitsF = Number(c.units) / 1e18;
  const decisions: Decision[] = [];
  const tp = inputs.rules.takeProfitX;
  let exitDay: number | null = null;
  let exitValueE8 = 0n;
  let crossedPut = false;
  let crossedCall = false;
  const series: DayPoint[] = [];
  for (let d = 0; d <= days; d++) {
    const S = usd(pricesE8[d]);
    const left = days - d;
    let putV = 0;
    let putTV = 0;
    if (c.withPut && c.hedged) {
      if (exitDay !== null) putV = usd(exitValueE8);
      else {
        putV = d === days ? Math.max(K - S, 0) : bsPut({ spot: S, strike: K, days: left, ratePct, volPct });
        putTV = Math.max(putV - Math.max(K - S, 0), 0);
        // R5: take the floor early (never on the entry day, never on expiry day: R6 settles that).
        if (tp > 0 && d > 0 && d < days && putV >= tp * pp && pp > 0) {
          exitDay = d;
          exitValueE8 = premiumE8(putV);
          putV = usd(exitValueE8);
          putTV = 0;
          decisions.push({
            day: d,
            rule: "R5",
            stage: "Exit",
            verdict: "fire",
            text: `The put's modelled value reached ${fmt(tp, 1)}x the premium: the agent sells it and keeps the proceeds.`,
            inputs: [
              ["price", `$${fmt(S)}`],
              ["put value", `$${fmt(putV, 4)} per unit (${fmt(putV / pp, 2)}x)`],
              ["days left", String(left)],
            ],
            cashUsd: putV * c.hedgedF,
          });
        }
      }
    }
    let callV = 0;
    if (c.withCall && c.hedged) callV = d === days ? Math.max(S - C, 0) : bsCall({ spot: S, strike: C, days: left, ratePct, volPct });
    if (c.hedged && d > 0 && d < days) {
      if (c.withPut && !crossedPut && S < K) {
        crossedPut = true;
        decisions.push({ day: d, rule: "—", stage: "Observe", verdict: "note", text: "Price fell below the put strike: the floor is now in the money.", inputs: [["price", `$${fmt(S)}`], ["strike", `$${fmt(K)}`]] });
      }
      if (c.withCall && !crossedCall && S > C) {
        crossedCall = true;
        decisions.push({ day: d, rule: "—", stage: "Observe", verdict: "note", text: "Price rose above the call strike: upside past it now goes to the call buyer.", inputs: [["price", `$${fmt(S)}`], ["strike", `$${fmt(C)}`]] });
      }
    }
    const hold = unitsF * (S - s0);
    const strategy = hold + (c.withPut && c.hedged ? c.hedgedF * (putV - pp) : 0) + (c.withCall && c.hedged ? c.hedgedF * (cp - callV) : 0);
    series.push({ day: d, price: S, hold, strategy, putValue: putV, putTimeValue: putTV });
  }
  const sT = pricesE8[days];
  const ST = usd(sT);
  const history = spec.kind === "history";
  const feed = (inputs.underlying.feed || "0x0000000000000000000000000000000000000000") as `0x${string}`;
  const leaf: LeafScenario = {
    index: c.index,
    strategy: c.kind,
    flags: (c.hedged ? HEDGED : 0) | (exitDay !== null ? PUT_CLOSED_EARLY : 0),
    coverBps: c.coverBps,
    units: c.units,
    s0: c.s0E8,
    sT,
    putStrike: c.putStrike,
    putPremium: c.putPremium,
    putExitValue: exitValueE8,
    callStrike: c.callStrike,
    callPremium: c.callPremium,
    feed: inputs.underlying.feed ? feed : ZERO_ADDR,
    anchorRound: BigInt(inputs.underlying.anchorRound || "0"),
    fromRound: history ? BigInt(spec.rounds![0]) : 0n,
    toRound: history ? BigInt(spec.rounds![days]) : 0n,
    holdPnl: 0n,
    strategyPnl: 0n,
  };
  leaf.holdPnl = holdPnl(leaf);
  leaf.strategyPnl = strategyPnl(leaf);

  // R6: expiry.
  const putPayout = c.withPut && c.hedged ? (exitDay !== null ? usd(exitValueE8) : Math.max(K - ST, 0)) : 0;
  const callOwed = c.withCall && c.hedged ? Math.max(ST - C, 0) : 0;
  if (c.hedged) {
    const ins: [string, string][] = [["end price", `$${fmt(ST)}`]];
    if (c.withPut) ins.push(["put", exitDay !== null ? `sold on day ${exitDay}` : ST < K ? `pays $${fmt(K - ST)} per unit` : "expires worthless"]);
    if (c.withCall) ins.push(["call", ST > C ? `owes $${fmt(ST - C)} per unit` : "expires worthless"]);
    decisions.push({
      day: days,
      rule: "R6",
      stage: "Expiry",
      verdict: "settle",
      text: "Expiry: open legs settle at intrinsic value.",
      inputs: ins,
      cashUsd: (exitDay === null ? putPayout : 0) * c.hedgedF - callOwed * c.hedgedF,
    });
  } else {
    decisions.push({ day: days, rule: "R1", stage: "Expiry", verdict: "hold", text: "No legs were opened: the result is the holding alone.", inputs: [["end price", `$${fmt(ST)}`]] });
  }

  const maxDd = (vals: number[]) => {
    let peak = -Infinity;
    let dd = 0;
    for (const v of vals) {
      peak = Math.max(peak, v);
      if (peak > 0) dd = Math.max(dd, (peak - v) / peak);
    }
    return dd * 100;
  };
  const cap = inputs.capitalUsd;
  const hp = usd(leaf.holdPnl);
  const spnl = usd(leaf.strategyPnl);
  const premiumPaid = c.withPut && c.hedged ? pp * c.hedgedF : 0;
  const premiumReceived = c.withCall && c.hedged ? cp * c.hedgedF : 0;
  const intrinsic0 = Math.max(K - s0, 0);
  const timeValuePaid = c.withPut && c.hedged ? (pp - intrinsic0) * c.hedgedF - (exitDay !== null ? Math.max(usd(exitValueE8) - Math.max(K - usd(pricesE8[exitDay]), 0), 0) * c.hedgedF : 0) : 0;
  let decidedBy: string;
  if (!c.hedged) decidedBy = `${c.inputs.rules.volCapPct > 0 && volPct > c.inputs.rules.volCapPct ? "R1" : "R2"} gate blocked: same as holding`;
  else if (exitDay !== null) decidedBy = `R5 sold the put on day ${exitDay}`;
  else if (c.withPut && ST < K) decidedBy = `R6 put paid $${fmt((K - ST) * c.hedgedF)}`;
  else if (c.withCall && ST > C) decidedBy = `R6 call capped the gain at $${fmt(C)}`;
  else decidedBy = c.withCall && !c.withPut ? "R6 call expired: premium kept" : "R6 legs expired worthless";
  return {
    spec,
    pricesE8,
    series,
    decisions,
    leaf,
    metrics: {
      endMovePct: (ST / s0 - 1) * 100,
      holdPnl: hp,
      strategyPnl: spnl,
      diff: spnl - hp,
      premiumPaid,
      premiumReceived,
      putPayout: putPayout * c.hedgedF,
      callOwed: callOwed * c.hedgedF,
      timeValuePaid,
      maxDdHold: maxDd(series.map((p) => cap + p.hold)),
      maxDdStrategy: maxDd(series.map((p) => cap + p.strategy)),
      exitDay,
      decidedBy,
    },
  };
}

/** Default inputs for a price read from a feed (or a sample price). */
export function defaultInputs(u: SetInputs["underlying"], volPct: number, volSource: "realized" | "manual", window?: number): SetInputs {
  return {
    app: "aotera",
    model: MODEL_VERSION,
    underlying: u,
    strategy: "protective-put",
    capitalUsd: 10_000,
    days: 30,
    ratePct: 4,
    vol: window ? { source: volSource, pct: Math.round(volPct * 10) / 10, window } : { source: volSource, pct: Math.round(volPct * 10) / 10 },
    rules: { putOtmPct: 5, callOtmPct: 8, coverPct: 100, volCapPct: 150, budgetPct: 6, takeProfitX: 3 },
    scenarios: [],
  };
}
