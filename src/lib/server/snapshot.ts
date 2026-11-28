import "server-only";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { ETH_USD_FEED } from "@/config/feeds";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { FEED_ABI } from "@/lib/abi";
import { rpcBatch } from "@/lib/server/chainread";
import artifacts from "@/lib/contracts/artifacts.json";

/* Light live facts for every page: head block and its time, gas price, Chainlink ETH/USD, and whether the ledger has code. */

export type ChainSnapshot = {
  chainId: number | null;
  block: number | null;
  time: number | null;
  gasPriceWei: string | null;
  ethUsd: { price: number; updatedAt: number; feed: string; roundId: string } | null;
  ledgerCode: boolean | null;
  /** The ledger's deployed bytecode equals this build's runtime code byte for byte (no immutables to mask). */
  ledgerRuntimeMatch: boolean | null;
  readAt: number;
};

export async function readSnapshot(): Promise<ChainSnapshot> {
  const calls = [
    { method: "eth_getBlockByNumber", params: ["latest", false] },
    { method: "eth_gasPrice", params: [] },
    { method: "eth_call", params: [{ to: ETH_USD_FEED, data: encodeFunctionData({ abi: FEED_ABI, functionName: "latestRoundData" }) }, "latest"] },
    { method: "eth_chainId", params: [] },
    { method: "eth_getCode", params: [ledgerLive() ? CONTRACTS.ledger : ETH_USD_FEED, "latest"] },
  ];
  const r = await rpcBatch<unknown>(calls).catch(() => calls.map(() => null));
  const blk = r[0] as { number?: string; timestamp?: string } | null;
  let ethUsd: ChainSnapshot["ethUsd"] = null;
  try {
    if (typeof r[2] === "string" && r[2].length > 2) {
      const [rid, answer, , updatedAt] = decodeFunctionResult({ abi: FEED_ABI, functionName: "latestRoundData", data: r[2] as `0x${string}` });
      if (answer > 0n) ethUsd = { price: Number(answer) / 1e8, updatedAt: Number(updatedAt), feed: ETH_USD_FEED, roundId: rid.toString() };
    }
  } catch {
    ethUsd = null;
  }
  return {
    chainId: typeof r[3] === "string" ? Number(BigInt(r[3])) : null,
    block: blk?.number ? Number(BigInt(blk.number)) : null,
    time: blk?.timestamp ? Number(BigInt(blk.timestamp)) : null,
    gasPriceWei: typeof r[1] === "string" ? BigInt(r[1]).toString() : null,
    ethUsd,
    ledgerCode: ledgerLive() ? typeof r[4] === "string" && r[4].length > 2 : null,
    ledgerRuntimeMatch:
      ledgerLive() && typeof r[4] === "string" && r[4].length > 2
        ? r[4].toLowerCase() === artifacts.contracts.AoteraScenarioLedger.runtime.toLowerCase()
        : null,
    readAt: Date.now(),
  };
}
