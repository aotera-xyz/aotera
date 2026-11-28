import { test } from "node:test";
import assert from "node:assert/strict";
import { runSet } from "./engine";
import { presetInputs, studioDefault, withHistory, type FeedRow, type HistoryAnswer } from "./defaults";

const feed: FeedRow = { id: "eth", label: "ETH / USD", feed: "0x" + "ab".repeat(20), kind: "crypto", description: "ETH / USD", roundId: "18446744073709552000", answerE8: "166408000000", updatedAt: 1_795_000_000 };
const hist: HistoryAnswer = {
  id: "eth",
  days: 30,
  rounds: Array.from({ length: 31 }, (_, i) => String(18446744073709551000n + BigInt(i))),
  answers: Array.from({ length: 31 }, (_, i) => String(Math.round((2335.32 - i * 22.37) * 1e8))),
  times: Array.from({ length: 31 }, (_, i) => 1_792_400_000 + i * 86_400),
  vol: { pct: 62.986, returns: 30 },
  scannedRounds: 400,
  readAt: 1_795_000_000,
};

test("home hero and studio default compute the same set from the same reads", () => {
  // Studio: opens with presetInputs(feed, null), then applies the history read while untouched.
  const studio = runSet(withHistory(presetInputs(feed, null), hist, true));
  const home = runSet(studioDefault(feed, hist));
  assert.deepEqual(home.inputs, studio.inputs);
  assert.equal(home.root, studio.root);
  for (const [i, s] of home.scenarios.entries()) {
    assert.equal(s.metrics.strategyPnl, studio.scenarios[i].metrics.strategyPnl);
    assert.equal(s.metrics.holdPnl, studio.scenarios[i].metrics.holdPnl);
  }
  assert.equal(home.inputs.vol.source, "realized");
  assert.equal(home.inputs.vol.pct, 63);
  assert.equal(home.scenarios.at(-1)?.spec.kind, "history");
});

test("without history the home falls back to the hand-set sample volatility, labelled manual", () => {
  const i = studioDefault(feed, null);
  assert.equal(i.vol.source, "manual");
  assert.equal(i.scenarios.some((s) => s.kind === "history"), false);
});
