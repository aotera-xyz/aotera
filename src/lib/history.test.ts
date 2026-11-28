import { test } from "node:test";
import assert from "node:assert/strict";
import { aggRoundOf, dailyCloses, phaseOf, realizedVol, type Round } from "./history";

const day = 86_400;
const r = (id: number, answer: number, t: number): Round => ({ id: BigInt(id), answer: BigInt(answer), updatedAt: t });

test("one round per day, last at or before each boundary", () => {
  const T = 1_800_000_000;
  const rounds = [r(1, 100, T - 3 * day - 10), r(2, 101, T - 2 * day - 5), r(3, 102, T - 2 * day + 5), r(4, 103, T - day), r(5, 104, T - 100), r(6, 105, T)];
  const c = dailyCloses(rounds, 3)!;
  assert.deepEqual(c.map((x) => Number(x.id)), [1, 2, 4, 6]);
  assert.equal(dailyCloses(rounds, 4), null, "not enough history");
  assert.equal(dailyCloses([], 2), null);
});

test("realized volatility", () => {
  const flat = Array.from({ length: 31 }, () => 100n);
  assert.equal(realizedVol(flat, "crypto")!.pct, 0);
  const alt = Array.from({ length: 31 }, (_, i) => (i % 2 ? 110n : 100n));
  const v = realizedVol(alt, "crypto")!;
  assert.ok(v.pct > 150 && v.pct < 200, String(v.pct));
  // equity: closed days dropped
  const eq = [100n, 100n, 101n, 101n, 102n, 103n, 103n, 104n, 105n];
  assert.equal(realizedVol(eq, "equity")!.returns, 5);
  assert.equal(realizedVol([100n, 101n], "crypto"), null);
});

test("round id parts", () => {
  const id = (1n << 64n) + 3989n;
  assert.equal(phaseOf(id), 1n);
  assert.equal(aggRoundOf(id), 3989n);
});
