"use client";

import { useEffect, useState } from "react";
import { UNDERLYINGS } from "@/config/feeds";
import type { FeedRow, HistoryAnswer } from "@/lib/model/defaults";

/* Live market inputs for the studio: newest Chainlink rounds (/api/feeds) and day-by-day history (/api/history). */

export { SAMPLE, historySpec, presetInputs, studioDefault, withHistory, type FeedRow, type HistoryAnswer } from "@/lib/model/defaults";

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

export const feedLabel = (id: string) => UNDERLYINGS.find((u) => u.id === id)?.label ?? id;
