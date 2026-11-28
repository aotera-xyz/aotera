"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { encodeFunctionData } from "viem";
import { CHAIN, explorerAddress, explorerTx } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { LEDGER_ABI } from "@/lib/abi";
import { explain, waitForReceipt } from "@/lib/client";
import { STRATEGY_LABEL, runSet, validateInputs } from "@/lib/model/engine";
import { leafToJson, merkleProof } from "@/lib/model/leaf";
import { PRESET_SCENARIOS } from "@/lib/model/paths";
import { MODEL_VERSION, type ScenarioResult, type SetInputs, type SetResult, type StrategyKind } from "@/lib/model/types";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { LineChart, Spark } from "@/components/studio/Charts";
import { ageText, e8, money, pct, signed, tone } from "@/components/studio/fmt";
import { fetchHistory, historySpec, presetInputs, useFeeds, type FeedRow, type HistoryAnswer } from "@/components/studio/useMarket";

/*
 * The scenario matrix (core object = a SCENARIO SET). One strategy and one rule-based agent run across every path at once;
 * rows compare each path with simply holding; the selected row opens its charts, cost breakdown, decision log and the exact
 * record the ledger contract would check. Everything is computed in this browser from the inputs shown (src/lib/model).
 */

const STRATS: StrategyKind[] = ["protective-put", "covered-call", "collar"];
const DAYS = [14, 30, 45, 60];

export function Studio() {
  const { feeds, error: feedErr } = useFeeds();
  const [uid, setUid] = useState("eth");
  const [hist, setHist] = useState<HistoryAnswer | null>(null);
  const [histErr, setHistErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<SetInputs | null>(null);
  const [run, setRun] = useState<SetResult | null>(null);
  const [runKey, setRunKey] = useState(0);
  const [sel, setSel] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const touchedVolRef = useRef(false);
  const touchedAnyRef = useRef(false);
  const feed: FeedRow | null = feeds?.find((f) => f.id === uid) ?? null;
  const sample = !feeds && Boolean(feedErr);

  const doRun = useCallback((i: SetInputs) => {
    const p = validateInputs(i);
    if (p) {
      setProblem(p);
      return;
    }
    try {
      setRun(runSet(i));
      setProblem(null);
      setTouched(false);
      setRunKey((k) => k + 1);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "The set could not be computed.");
    }
  }, []);

  // First run: as soon as prices (or their failure) are known. History is added when it arrives.
  if (!draft && (feeds || feedErr)) {
    const i = presetInputs(feeds?.find((f) => f.id === "eth") ?? null, null);
    setDraft(i);
    doRun(i);
  }

  // History for the selected underlying and term (realized volatility + replay path).
  const days = draft?.days ?? 30;
  useEffect(() => {
    if (!feed) return;
    let dead = false;
    fetchHistory(feed.id, days)
      .then((h) => {
        if (dead) return;
        setHistErr(null);
        setHist(h);
        setDraft((d) => {
          if (!d || d.underlying.feed !== feed.feed.toLowerCase() || d.days !== h.days) return d;
          const next: SetInputs = { ...d, scenarios: [...d.scenarios.filter((s) => s.kind !== "history"), historySpec(h)] };
          if (d.vol.source === "realized" || !touchedVolRef.current) next.vol = h.vol ? { source: "realized", pct: Math.round(h.vol.pct * 10) / 10, window: h.days } : d.vol;
          if (!touchedAnyRef.current) doRun(next);
          return next;
        });
      })
      .catch((e) => !dead && (setHist(null), setHistErr(e instanceof Error ? e.message : "History could not be read.")));
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed?.id, feed?.feed, days]);

  const edit = (f: (d: SetInputs) => SetInputs) => {
    touchedAnyRef.current = true;
    setTouched(true);
    setDraft((d) => (d ? f(d) : d));
  };

  const pickUnderlying = (id: string) => {
    const f = feeds?.find((x) => x.id === id);
    if (!f || !draft) return;
    setUid(id);
    setHist(null);
    touchedAnyRef.current = false;
    touchedVolRef.current = false;
    const next = presetInputs(f, null, draft.days);
    next.strategy = draft.strategy;
    next.capitalUsd = draft.capitalUsd;
    next.ratePct = draft.ratePct;
    next.rules = draft.rules;
    setDraft(next);
    doRun(next);
  };

  if (!draft || !run) {
    return (
      <div className="card card-pad" data-testid="studio-loading">
        <p className="m-0 text-[var(--muted)]">Reading the newest Chainlink rounds on {CHAIN.name}…</p>
      </div>
    );
  }
  const s = run.scenarios[Math.min(sel, run.scenarios.length - 1)];
  return (
    <div className="grid gap-6" data-testid="studio">
      <Controls draft={draft} feeds={feeds} feed={feed} uid={uid} sample={sample} hist={hist} histErr={histErr} onPick={pickUnderlying} edit={edit} touchedVolRef={touchedVolRef} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-orange" onClick={() => doRun(draft)} data-testid="run">
          Run the matrix
        </button>
        {touched ? <span className="chip warn">Inputs changed: run again to update the results</span> : <span className="chip good">Results match the inputs above</span>}
        {problem ? (
          <span className="chip bad" role="alert" data-testid="problem">
            {problem}
          </span>
        ) : null}
      </div>
      <SetSummary run={run} />
      <Matrix key={runKey} run={run} sel={sel} onSel={setSel} />
      <Detail key={`${runKey}-${sel}`} run={run} s={s} />
      <Publish run={run} />
    </div>
  );
}

function Num({ label, value, onChange, step = 1, min, max, suffix, testid }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; suffix?: string; testid?: string }) {
  return (
    <label className="field">
      <span>
        {label}
        {suffix ? ` (${suffix})` : ""}
      </span>
      <input className="input" type="number" inputMode="decimal" value={Number.isFinite(value) ? value : ""} step={step} min={min} max={max} onChange={(e) => onChange(Number(e.target.value))} data-testid={testid} />
    </label>
  );
}

function Controls({
  draft,
  feeds,
  feed,
  uid,
  sample,
  hist,
  histErr,
  onPick,
  edit,
  touchedVolRef,
}: {
  draft: SetInputs;
  feeds: FeedRow[] | null;
  feed: FeedRow | null;
  uid: string;
  sample: boolean;
  hist: HistoryAnswer | null;
  histErr: string | null;
  onPick: (id: string) => void;
  edit: (f: (d: SetInputs) => SetInputs) => void;
  touchedVolRef: { current: boolean };
}) {
  const r = draft.rules;
  const setRule = (k: keyof SetInputs["rules"], v: number) => edit((d) => ({ ...d, rules: { ...d.rules, [k]: v } }));
  const has = (id: string) => draft.scenarios.some((x) => x.id === id);
  const toggle = (id: string) =>
    edit((d) => {
      if (d.scenarios.some((x) => x.id === id)) return { ...d, scenarios: d.scenarios.filter((x) => x.id !== id) };
      const preset = PRESET_SCENARIOS.find((p) => p.id === id);
      if (preset) return { ...d, scenarios: [...d.scenarios.filter((x) => x.id !== "history"), { ...preset }, ...d.scenarios.filter((x) => x.id === "history")] };
      if (id === "history" && hist) return { ...d, scenarios: [...d.scenarios, historySpec(hist)] };
      return d;
    });
  const custom = draft.scenarios.find((x) => x.id === "custom");
  const withPut = draft.strategy !== "covered-call";
  const withCall = draft.strategy !== "protective-put";
  return (
    <div className="card card-pad grid gap-6" data-testid="controls">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="grid gap-3">
          <p className="label m-0">Underlying (Chainlink on {CHAIN.name})</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Underlying">
            {(feeds ?? []).map((f) => (
              <button key={f.id} type="button" className={`chip ${uid === f.id ? "orange" : ""}`} aria-pressed={uid === f.id} onClick={() => onPick(f.id)} data-testid={`u-${f.id}`}>
                {f.label}
              </button>
            ))}
            {!feeds && !sample ? <span className="chip">reading feeds…</span> : null}
          </div>
          {feed ? (
            <p className="m-0 text-[13px] text-[var(--muted)]" data-testid="spot">
              Entry price <b className="num text-white">${e8(BigInt(draft.underlying.spotE8))}</b> = round <span className="num">{draft.underlying.anchorRound}</span> of{" "}
              <a className="link" href={explorerAddress(feed.feed)} target="_blank" rel="noreferrer">
                {feed.label} feed
              </a>
              , updated {ageText(feed.updatedAt)}.{feed.kind === "equity" ? " US market hours: no updates at weekends." : ""}
            </p>
          ) : sample ? (
            <p className="m-0 text-[13px]" data-testid="spot">
              <span className="chip warn">Sample data</span> Prices could not be read, so a sample entry price of ${e8(BigInt(draft.underlying.spotE8))} is used. No feed, no rounds: the ledger will not check its prices.
            </p>
          ) : null}
        </div>
        <div className="grid gap-3">
          <p className="label m-0">Strategy</p>
          <div className="seg" role="group" aria-label="Strategy">
            {STRATS.map((k) => (
              <button key={k} type="button" aria-pressed={draft.strategy === k} onClick={() => edit((d) => ({ ...d, strategy: k }))} data-testid={`s-${k}`}>
                {STRATEGY_LABEL[k]}
              </button>
            ))}
          </div>
          <p className="m-0 text-[13px] text-[var(--muted)]">
            {draft.strategy === "protective-put"
              ? "Hold the asset and buy a put below the price: a floor, paid for with a premium."
              : draft.strategy === "covered-call"
                ? "Hold the asset and sell a call above the price: a premium received, the upside past the strike given away."
                : "Hold the asset, buy a put below and sell a call above: the call's premium pays part of the floor."}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Num label="Virtual capital" suffix="USD" value={draft.capitalUsd} step={100} onChange={(v) => edit((d) => ({ ...d, capitalUsd: Math.round(v) }))} testid="capital" />
        <label className="field">
          <span>Days to expiry</span>
          <select className="select" value={draft.days} onChange={(e) => edit((d) => ({ ...d, days: Number(e.target.value), scenarios: d.scenarios.filter((x) => x.kind !== "history") }))} data-testid="days">
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <Num label="Rate" suffix="%" value={draft.ratePct} step={0.25} onChange={(v) => edit((d) => ({ ...d, ratePct: v }))} testid="rate" />
        <Num
          label={draft.vol.source === "realized" ? "Volatility, realized" : "Volatility, by hand"}
          suffix="%"
          value={draft.vol.pct}
          step={1}
          onChange={(v) => {
            touchedVolRef.current = true;
            edit((d) => ({ ...d, vol: { source: "manual", pct: v } }));
          }}
          testid="vol"
        />
        {withPut ? <Num label="Put below entry" suffix="%" value={r.putOtmPct} step={0.5} onChange={(v) => setRule("putOtmPct", v)} testid="put-otm" /> : null}
        {withCall ? <Num label="Call above entry" suffix="%" value={r.callOtmPct} step={0.5} onChange={(v) => setRule("callOtmPct", v)} testid="call-otm" /> : null}
      </div>
      <p className="m-0 -mt-3 text-[12px] text-[var(--faint)]" data-testid="vol-source">
        {draft.vol.source === "realized" && hist?.vol
          ? `Volatility source: realized over the last ${hist.days} daily Chainlink closes (${hist.vol.returns} returns, annualised ${feed?.kind === "equity" ? "with 252 trading days; closed days skipped" : "with 365 days"}). Edit it to use your own value.`
          : histErr
            ? `History unavailable (${histErr}); volatility is set by hand.`
            : "Volatility set by hand. It is an input to the model, not a forecast."}
      </p>

      <div>
        <p className="label m-0 mb-3">Agent rules (rule-based code, no model decides)</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Num label="R1 volatility cap" suffix="%, 0 = none" value={r.volCapPct} step={5} onChange={(v) => setRule("volCapPct", v)} testid="vol-cap" />
          <Num label="R2 premium budget" suffix="% of capital" value={r.budgetPct} step={0.5} onChange={(v) => setRule("budgetPct", v)} testid="budget" />
          <Num label="R4 cover" suffix="% of holding" value={r.coverPct} step={5} min={1} max={100} onChange={(v) => setRule("coverPct", Math.round(v))} testid="cover" />
          <Num label="R5 sell the put at" suffix="x premium, 0 = off" value={r.takeProfitX} step={0.5} onChange={(v) => setRule("takeProfitX", v)} testid="take" />
        </div>
      </div>

      <div>
        <p className="label m-0 mb-3">Price paths in this set</p>
        <div className="flex flex-wrap gap-2">
          {PRESET_SCENARIOS.map((p) => (
            <button key={p.id} type="button" className={`chip ${has(p.id) ? "orange" : ""}`} aria-pressed={has(p.id)} onClick={() => toggle(p.id)} data-testid={`p-${p.id}`}>
              {p.label} {p.movePct ? pct(p.movePct, 0) : ""}
            </button>
          ))}
          <button type="button" className={`chip ${has("history") ? "orange" : ""}`} aria-pressed={has("history")} disabled={!hist || hist.days !== draft.days} onClick={() => toggle("history")} data-testid="p-history">
            {hist && hist.days === draft.days ? `Last ${hist.days} days, real` : "Real history: loading"}
          </button>
          <label className="chip gap-2">
            <input type="checkbox" checked={Boolean(custom)} onChange={(e) => edit((d) => (e.target.checked ? { ...d, scenarios: [...d.scenarios, { id: "custom", kind: "custom", label: "Custom", movePct: -20 }] } : { ...d, scenarios: d.scenarios.filter((x) => x.id !== "custom") }))} data-testid="p-custom" />
            Custom
            {custom ? (
              <input className="input h-7 w-[76px] px-2" type="number" value={custom.movePct ?? 0} onChange={(e) => edit((d) => ({ ...d, scenarios: d.scenarios.map((x) => (x.id === "custom" ? { ...x, movePct: Number(e.target.value) } : x)) }))} aria-label="Custom end move in percent" data-testid="custom-move" />
            ) : null}
            {custom ? "%" : ""}
          </label>
        </div>
      </div>
    </div>
  );
}

function SetSummary({ run }: { run: SetResult }) {
  const i = run.inputs;
  return (
    <div className="card card-pad grid gap-4" data-testid="set-summary">
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip orange">{STRATEGY_LABEL[i.strategy]}</span>
        <span className="chip">{i.underlying.label}</span>
        <span className="chip">{i.days} days</span>
        <span className="chip">${i.capitalUsd.toLocaleString("en-US")} virtual</span>
        <span className={`chip ${run.hedged ? "good" : "warn"}`} data-testid="gate">
          {run.hedged ? "Gate passed: legs opened" : "Gate blocked: holding only"}
        </span>
        {!i.underlying.feed ? <span className="chip warn">Sample data</span> : null}
      </div>
      <ol className="log" data-rows="">
        {run.setDecisions.map((d, k) => (
          <li key={k}>
            <span className="rule-id">{d.rule}</span>
            <span className="stage label self-center">{d.stage}</span>
            <div className="body">
              <p className="m-0 text-[14px]">
                <span className={d.verdict === "block" ? "neg" : d.verdict === "pass" ? "pos" : ""}>{d.verdict.toUpperCase()}</span> · {d.text}
              </p>
              <p className="m-0 mt-1 text-[12px] text-[var(--muted)]">{d.inputs.map(([a, b]) => `${a}: ${b}`).join(" · ")}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="m-0 text-[12px] text-[var(--faint)]">
        Premiums are modelled with Black-Scholes from the inputs above. They are not market quotes, and no options venue is assumed on {CHAIN.name}. Simulated results are not future
        results and not advice.
      </p>
    </div>
  );
}

function Matrix({ run, sel, onSel }: { run: SetResult; sel: number; onSel: (i: number) => void }) {
  const maxAbs = Math.max(1, ...run.scenarios.map((s) => Math.max(Math.abs(s.metrics.holdPnl), Math.abs(s.metrics.strategyPnl))));
  return (
    <section className="card overflow-hidden" id="matrix" data-testid="matrix">
      <div className="flex flex-wrap items-baseline justify-between gap-3 px-5 pt-5">
        <h2 className="t-h3 m-0">Scenario matrix</h2>
        <p className="m-0 text-[12px] text-[var(--faint)]">Select a row for its charts, costs and decision log. Results in USD at expiry, simulated.</p>
      </div>
      <div className="matrix-wrap mt-3">
        <table className="matrix">
          <thead>
            <tr>
              <th>Path</th>
              <th>End move</th>
              <th>Hold only</th>
              <th>Strategy</th>
              <th>vs hold</th>
              <th>Premium</th>
              <th>Max drawdown</th>
              <th style={{ textAlign: "left" }}>Decided by</th>
            </tr>
          </thead>
          <tbody data-rows="">
            {run.scenarios.map((s, i) => (
              <tr key={s.spec.id} aria-selected={i === sel} onClick={() => onSel(i)} tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSel(i))} data-testid={`row-${s.spec.id}`}>
                <td>
                  <div className="flex items-center gap-3">
                    <Spark values={s.series.map((p) => p.price)} w={74} h={24} />
                    <span className="sc-name">{s.spec.label}</span>
                  </div>
                </td>
                <td className={tone(s.metrics.endMovePct)}>{pct(s.metrics.endMovePct)}</td>
                <td className={tone(s.metrics.holdPnl)}>{signed(s.metrics.holdPnl)}</td>
                <td className={tone(s.metrics.strategyPnl)}>
                  {signed(s.metrics.strategyPnl)}
                  <span className="bar-cell" aria-hidden="true">
                    <i style={{ left: s.metrics.strategyPnl < 0 ? `${50 - (Math.abs(s.metrics.strategyPnl) / maxAbs) * 50}%` : "50%", width: `${(Math.abs(s.metrics.strategyPnl) / maxAbs) * 50}%`, background: s.metrics.strategyPnl < 0 ? "var(--bad)" : "var(--good)" }} />
                  </span>
                </td>
                <td className={tone(s.metrics.diff)} data-testid={`diff-${s.spec.id}`}>
                  {signed(s.metrics.diff)}
                </td>
                <td>{s.metrics.premiumPaid ? `-${money(s.metrics.premiumPaid)}` : s.metrics.premiumReceived ? `+${money(s.metrics.premiumReceived)}` : "—"}</td>
                <td>
                  {s.metrics.maxDdHold.toFixed(1)} % → {s.metrics.maxDdStrategy.toFixed(1)} %
                </td>
                <td className="rule">{s.metrics.decidedBy}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Detail({ run, s }: { run: SetResult; s: ScenarioResult }) {
  const [tab, setTab] = useState<"value" | "price" | "log" | "record">("value");
  const i = run.inputs;
  const m = s.metrics;
  const putK = Number(run.putStrike) / 1e8;
  const callK = Number(run.callStrike) / 1e8;
  const refs = [
    ...(run.hedged && run.putStrike > 0n ? [{ value: putK, label: `put ${putK.toFixed(2)}`, color: "#8fe3a8" }] : []),
    ...(run.hedged && run.callStrike > 0n ? [{ value: callK, label: `call ${callK.toFixed(2)}`, color: "#ffc36b" }] : []),
  ];
  const proof = merkleProof(run.leaves, s.leaf.index);
  return (
    <section className="card card-pad grid gap-5" data-testid="detail">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="label m-0">Scenario {s.leaf.index + 1} of {run.scenarios.length}</p>
          <h3 className="t-h2 m-0 mt-2 text-[34px] sm:text-[44px]">{s.spec.label}</h3>
          <p className="m-0 mt-2 text-[13px] text-[var(--muted)]">
            {s.spec.kind === "history"
              ? `The real day-by-day move of ${i.underlying.label} over the last ${i.days} days (Chainlink rounds ${s.spec.rounds?.[0]} to ${s.spec.rounds?.[i.days]}), replayed from today's entry price.`
              : `A constructed stress path: ${s.spec.movePct ?? 0} % by day ${i.days}. A shape to test against, not a forecast.`}
          </p>
        </div>
        <div className="tabs" role="tablist">
          {(
            [
              ["value", "Value vs hold"],
              ["price", "Price and strikes"],
              ["log", "Decision log"],
              ["record", "On-chain record"],
            ] as const
          ).map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`chip ${tab === k ? "orange" : ""}`} onClick={() => setTab(k)} data-testid={`tab-${k}`}>
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat k="Hold only" v={signed(m.holdPnl)} cls={tone(m.holdPnl)} />
        <Stat k="Strategy" v={signed(m.strategyPnl)} cls={tone(m.strategyPnl)} testid="stat-strategy" />
        <Stat k="Strategy vs hold" v={signed(m.diff)} cls={tone(m.diff)} />
        <Stat k="End price" v={`$${e8(s.leaf.sT)}`} sub={pct(m.endMovePct)} />
      </div>

      {tab === "value" ? (
        <LineChart
          testid="chart-value"
          series={[
            { values: s.series.map((p) => p.hold), color: "rgba(255,255,255,.55)", label: "Holding only (USD)", dash: "5 5" },
            { values: s.series.map((p) => p.strategy), color: "#ff3b0e", width: 2.4, label: `${STRATEGY_LABEL[i.strategy]} (USD, legs marked to model)` },
          ]}
          fmt={(v) => `${v < 0 ? "-" : ""}$${Math.abs(v) >= 1000 ? `${(Math.abs(v) / 1000).toFixed(1)}k` : Math.abs(v).toFixed(0)}`}
        />
      ) : null}
      {tab === "price" ? (
        <LineChart
          testid="chart-price"
          series={[{ values: s.series.map((p) => p.price), color: "#ffffff", label: `${i.underlying.label} path` }, ...(run.hedged && run.putStrike > 0n ? [{ values: s.series.map((p) => p.putTimeValue * 10), color: "rgba(255,59,14,.7)", label: "Put time value x10 (decays to 0)", width: 1.4 }] : [])]}
          refs={refs}
          fmt={(v) => v.toFixed(v < 10 ? 2 : 0)}
        />
      ) : null}
      {tab === "log" ? (
        <ol className="log" data-rows="" data-testid="log">
          {[...run.setDecisions, ...s.decisions].map((d, k) => (
            <li key={k}>
              <span className="num text-[12px] text-[var(--faint)]">day {d.day}</span>
              <span className="rule-id">{d.rule}</span>
              <div className="body">
                <p className="m-0 text-[14px]">
                  <span className="label mr-2">{d.stage}</span>
                  {d.text}
                  {d.cashUsd !== undefined && Math.abs(d.cashUsd) > 0.004 ? <b className={`num ml-2 ${tone(d.cashUsd)}`}>{signed(d.cashUsd)}</b> : null}
                </p>
                <p className="m-0 mt-1 text-[12px] text-[var(--muted)]">{d.inputs.map(([a, b]) => `${a}: ${b}`).join(" · ")}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {tab === "record" ? (
        <div className="grid gap-3" data-testid="record">
          <p className="m-0 text-[13px] text-[var(--muted)]">
            The exact numbers the ledger contract hashes for this scenario. Its arithmetic (hold, legs, strategy) and the Chainlink rounds it cites are recomputed on chain when anyone
            verifies or disputes it.
          </p>
          <pre className="m-0 max-h-[320px] overflow-auto rounded-lg bg-[#0b0704] p-4 text-[11.5px] leading-relaxed" data-testid="leaf-json">
            {JSON.stringify({ ...leafToJson(s.leaf), proof }, null, 2)}
          </pre>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" data-testid="costs">
        <Stat k="Premium paid" v={m.premiumPaid ? `-${money(m.premiumPaid)}` : "—"} sub={m.premiumPaid ? `of which time value ${money(Math.max(0, m.premiumPaid - Math.max(0, (Number(run.putStrike) - Number(s.leaf.s0)) / 1e8) * (Number(run.hedgedUnits) / 1e18)))}` : undefined} />
        <Stat k="Premium received" v={m.premiumReceived ? `+${money(m.premiumReceived)}` : "—"} />
        <Stat k="Time value lost" v={m.timeValuePaid ? `-${money(m.timeValuePaid)}` : "—"} sub="decays to zero by expiry" />
        <Stat k="Put paid out" v={m.putPayout ? `+${money(m.putPayout)}` : "—"} sub={m.exitDay !== null ? `sold early on day ${m.exitDay}` : undefined} />
        <Stat k="Call owed" v={m.callOwed ? `-${money(m.callOwed)}` : "—"} />
      </div>
      <p className="m-0 text-[12px] text-[var(--faint)]">Simulated with virtual capital. Venue fees, spreads and slippage are not modelled. Not a recorded trade and not a forecast.</p>
    </section>
  );
}

function Stat({ k, v, sub, cls = "", testid }: { k: string; v: string; sub?: string; cls?: string; testid?: string }) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-[#140d08] p-4">
      <p className="m-0 text-[11px] text-[var(--faint)]">{k}</p>
      <p className={`num m-0 mt-1 text-[18px] ${cls}`} data-testid={testid}>
        {v}
      </p>
      {sub ? <p className="m-0 mt-1 text-[11px] text-[var(--faint)]">{sub}</p> : null}
    </div>
  );
}

function Publish({ run }: { run: SetResult }) {
  const w = useWallet();
  const { open } = useWalletModal();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; tx?: string } | null>(null);
  const live = ledgerLive();
  const bytes = new TextEncoder().encode(run.inputsText).length;
  const bundle = useMemo(
    () =>
      JSON.stringify(
        {
          app: "aotera",
          model: MODEL_VERSION,
          inputs: run.inputsText,
          inputsHash: run.inputsHash,
          root: run.root,
          scenarios: run.scenarios.map((s, i) => ({ label: s.spec.label, leaf: leafToJson(s.leaf), leafHash: run.leaves[i], proof: merkleProof(run.leaves, i) })),
        },
        null,
        2,
      ),
    [run],
  );
  const download = () => {
    const url = URL.createObjectURL(new Blob([bundle], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `aotera-set-${run.root.slice(2, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const publish = async () => {
    if (!w.address) return open();
    setBusy(true);
    setMsg(null);
    try {
      if (!w.onChain) await w.switchNetwork();
      const data = encodeFunctionData({ abi: LEDGER_ABI, functionName: "publish", args: [run.root, run.scenarios.length, MODEL_VERSION, 0n, run.inputsText] });
      const tx = await w.sendTransaction({ to: CONTRACTS.ledger, data });
      setMsg({ ok: true, text: "Sent. Waiting for the block…", tx });
      const rc = await waitForReceipt(tx);
      setMsg(rc.ok ? { ok: true, text: "Published. It appears on the ledger page within a minute.", tx } : { ok: false, text: "The transaction failed.", tx });
    } catch (e) {
      setMsg({ ok: false, text: explain(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card card-pad grid gap-4" data-testid="publish">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="t-h3 m-0">Commit this set before anyone sees the outcome</h3>
        <span className="chip">{bytes.toLocaleString("en-US")} bytes of inputs · {run.scenarios.length} scenarios</span>
      </div>
      <dl className="kv m-0">
        <dt>Merkle root</dt>
        <dd data-testid="root">{run.root}</dd>
        <dt>Inputs hash</dt>
        <dd>{run.inputsHash}</dd>
        <dt>Ledger</dt>
        <dd>
          {live ? (
            <a className="link" href={explorerAddress(CONTRACTS.ledger)} target="_blank" rel="noreferrer">
              {CONTRACTS.ledger}
            </a>
          ) : (
            "AoteraScenarioLedger is not deployed yet"
          )}
        </dd>
      </dl>
      <p className="m-0 text-[13px] text-[var(--muted)]">
        Publishing writes the root and the full inputs text to {CHAIN.name} (gas in ETH, no funds). Anyone can then rebuild every scenario from that text, verify one against the root on
        chain, or dispute the set if a scenario&apos;s numbers do not add up. It records a simulation; it is not a trade.
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={`btn btn-orange ${busy ? "running" : ""}`} onClick={publish} disabled={!live || busy} data-testid="publish-btn">
          {!live ? "Ledger not deployed yet" : w.address ? (busy ? "Publishing…" : "Publish on the ledger") : "Connect wallet to publish"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={download} data-testid="download">
          Download the set (JSON)
        </button>
        <Link className="btn btn-ghost" href="/sets">
          Open the ledger
        </Link>
      </div>
      {msg ? (
        <p className={`m-0 text-[13px] ${msg.ok ? "pos" : "neg"}`} role="status" data-testid="publish-msg">
          {msg.text}{" "}
          {msg.tx ? (
            <a className="link" href={explorerTx(msg.tx)} target="_blank" rel="noreferrer">
              View transaction
            </a>
          ) : null}
        </p>
      ) : null}
    </section>
  );
}

