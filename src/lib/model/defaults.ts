import type { ScenarioSpec, SetInputs } from "./types";
import { defaultInputs } from "./engine";
import { PRESET_SCENARIOS } from "./paths";

/* Default set inputs shared by the home page and the studio, so both show the same numbers for the same reads. */

export type FeedRow = { id: string; label: string; feed: string; kind: "crypto" | "equity"; description: string | null; roundId: string; answerE8: string; updatedAt: number };
export type HistoryAnswer = { id: string; days: number; rounds: string[]; answers: string[]; times: number[]; vol: { pct: number; returns: number } | null; scannedRounds: number; readAt: number };

/** Used only when no feed can be read: a clearly labelled sample price, no feed, no rounds. */
export const SAMPLE = { id: "sample", label: "Sample (ETH-like)", spotE8: "170000000000", volPct: 60 };

/** Inputs of a fresh set for a feed (or the sample), with the presets and, when available, the history replay. */
export function presetInputs(feed: FeedRow | null, hist: HistoryAnswer | null, days = 30): SetInputs {
  const u = feed
    ? { label: feed.label, feed: feed.feed.toLowerCase(), anchorRound: feed.roundId, spotE8: feed.answerE8, spotAt: feed.updatedAt }
    : { label: SAMPLE.label, feed: "", anchorRound: "0", spotE8: SAMPLE.spotE8, spotAt: 0 };
  const realized = hist?.vol?.pct;
  const inputs = realized ? defaultInputs(u, realized, "realized", hist!.days) : defaultInputs(u, SAMPLE.volPct, "manual");
  inputs.days = days;
  const sc: ScenarioSpec[] = PRESET_SCENARIOS.map((s) => ({ ...s }));
  if (feed && hist && hist.rounds.length === days + 1) sc.push(historySpec(hist));
  inputs.scenarios = sc;
  return inputs;
}

export function historySpec(h: HistoryAnswer): ScenarioSpec {
  return { id: "history", kind: "history", label: `Last ${h.days} days, replayed`, rounds: h.rounds, answers: h.answers };
}

/** Adds the history replay row and, unless the volatility was set by hand, the realized volatility of that history. */
export function withHistory(d: SetInputs, h: HistoryAnswer, takeVol = true): SetInputs {
  const next: SetInputs = { ...d, scenarios: [...d.scenarios.filter((s) => s.kind !== "history"), historySpec(h)] };
  if (takeVol) next.vol = h.vol ? { source: "realized", pct: Math.round(h.vol.pct * 10) / 10, window: h.days } : d.vol;
  return next;
}

/** The studio's default set once history has arrived (protective put, 30 days); the home page shows exactly this. */
export function studioDefault(feed: FeedRow | null, hist: HistoryAnswer | null): SetInputs {
  const base = presetInputs(feed, null);
  return feed && hist && hist.days === base.days ? withHistory(base, hist) : base;
}
