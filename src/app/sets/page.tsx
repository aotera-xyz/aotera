import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { ClientOnly } from "@/components/owner/ClientOnly";
import { Ledger } from "@/components/studio/Ledger";
import { BRAND, CHAIN } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/sets",
  title: `Scenario ledger | ${BRAND.name}`,
  description: `Scenario sets published on ${CHAIN.name}: each rebuilt from its own inputs, any scenario verified on chain by the ledger contract, disputes by recomputation.`,
});

export default function SetsPage() {
  return (
    <>
      <PageHead
        label="Ledger · public record"
        title="Results committed before anyone could cherry-pick them."
        lead={
          <>
            A published set is a Merkle root of its scenario results plus the full inputs text, written to {CHAIN.name}. This page rebuilds every set from that text. The contract itself
            recomputes any single scenario, including the Chainlink rounds it cites, and anyone can mark a set disputed when one of its scenarios does not add up.
          </>
        }
      />
      <section className="pb-24">
        <div className="wrap-wide">
          <ClientOnly fallback={<p className="text-[var(--muted)]">Loading the ledger…</p>}>
            <Ledger />
          </ClientOnly>
        </div>
      </section>
    </>
  );
}
