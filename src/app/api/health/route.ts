import { CHAIN } from "@/config/brand";
import { CONTRACT_NAME, ledgerLive } from "@/config/contracts";
import { allowPublic, tooMany } from "@/lib/guard";
import { ok } from "@/lib/server/respond";
import { readSnapshot } from "@/lib/server/snapshot";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/* Short liveness answer: a subset of /api/proof (chain id, newest block, ledger status, commit). The full record is /api/proof. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "health", 30, 600))) return tooMany();
  const snap = await readSnapshot().catch(() => null);
  return ok(
    {
      ok: true,
      chainId: snap?.chainId ?? null,
      expectedChainId: CHAIN.id,
      latestBlock: snap?.block ?? null,
      ledger: { name: CONTRACT_NAME, status: ledgerLive() ? "deployed" : "not deployed yet" },
      commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_BUILD_COMMIT || null,
      proof: "/api/proof",
      readAt: new Date().toISOString(),
    },
    15,
  );
}
