import type { ScenarioSpec } from "./types";

/*
 * Price paths. Constructed paths are plain formulas of x = day / days, so anyone can recompute them; they are stress
 * shapes, not forecasts. A small fixed wobble (zero at both ends) keeps them from being straight lines. "history"
 * replays the real day-by-day move of Chainlink rounds from today's entry price.
 */

const wobble = (x: number, amp: number) => amp * Math.sin(6 * Math.PI * x) * Math.sin(Math.PI * x);

/** Price relative to entry (1 = entry) on day x in [0, 1]. */
export function shape(spec: ScenarioSpec, x: number): number {
  const m = (spec.movePct ?? 0) / 100;
  switch (spec.kind) {
    case "crash": // most of the fall in the first third
      return 1 + m * (1 - Math.pow(1 - x, 3)) + wobble(x, 0.012);
    case "slide":
    case "drift":
    case "custom":
      return 1 + m * x + wobble(x, 0.015);
    case "chop": // swings, ends where it started (plus movePct)
      return 1 + m * x + 0.07 * Math.sin(4 * Math.PI * x);
    case "dip": // falls 18 % by mid-term, then recovers to movePct
      return x <= 0.5 ? 1 - 0.18 * Math.sin(Math.PI * x) : 0.82 + (1 + m - 0.82) * ((x - 0.5) / 0.5) ** 2;
    case "rally": // most of the rise in the last third
      return 1 + m * Math.pow(x, 3) + wobble(x, 0.012);
    default:
      return 1;
  }
}

/** Daily prices (8 decimals) for days + 1 points, day 0 = entry. */
export function buildPath(spec: ScenarioSpec, s0E8: bigint, days: number): bigint[] {
  if (spec.kind === "history") {
    const a = (spec.answers ?? []).map((v) => BigInt(v));
    if (a.length !== days + 1 || a.some((v) => v <= 0n)) throw new Error("History path needs one positive answer per day.");
    // s0 * a_i / a_0, rounded half up: the same rounding the contract accepts (within half a unit).
    return a.map((ai) => (s0E8 * ai * 2n + a[0]) / (2n * a[0]));
  }
  const s0 = Number(s0E8);
  const out: bigint[] = [];
  for (let d = 0; d <= days; d++) {
    const f = d === 0 ? 1 : shape(spec, d / days);
    out.push(d === 0 ? s0E8 : BigInt(Math.max(1, Math.round(s0 * Math.max(f, 0.0001)))));
  }
  return out;
}

/** Preset scenario specs of a new set (history is added when real rounds are available). */
export const PRESET_SCENARIOS: ScenarioSpec[] = [
  { id: "crash", kind: "crash", label: "Crash", movePct: -30 },
  { id: "slide", kind: "slide", label: "Slow slide", movePct: -12 },
  { id: "dip", kind: "dip", label: "Dip and recover", movePct: 4 },
  { id: "chop", kind: "chop", label: "Chop", movePct: 0 },
  { id: "drift", kind: "drift", label: "Drift up", movePct: 12 },
  { id: "rally", kind: "rally", label: "Rally", movePct: 30 },
];
