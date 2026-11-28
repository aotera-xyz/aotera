import { test } from "node:test";
import assert from "node:assert/strict";
import { bsCall, bsPut, normCdf, premiumE8 } from "./bs";
import { buildPath, PRESET_SCENARIOS } from "./paths";
import { canonicalInputs, defaultInputs, runSet, validateInputs } from "./engine";
import { holdPnl, inputsHashOf, leafHash, merkleProof, merkleRoot, rootFromProof, strategyPnl, leafFromJson, leafToJson } from "./leaf";
import type { LeafScenario, SetInputs } from "./types";

const near = (a: number, b: number, eps: number) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test("normal CDF", () => {
  near(normCdf(0), 0.5, 1e-15);
  near(normCdf(1.96), 0.9750021048517795, 1e-12);
  near(normCdf(-3), 0.0013498980316301, 1e-13);
  near(normCdf(8), 1, 1e-14);
});

test("Black-Scholes textbook values and put-call parity", () => {
  const i = { spot: 100, strike: 100, days: 365, ratePct: 5, volPct: 20 };
  near(bsCall(i), 10.450583572185565, 1e-9);
  near(bsPut(i), 5.573526022256971, 1e-9);
  const j = { spot: 1700, strike: 1615, days: 30, ratePct: 4, volPct: 55 };
  near(bsCall(j) - bsPut(j), 1700 - 1615 * Math.exp(-0.04 * (30 / 365)), 1e-9);
  assert.equal(bsPut({ ...i, days: 0, spot: 90 }), 10);
  assert.equal(premiumE8(61.23456789), 6_123_460_000n);
  assert.equal(premiumE8(-1), 0n);
});

/* Same scenario as forge test_known_numbers_protective_put (contracts/test/AoteraScenarioLedger.t.sol). */
function put(index: number, sT: bigint): LeafScenario {
  const s: LeafScenario = {
    index,
    strategy: 1,
    flags: 1,
    coverBps: 10_000,
    units: 5n * 10n ** 18n,
    s0: 2_000n * 10n ** 8n,
    sT,
    putStrike: 1_900n * 10n ** 8n,
    putPremium: 6_123_450_000n,
    putExitValue: 0n,
    callStrike: 0n,
    callPremium: 0n,
    feed: "0x2e234DAe75C793f67A35089C9d99245E1C58470b",
    anchorRound: 100n,
    fromRound: 0n,
    toRound: 0n,
    holdPnl: 0n,
    strategyPnl: 0n,
  };
  s.holdPnl = holdPnl(s);
  s.strategyPnl = strategyPnl(s);
  return s;
}

test("payoff arithmetic equals the contract's known numbers", () => {
  const crash = put(0, 1_400n * 10n ** 8n);
  assert.equal(crash.holdPnl, -3_000n * 10n ** 8n);
  assert.equal(crash.strategyPnl, -3_000n * 10n ** 8n + 2_500n * 10n ** 8n - 30_617_250_000n);
  const rally = put(4, 2_600n * 10n ** 8n);
  assert.equal(rally.strategyPnl, 3_000n * 10n ** 8n - 30_617_250_000n);
  // truncation toward zero on a negative leg
  const odd: LeafScenario = { ...put(1, 199_999_999_999n), units: 3n };
  assert.equal(holdPnl(odd), 0n); // -1 * 3 / 1e18 -> 0, not -1
});

test("leaf hash and root match the Solidity test vector", () => {
  const ih = inputsHashOf('{"v":1,"underlying":"ETH / USD","days":30}');
  const set = [1_400n, 1_850n, 2_000n, 2_200n, 2_600n].map((p, i) => put(i, p * 10n ** 8n));
  const leaves = set.map((s) => leafHash(ih, s));
  const root = merkleRoot(leaves);
  // Constant asserted on the Solidity side too: forge test_parity_root_with_site.
  assert.equal(root, PARITY_ROOT);
  for (let i = 0; i < leaves.length; i++) assert.equal(rootFromProof(leaves[i], merkleProof(leaves, i)), root);
});

const PARITY_ROOT = "0x5f158caa7e33fe309765cd6965bcfbba273d97d72972ce18388ad2c7618c0468";

test("merkle proofs for odd sizes", () => {
  for (const n of [1, 2, 3, 5, 7, 12, 33]) {
    const leaves = Array.from({ length: n }, (_, i) => leafHash(inputsHashOf(String(i)), put(i, 1_000n * 10n ** 8n)));
    const root = merkleRoot(leaves);
    for (let i = 0; i < n; i++) assert.equal(rootFromProof(leaves[i], merkleProof(leaves, i)), root);
  }
});

function baseInputs(): SetInputs {
  const i = defaultInputs({ label: "ETH / USD", feed: "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9", anchorRound: "18446744073709555605", spotE8: "167255682377", spotAt: 1795000000 }, 55, "realized", 30);
  i.scenarios = PRESET_SCENARIOS;
  return i;
}

test("runSet is deterministic and every scenario leaf verifies", () => {
  const a = runSet(baseInputs());
  const b = runSet(JSON.parse(canonicalInputs(baseInputs())));
  assert.equal(a.root, b.root);
  assert.equal(a.inputsText, b.inputsText);
  assert.equal(a.scenarios.length, 6);
  assert.ok(a.hedged);
  for (const s of a.scenarios) {
    assert.equal(s.leaf.strategyPnl, strategyPnl(s.leaf));
    assert.equal(s.leaf.holdPnl, holdPnl(s.leaf));
    // float series ends near the integer result
    near(s.series.at(-1)!.strategy, s.metrics.strategyPnl, 0.05);
    assert.ok(s.decisions.some((d) => d.rule === "R6" || d.rule === "R5"));
  }
  const crash = a.scenarios[0];
  assert.ok(crash.metrics.strategyPnl > crash.metrics.holdPnl, "the put cushions a crash");
  const rally = a.scenarios[5];
  assert.ok(rally.metrics.strategyPnl < rally.metrics.holdPnl, "the put costs its premium in a rally");
});

test("gate blocks: strategy equals holding", () => {
  const i = baseInputs();
  i.rules.volCapPct = 40;
  const r = runSet(i);
  assert.equal(r.hedged, false);
  for (const s of r.scenarios) {
    assert.equal(s.leaf.strategyPnl, s.leaf.holdPnl);
    assert.equal(s.leaf.putPremium, 0n);
    assert.match(s.metrics.decidedBy, /R1 gate/);
  }
});

test("take the floor early fires in a crash and the leaf records it", () => {
  const i = baseInputs();
  i.rules.takeProfitX = 2;
  const r = runSet(i);
  const crash = r.scenarios[0];
  assert.notEqual(crash.metrics.exitDay, null);
  assert.equal(crash.leaf.flags, 3);
  assert.ok(crash.leaf.putExitValue > 0n);
});

test("covered call and collar", () => {
  for (const k of ["covered-call", "collar"] as const) {
    const i = baseInputs();
    i.strategy = k;
    const r = runSet(i);
    assert.ok(r.callPremium > 0n);
    const rally = r.scenarios[5];
    assert.ok(rally.metrics.strategyPnl < rally.metrics.holdPnl, "the call caps a rally");
    if (k === "collar") assert.ok(r.putStrike < r.callStrike);
  }
});

test("history path replays the real move with half-up rounding", () => {
  const spec = { id: "history", kind: "history" as const, label: "Last 2 days", rounds: ["1", "2", "3"], answers: ["180000000000", "160000000000", "150000000000"] };
  const p = buildPath(spec, 200_000_000_000n, 2);
  assert.deepEqual(p, [200_000_000_000n, 177_777_777_778n, 166_666_666_667n]);
  const i = baseInputs();
  i.days = 2;
  i.scenarios = [spec];
  const r = runSet(i);
  assert.equal(r.scenarios[0].leaf.fromRound, 1n);
  assert.equal(r.scenarios[0].leaf.toRound, 3n);
});

test("validation", () => {
  const i = baseInputs();
  assert.equal(validateInputs(i), null);
  assert.match(validateInputs({ ...i, days: 1 }) ?? "", /Days/);
  assert.match(validateInputs({ ...i, capitalUsd: 50 }) ?? "", /capital/);
  assert.match(validateInputs({ ...i, scenarios: [] }) ?? "", /1 to 12/);
  assert.match(validateInputs({ ...i, underlying: { ...i.underlying, feed: "0xZZ" } }) ?? "", /Feed/);
  assert.throws(() => runSet({ ...i, ratePct: 50 }));
});

test("leaf JSON roundtrip", () => {
  const s = put(2, 2_000n * 10n ** 8n);
  assert.deepEqual(leafFromJson(leafToJson(s)), s);
});
