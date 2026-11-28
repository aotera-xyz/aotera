/*
 * Pure helpers for Chainlink round history: picking one round per day and realized volatility. Kept free of I/O so the
 * rules are unit tested.
 */

export type Round = { id: bigint; answer: bigint; updatedAt: number };

/**
 * One round per day for `days` days ending at the newest round: entry k is the last round updated at or before
 * newest.updatedAt - (days - k) x 86,400. Returns null when the rounds do not reach back far enough.
 * `rounds` may be in any order.
 */
export function dailyCloses(rounds: Round[], days: number): Round[] | null {
  const sorted = [...rounds].filter((r) => r.answer > 0n && r.updatedAt > 0).sort((a, b) => a.updatedAt - b.updatedAt || (a.id < b.id ? -1 : 1));
  if (sorted.length === 0) return null;
  const newest = sorted[sorted.length - 1];
  const out: Round[] = [];
  let j = 0;
  for (let k = 0; k <= days; k++) {
    const t = newest.updatedAt - (days - k) * 86_400;
    while (j + 1 < sorted.length && sorted[j + 1].updatedAt <= t) j++;
    if (sorted[j].updatedAt > t) return null; // history does not reach this day
    out.push(sorted[j]);
  }
  out[days] = newest;
  return out;
}

/**
 * Annualised realized volatility in percent from daily closes. Crypto trades every day: sqrt(365). Equity feeds do not
 * move when the market is closed, so unchanged days are dropped and the rest annualised with sqrt(252).
 */
export function realizedVol(closes: bigint[], kind: "crypto" | "equity"): { pct: number; returns: number } | null {
  const rets: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i] <= 0n || closes[i - 1] <= 0n) continue;
    if (kind === "equity" && closes[i] === closes[i - 1]) continue;
    rets.push(Math.log(Number(closes[i]) / Number(closes[i - 1])));
  }
  if (rets.length < 5) return null;
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const v = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
  return { pct: Math.sqrt(v) * Math.sqrt(kind === "equity" ? 252 : 365) * 100, returns: rets.length };
}

/** Aggregator round inside its phase (the low 64 bits of a proxy round id) and the phase (the high 16 bits). */
export const phaseOf = (id: bigint) => id >> 64n;
export const aggRoundOf = (id: bigint) => id & 0xffff_ffff_ffff_ffffn;
