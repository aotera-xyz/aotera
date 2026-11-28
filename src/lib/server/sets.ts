import "server-only";
import { decodeEventLog, encodeFunctionData, decodeFunctionResult, toEventSelector, type Abi } from "viem";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { LEDGER_ABI } from "@/lib/abi";
import { scanBack } from "@/lib/logscan";
import { headBlock, logReader, memo, multicall, type RawLog } from "@/lib/server/chainread";

/* Published scenario sets, read from AoteraScenarioLedger's events (the public record) plus each set's current status. */

const ev = (name: string) => toEventSelector((LEDGER_ABI as Abi).find((x) => x.type === "event" && x.name === name) as never);
export const TOPICS = {
  published: ev("SetPublished"),
  checked: ev("ScenarioChecked"),
  disputed: ev("SetDisputed"),
  superseded: ev("SetSuperseded"),
};

export type PublishedSet = {
  setId: number;
  publisher: string;
  root: string;
  inputsHash: string;
  scenarioCount: number;
  modelVersion: number;
  supersedes: number;
  supersededBy: number;
  status: "Open" | "Disputed" | "Unknown";
  publishedAt: number;
  inputs: string;
  tx: string;
  block: number;
  checks: { index: number; checker: string; tx: string; block: number }[];
  dispute: { index: number; challenger: string; faultBits: number; tx: string } | null;
};

export type SetsAnswer = {
  deployed: boolean;
  ledger: string;
  fromBlock: number;
  toBlock: number;
  gaps: [number, number][];
  sets: PublishedSet[];
  counts: { published: number; checked: number; disputed: number };
  readAt: number;
};

async function readSets(): Promise<SetsAnswer> {
  if (!ledgerLive()) return { deployed: false, ledger: CONTRACTS.ledger, fromBlock: 0, toBlock: 0, gaps: [], sets: [], counts: { published: 0, checked: 0, disputed: 0 }, readAt: Date.now() };
  const head = await headBlock();
  const from = Math.max(0, CONTRACTS.block);
  const scan = await scanBack(logReader({ address: CONTRACTS.ledger, topics: [[TOPICS.published, TOPICS.checked, TOPICS.disputed]] }), from, head, { maxCalls: 40 });
  const sets = new Map<number, PublishedSet>();
  const checks: { setId: number; index: number; checker: string; tx: string; block: number }[] = [];
  const disputes: { setId: number; index: number; challenger: string; faultBits: number; tx: string }[] = [];
  for (const l of scan.logs as RawLog[]) {
    let d: { eventName: string; args: Record<string, unknown> };
    try {
      d = decodeEventLog({ abi: LEDGER_ABI, topics: l.topics as [`0x${string}`], data: l.data as `0x${string}` }) as never;
    } catch {
      continue;
    }
    const a = d.args;
    const block = Number(BigInt(l.blockNumber));
    if (d.eventName === "SetPublished") {
      sets.set(Number(a.setId), {
        setId: Number(a.setId),
        publisher: String(a.publisher),
        root: String(a.root),
        inputsHash: String(a.inputsHash),
        scenarioCount: Number(a.scenarioCount),
        modelVersion: Number(a.modelVersion),
        supersedes: Number(a.supersedes),
        supersededBy: 0,
        status: "Unknown",
        publishedAt: 0,
        inputs: String(a.inputs),
        tx: l.transactionHash,
        block,
        checks: [],
        dispute: null,
      });
    } else if (d.eventName === "ScenarioChecked") checks.push({ setId: Number(a.setId), index: Number(a.index), checker: String(a.checker), tx: l.transactionHash, block });
    else if (d.eventName === "SetDisputed") disputes.push({ setId: Number(a.setId), index: Number(a.index), challenger: String(a.challenger), faultBits: Number(a.faultBits), tx: l.transactionHash });
  }
  for (const c of checks) sets.get(c.setId)?.checks.push({ index: c.index, checker: c.checker, tx: c.tx, block: c.block });
  for (const x of disputes) {
    const s = sets.get(x.setId);
    if (s) s.dispute = { index: x.index, challenger: x.challenger, faultBits: x.faultBits, tx: x.tx };
  }
  const list = [...sets.values()].sort((a, b) => b.setId - a.setId).slice(0, 100);
  const raw = await multicall(list.map((s) => ({ to: CONTRACTS.ledger, data: encodeFunctionData({ abi: LEDGER_ABI, functionName: "getSet", args: [BigInt(s.setId)] }) })));
  raw.forEach((r, i) => {
    if (!r) return;
    try {
      const v = decodeFunctionResult({ abi: LEDGER_ABI, functionName: "getSet", data: r as `0x${string}` }) as { status: number; publishedAt: number | bigint; supersededBy: bigint };
      list[i].status = Number(v.status) === 2 ? "Disputed" : Number(v.status) === 1 ? "Open" : "Unknown";
      list[i].publishedAt = Number(v.publishedAt);
      list[i].supersededBy = Number(v.supersededBy);
    } catch {
      // status stays Unknown
    }
  });
  return {
    deployed: true,
    ledger: CONTRACTS.ledger,
    fromBlock: scan.fromBlock,
    toBlock: scan.toBlock,
    gaps: scan.gaps,
    sets: list,
    counts: { published: sets.size, checked: checks.length, disputed: disputes.length },
    readAt: Date.now(),
  };
}

export const publishedSets = memo(10_000, () => readSets());
