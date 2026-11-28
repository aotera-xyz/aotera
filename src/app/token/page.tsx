import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { CaBox } from "@/components/site/CaCopy";
import { BRAND, CHAIN, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/token",
  title: `${BRAND.symbol} | ${BRAND.name}`,
  description: `${BRAND.symbol} is the community token of ${BRAND.name} on ${CHAIN.name}. The studio and the ledger work without it; token features are Concepts.`,
});

export default function TokenPage() {
  const chart = chartUrl(BRAND.ca);
  return (
    <>
      <PageHead label="Token" title={`${BRAND.symbol}, the community token.`} lead={`Token name ${BRAND.tokenName}, ticker ${BRAND.symbol}, on ${CHAIN.name} (gas ETH). Launchpad: ${TOKEN.isLive ? "Pons" : "TBA"}.`} />
      <div className="wrap-wide grid max-w-[980px] gap-6 pb-28">
        <div className="card card-pad grid gap-4">
          <div className="flex items-center gap-4">
            <img src="/brand/mark-tile.webp?v=f9932ef0" alt={`${BRAND.symbol} token logo`} width={64} height={64} className="rounded-xl" data-testid="token-logo" />
            <div>
              <p className="m-0 text-[18px] font-normal">{BRAND.tokenName}</p>
              <p className="m-0 text-[13px] text-[var(--muted)]">{BRAND.symbol}</p>
            </div>
          </div>
          <p className="label m-0">Contract address</p>
          <CaBox testid="token-ca" />
          <p className="m-0 text-[13px] text-[var(--muted)]">
            {TOKEN.isLive ? "This is the only address of the token. Anything else using the name is not it." : "Not published yet. Until it is, any address claiming to be the token is not it."} {BRAND.name} never sends direct messages first.
          </p>
          <div className="flex flex-wrap gap-3">
            <a className="btn btn-orange" href={buyUrl()} target="_blank" rel="noreferrer">
              {TOKEN.isLive ? "Open on the launchpad" : "At launch"}
            </a>
            {chart ? (
              <a className="btn btn-ghost" href={chart} target="_blank" rel="noreferrer">
                Chart on DEXTools
              </a>
            ) : null}
          </div>
        </div>
        <div className="card card-pad" id="features">
          <p className="m-0 flex items-center gap-3">
            <span className="label">Token features</span> <span className="chip warn">Concept</span>
          </p>
          <ul className="mt-4 grid gap-2 pl-5 text-[14px] text-[var(--muted)]">
            <li>Extra backtest quota: more sets and longer history replays.</li>
            <li>Many scenario sets run at once (several strategies or underlyings side by side).</li>
            <li>Deeper analysis reports on a set.</li>
          </ul>
          <p className="mt-4 text-[13px] text-[var(--muted)]">
            None of these is built. The studio, the ledger and every check work without {BRAND.symbol}; data quality and open model assumptions come first. {BRAND.symbol} is a community
            token: nothing here is a promise of price, returns or any payout, and nothing here is advice.
          </p>
        </div>
      </div>
    </>
  );
}
