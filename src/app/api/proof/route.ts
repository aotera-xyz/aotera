import { BRAND, CHAIN } from "@/config/brand";
import { CONTRACTS, CONTRACT_NAME, ledgerLive } from "@/config/contracts";
import { UNDERLYINGS } from "@/config/feeds";
import { allowPublic, tooMany } from "@/lib/guard";
import { ok } from "@/lib/server/respond";
import { readSnapshot } from "@/lib/server/snapshot";
import { publishedSets } from "@/lib/server/sets";
import { getStore } from "@/lib/server/store";
import { MODEL_VERSION } from "@/lib/model/types";
import artifacts from "@/lib/contracts/artifacts.json";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* Public proof of what this deployment reads and runs: chain id, newest block, contract addresses, event counts, commit. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 400))) return tooMany();
  const [snap, sets] = await Promise.all([readSnapshot().catch(() => null), publishedSets("all").catch(() => null)]);
  return ok(
    {
      site: BRAND.domain,
      source: { repository: BRAND.github, x: BRAND.x },
      chain: { id: snap?.chainId ?? null, expected: CHAIN.id, name: CHAIN.name, latestBlock: snap?.block ?? null, blockTime: snap?.time ?? null, explorer: CHAIN.explorer },
      contracts: {
        [CONTRACT_NAME]: ledgerLive()
          ? { address: CONTRACTS.ledger, deployBlock: CONTRACTS.block, creationTx: CONTRACTS.tx, hasCode: snap?.ledgerCode ?? null, runtimeMatchesBuild: snap?.ledgerRuntimeMatch ?? null, explorer: `${CHAIN.explorer}/address/${CONTRACTS.ledger}?tab=contract`, creationSha256: artifacts.contracts.AoteraScenarioLedger.sha256 }
          : { address: null, status: "not deployed yet", creationSha256: artifacts.contracts.AoteraScenarioLedger.sha256 },
        token: BRAND.ca,
      },
      events: sets ? { ...sets.counts, scannedFrom: sets.fromBlock, scannedTo: sets.toBlock, gaps: sets.gaps } : { error: "event scan unavailable" },
      feeds: UNDERLYINGS.map((u) => ({ label: u.label, address: u.feed })),
      ethUsd: snap?.ethUsd ?? null,
      model: { version: MODEL_VERSION, pricing: "Black-Scholes (European, no dividends), modelled premiums, not quotes" },
      commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_BUILD_COMMIT || null,
      readAt: new Date().toISOString(),
    },
    15,
  );
}
