import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { Studio } from "@/components/studio/Studio";
import { BRAND, CHAIN } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/studio",
  title: `Scenario studio | ${BRAND.name}`,
  description: `Run a protective put, covered call or collar across crash, slide, chop, rally and a replay of real ${CHAIN.name} Chainlink prices, side by side with simply holding. Modelled premiums, rule-based decisions, simulation only.`,
});

export default function StudioPage() {
  return (
    <>
      <PageHead
        label="Studio · simulation only"
        title="One strategy. Every path, side by side."
        lead={
          <>
            Pick an underlying and a strategy, set the agent&apos;s rules, and run them across every price path at once. Each row is compared with simply holding; open a row for its
            premium, time decay, payout and the rule behind every decision. Prices are live Chainlink rounds on {CHAIN.name}; premiums are modelled, not quoted.
          </>
        }
      />
      <section className="pb-24">
        <div className="wrap-wide">
          <Studio />
        </div>
      </section>
    </>
  );
}
