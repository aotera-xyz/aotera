"use client";

import { useEffect, useState } from "react";
import { UNDERLYINGS } from "@/config/feeds";
import type { ScenarioSpec, SetInputs } from "@/lib/model/types";
import { defaultInputs } from "@/lib/model/engine";
import { PRESET_SCENARIOS } from "@/lib/model/paths";

/* Live market inputs for the studio: newest Chainlink rounds (/api/feeds) and day-by-day history (/api/history). */

export type FeedRow = { id: string; label: string; feed: string; kind: "crypto" | "equity"; description: string | null; roundId: string; answerE8: string; updatedAt: number };
export type HistoryAnswer = { id: string; days: number; rounds: string[]; answers: string[]; times: number[]; vol: { pct: number; returns: number } | null; scannedRounds: number; readAt: number };

/** Used only when no feed can be read: a clearly labelled sample price, no feed, no rounds. */
export const SAMPLE = { id: "sample", label: "Sample (ETH-like)", spotE8: "170000000000", volPct: 60 };

export function useFeeds() {
  const [feeds, setFeeds] = useState<FeedRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    const load = () =>
      fetch("/api/feeds", { cache: "no-store" })
        .then((r) => r.json().then((b) => ({ ok: r.ok, b })))
        .then(({ ok, b }) => {
          if (dead) return;
          if (ok && Array.isArray(b.feeds)) {
            setFeeds(b.feeds);
            setError(null);
          } else setError(b?.error ?? "Prices could not be read.");
        })
        .catch(() => !dead && setError("Prices could not be read."));
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 60_000);
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, []);
  return { feeds, error };
}

export async function fetchHistory(id: string, days: number): Promise<HistoryAnswer> {
  const r = await fetch(`/api/history?id=${encodeURIComponent(id)}&days=${days}`, { cache: "no-store" });
  const b = await r.json().catch(() => null);
  if (!r.ok || !b?.rounds) throw new Error(b?.error ?? "History could not be read.");
  return b as HistoryAnswer;
}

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

export const feedLabel = (id: string) => UNDERLYINGS.find((u) => u.id === id)?.label ?? id;
