import Link from "next/link";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CaBox } from "@/components/site/CaCopy";
import { Wordmark } from "@/components/site/Mark";

/* The reference's footer: an orange light streak across black, then small-caps column labels with plain links, a small print row. */
const COLS = [
  { h: "Navigation", links: [{ href: "/studio", t: "Studio" }, { href: "/sets", t: "Ledger" }, { href: "/method", t: "Method" }, { href: "/token", t: "Token" }] },
  { h: "Check it", links: [{ href: "/api/proof", t: "Proof (JSON)" }, { href: "/llms.txt", t: "llms.txt" }, { href: CHAIN.explorer, t: "Explorer", ext: true }] },
] as const;

export function SiteFooter() {
  return (
    <footer className="ft" data-testid="footer">
      <div className="relative h-[220px] sm:h-[300px]" aria-hidden="true">
        <div className="streak">
          <i />
          <i />
          <i />
        </div>
      </div>
      <div className="wrap-wide">
        <div className="ft-grid">
          <div className="grid content-start gap-5">
            <Wordmark size={22} />
            <p className="m-0 max-w-[360px] text-[14px] text-[var(--muted)]">{BRAND.slogan} Scenario sets for options strategies on {CHAIN.name} prices. Simulation only.</p>
            <CaBox testid="footer-ca" className="max-w-[460px]" />
          </div>
          <div className="grid grid-cols-2 gap-8">
            {COLS.map((c) => (
              <div key={c.h}>
                <p className="label m-0 mb-4">{c.h}</p>
                <ul className="m-0 grid list-none gap-2 p-0 text-[14px]">
                  {c.links.map((l) =>
                    "ext" in l ? (
                      <li key={l.href}>
                        <a href={l.href} target="_blank" rel="noreferrer">
                          {l.t}
                        </a>
                      </li>
                    ) : (
                      <li key={l.href}>
                        <Link href={l.href}>{l.t}</Link>
                      </li>
                    ),
                  )}
                </ul>
              </div>
            ))}
          </div>
          <div>
            <p className="label m-0 mb-4">Community</p>
            <ul className="m-0 grid list-none gap-2 p-0 text-[14px]">
              <li>
                <a href={BRAND.x} target="_blank" rel="noreferrer">
                  X {BRAND.xHandle}
                </a>
              </li>
              {hasGithub ? (
                <li>
                  <a href={BRAND.github} target="_blank" rel="noreferrer">
                    GitHub
                  </a>
                </li>
              ) : null}
            </ul>
          </div>
        </div>
        <div className="mt-16 flex flex-col gap-3 border-t border-[var(--line)] pt-6 text-[12px] text-[var(--faint)] sm:flex-row sm:justify-between">
          <p className="m-0">
            Simulation only. Modelled premiums, not quotes. Not financial advice. Not affiliated with Robinhood. Gas on {CHAIN.name} ({CHAIN.id}) is paid in ETH.
          </p>
          <p className="m-0">
            © {new Date().getFullYear()} {BRAND.name}
          </p>
        </div>
      </div>
    </footer>
  );
}
