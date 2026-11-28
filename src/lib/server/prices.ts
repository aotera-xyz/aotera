import "server-only";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { UNDERLYINGS, type Underlying } from "@/config/feeds";
import { FEED_ABI } from "@/lib/abi";
import { aggRoundOf, dailyCloses, realizedVol, type Round } from "@/lib/history";
import { memo, multicall } from "@/lib/server/chainread";

/* Chainlink reads for the studio: the newest round of every listed feed, and day-by-day history with realized volatility. */

export type Latest = Underlying & { description: string | null; roundId: string; answerE8: string; updatedAt: number } ;

const latestData = encodeFunctionData({ abi: FEED_ABI, functionName: "latestRoundData" });
const descData = encodeFunctionData({ abi: FEED_ABI, functionName: "description" });
const roundData = (id: bigint) => encodeFunctionData({ abi: FEED_ABI, functionName: "getRoundData", args: [id] });

function decodeRound(raw: string | null): Round | null {
  if (!raw) return null;
  try {
    const [id, answer, , updatedAt] = decodeFunctionResult({ abi: FEED_ABI, functionName: "latestRoundData", data: raw as `0x${string}` }) as readonly [bigint, bigint, bigint, bigint, bigint];
    return answer > 0n && updatedAt > 0n ? { id, answer, updatedAt: Number(updatedAt) } : null;
  } catch {
    return null;
  }
}

async function readAllLatest(): Promise<Latest[]> {
  const calls = UNDERLYINGS.flatMap((u) => [
    { to: u.feed, data: latestData },
    { to: u.feed, data: descData },
  ]);
  const raw = await multicall(calls);
  const out: Latest[] = [];
  UNDERLYINGS.forEach((u, i) => {
    const r = decodeRound(raw[2 * i]);
    if (!r) return;
    let description: string | null = null;
    try {
      description = raw[2 * i + 1] ? (decodeFunctionResult({ abi: FEED_ABI, functionName: "description", data: raw[2 * i + 1] as `0x${string}` }) as string) : null;
    } catch {
      description = null;
    }
    out.push({ ...u, description, roundId: r.id.toString(), answerE8: r.answer.toString(), updatedAt: r.updatedAt });
  });
  if (out.length === 0) throw new Error("No feed could be read.");
  return out;
}

export const latestAll = memo(20_000, () => readAllLatest());

export type History = {
  id: string;
  label: string;
  feed: string;
  kind: Underlying["kind"];
  days: number;
  rounds: string[];
  answers: string[];
  times: number[];
  vol: { pct: number; returns: number } | null;
  scannedRounds: number;
  readAt: number;
};

/** Walks back from the newest round in chunks until the history covers `days` + 1 day boundaries (one phase only). */
async function readHistory(u: Underlying, days: number): Promise<History> {
  const head = decodeRound((await multicall([{ to: u.feed, data: latestData }]))[0]);
  if (!head) throw new Error("Feed unreadable.");
  const rounds: Round[] = [head];
  const since = head.updatedAt - (days + 1) * 86_400;
  let next = head.id - 1n;
  const floor = head.id - aggRoundOf(head.id) + 1n; // first round of this phase
  for (let step = 0; step < 20 && next >= floor; step++) {
    const ids: bigint[] = [];
    for (let k = 0; k < 120 && next >= floor; k++) ids.push(next--);
    const raw = await multicall(ids.map((id) => ({ to: u.feed, data: roundData(id) })));
    raw.forEach((x) => {
      const r = decodeRound(x);
      if (r) rounds.push(r);
    });
    const oldest = rounds.reduce((m, r) => Math.min(m, r.updatedAt), Infinity);
    if (oldest <= since) break;
  }
  const closes = dailyCloses(rounds, days);
  if (!closes) throw new Error("This feed's current phase does not reach back that far.");
  return {
    id: u.id,
    label: u.label,
    feed: u.feed,
    kind: u.kind,
    days,
    rounds: closes.map((r) => r.id.toString()),
    answers: closes.map((r) => r.answer.toString()),
    times: closes.map((r) => r.updatedAt),
    vol: realizedVol(
      closes.map((r) => r.answer),
      u.kind,
    ),
    scannedRounds: rounds.length,
    readAt: Date.now(),
  };
}

export const historyOf = memo(10 * 60_000, (key: string) => {
  const [id, d] = key.split(":");
  const u = UNDERLYINGS.find((x) => x.id === id);
  if (!u) throw new Error("Unknown underlying.");
  return readHistory(u, Number(d));
});
