/*
 * Black-Scholes for European options, no dividends. Model version 1 of Aotera.
 * Inputs are explicit and shown on the page: spot, strike, days to expiry (calendar, /365), risk-free rate and
 * volatility (annualised). The result is a MODELLED premium, never a market quote: no options venue is assumed on
 * Robinhood Chain.
 */

/** Standard normal CDF, Graeme West (2005) double-precision version of Hart's algorithm (|error| < 1e-14). */
export function normCdf(x: number): number {
  const z = Math.abs(x);
  let c: number;
  if (z > 37) {
    c = 0;
  } else {
    const e = Math.exp((-z * z) / 2);
    if (z < 7.07106781186547) {
      let n = 3.52624965998911e-2 * z + 0.700383064443688;
      n = n * z + 6.37396220353165;
      n = n * z + 33.912866078383;
      n = n * z + 112.079291497871;
      n = n * z + 221.213596169931;
      n = n * z + 220.206867912376;
      let d = 8.83883476483184e-2 * z + 1.75566716318264;
      d = d * z + 16.064177579207;
      d = d * z + 86.7807322029461;
      d = d * z + 296.564248779674;
      d = d * z + 637.333633378831;
      d = d * z + 793.826512519948;
      d = d * z + 440.413735824752;
      c = (e * n) / d;
    } else {
      let b = z + 0.65;
      b = z + 4 / b;
      b = z + 3 / b;
      b = z + 2 / b;
      b = z + 1 / b;
      c = e / b / 2.506628274631;
    }
  }
  return x > 0 ? 1 - c : c;
}

export type BsInput = { spot: number; strike: number; days: number; ratePct: number; volPct: number };

function d12({ spot, strike, days, ratePct, volPct }: BsInput) {
  const t = days / 365;
  const v = volPct / 100;
  const r = ratePct / 100;
  const sq = v * Math.sqrt(t);
  const d1 = (Math.log(spot / strike) + (r + (v * v) / 2) * t) / sq;
  return { d1, d2: d1 - sq, t, r };
}

/** Modelled put value per unit. At or after expiry (days <= 0) or with zero volatility it is the discounted intrinsic. */
export function bsPut(i: BsInput): number {
  if (i.days <= 0) return Math.max(i.strike - i.spot, 0);
  if (i.volPct <= 0) return Math.max(i.strike * Math.exp((-i.ratePct / 100) * (i.days / 365)) - i.spot, 0);
  const { d1, d2, t, r } = d12(i);
  return i.strike * Math.exp(-r * t) * normCdf(-d2) - i.spot * normCdf(-d1);
}

/** Modelled call value per unit. */
export function bsCall(i: BsInput): number {
  if (i.days <= 0) return Math.max(i.spot - i.strike, 0);
  if (i.volPct <= 0) return Math.max(i.spot - i.strike * Math.exp((-i.ratePct / 100) * (i.days / 365)), 0);
  const { d1, d2, t, r } = d12(i);
  return i.spot * normCdf(d1) - i.strike * Math.exp(-r * t) * normCdf(d2);
}

/** Premiums are rounded to 1/10,000 of a dollar before they enter a scenario, so tiny floating-point differences
 *  between JavaScript engines cannot change the committed integer. Returns the 8-decimal integer. */
export function premiumE8(value: number): bigint {
  if (!Number.isFinite(value) || value <= 0) return 0n;
  return BigInt(Math.round(value * 1e4)) * 10_000n;
}
