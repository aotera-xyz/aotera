import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { BRAND, CHAIN, explorerAddress } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { UNDERLYINGS } from "@/config/feeds";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/method",
  title: `Method | ${BRAND.name}`,
  description: `How ${BRAND.name} models premiums (Black-Scholes, editable inputs), builds price paths, applies its rule-based agent, and how the scenario ledger checks results on ${CHAIN.name}. Every limit listed.`,
});

const RULES = [
  ["R1", "Gate", "Volatility cap", "The option legs open only when the volatility input is at or below the cap (0 = no cap). Blocked: the scenario is the holding alone."],
  ["R2", "Gate", "Premium budget", "The legs open only when the net premium (put paid minus call received, times covered units) is at most this share of capital."],
  ["R3", "Strike", "Strike distance", "Put strike = entry x (1 - distance), call strike = entry x (1 + distance), rounded to the cent."],
  ["R4", "Size", "Cover", "The legs cover this share of the holding's units."],
  ["R5", "Exit", "Sell the put early", "On any day before expiry, once the put's modelled value reaches this multiple of its premium, it is sold at that modelled value (0 = never)."],
  ["R6", "Expiry", "Settle", "On the last day open legs settle at intrinsic value: max(strike - price, 0) for the put, max(price - strike, 0) owed on the call."],
] as const;

export default function MethodPage() {
  return (
    <>
      <PageHead
        label="Method"
        title="Every number, where it comes from."
        lead="Aotera is a simulation. This page lists the model, the paths, the rules and the checks, and what none of them can tell you."
      />
      <div className="wrap-wide grid max-w-[1000px] gap-6 pb-28 text-[14.5px] leading-relaxed">
        <section className="card card-pad grid gap-3" id="model">
          <h2 className="t-h3 m-0">1. Premiums are modelled, not quoted</h2>
          <p className="m-0 text-[var(--muted)]">
            Black-Scholes for European options without dividends (model version 1). Inputs: entry price, strike, days to expiry (calendar days / 365), risk-free rate and volatility,
            all shown and editable in the studio. The normal distribution uses West&apos;s double-precision algorithm. Premiums are rounded to 1/10,000 of a dollar before they enter a
            scenario. No options venue is assumed on {CHAIN.name}; real premiums would differ (spreads, skew, fees).
          </p>
          <p className="m-0 text-[var(--muted)]">
            Volatility source: by default the realized volatility of the last N daily Chainlink closes (log returns, sample standard deviation, x sqrt(365) for crypto; equity feeds skip
            days without a price change and use sqrt(252)). You can type your own value; the set records which one was used.
          </p>
        </section>
        <section className="card card-pad grid gap-3" id="prices">
          <h2 className="t-h3 m-0">2. Prices come from Chainlink on {CHAIN.name}</h2>
          <p className="m-0 text-[var(--muted)]">
            The entry price is the newest round of the feed you pick; the set stores the round id, and the ledger contract checks that round&apos;s answer. The history path picks one
            round per day: the last round updated at or before each day boundary, counted back from the newest round. Feeds read:
          </p>
          <ul className="m-0 grid gap-1 pl-5 text-[13px] sm:grid-cols-2">
            {UNDERLYINGS.map((u) => (
              <li key={u.id}>
                <a className="link" href={explorerAddress(u.feed)} target="_blank" rel="noreferrer">
                  {u.label}
                </a>{" "}
                <span className="text-[var(--faint)]">({u.kind === "equity" ? "US market hours" : "every day"})</span>
              </li>
            ))}
          </ul>
          <p className="m-0 text-[var(--muted)]">A feed is a price of the asset, not a token. When no feed can be read the studio uses a sample price and says so; such a set cites no rounds.</p>
        </section>
        <section className="card card-pad grid gap-3" id="paths">
          <h2 className="t-h3 m-0">3. Paths are shapes or history, never forecasts</h2>
          <p className="m-0 text-[var(--muted)]">
            Constructed paths are formulas of x = day / days with a small fixed wobble: crash (most of a -30 % fall in the first third), slow slide (-12 %), dip and recover (-18 % by
            mid-term, +4 % at the end), chop (swings, ends flat), drift up (+12 %), rally (+30 %, mostly late) and custom. The history path replays the real move of the last N days from
            today&apos;s entry price: price on day i = entry x answer(i) / answer(0).
          </p>
        </section>
        <section className="card card-pad grid gap-3" id="rules">
          <h2 className="t-h3 m-0">4. The agent is six rules of code</h2>
          <p className="m-0 text-[var(--muted)]">No language model decides anything. The rules run in order; each decision in a scenario&apos;s log names its rule, inputs and the cash it moved.</p>
          <div className="matrix-wrap">
            <table className="tbl min-w-[620px]">
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Stage</th>
                  <th>Name</th>
                  <th>What it does</th>
                </tr>
              </thead>
              <tbody>
                {RULES.map(([id, st, n, d]) => (
                  <tr key={id}>
                    <td className="num text-[var(--orange)]">{id}</td>
                    <td>{st}</td>
                    <td>{n}</td>
                    <td className="text-[var(--muted)]">{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card card-pad grid gap-3" id="results">
          <h2 className="t-h3 m-0">5. Results and costs</h2>
          <p className="m-0 text-[var(--muted)]">
            Units = capital / entry price. Hold = units x (end price - entry). Strategy = hold + covered units x (put payout - put premium) + covered units x (call premium - call owed).
            Every product is an integer with 8 decimals and every division truncates toward zero, exactly as the contract does. The charts mark the legs to the model day by day; time
            value = modelled put value - intrinsic value, which decays to zero by expiry. Venue fees, spreads, slippage and taxes are not modelled.
          </p>
        </section>
        <section className="card card-pad grid gap-3" id="ledger">
          <h2 className="t-h3 m-0">6. The scenario ledger</h2>
          <p className="m-0 text-[var(--muted)]">
            AoteraScenarioLedger{" "}
            {ledgerLive() ? (
              <a className="link" href={explorerAddress(CONTRACTS.ledger)} target="_blank" rel="noreferrer">
                {CONTRACTS.ledger}
              </a>
            ) : (
              "(not deployed yet)"
            )}{" "}
            stores a set as a Merkle root (sorted pairs, leaves = keccak256 of keccak256 of the encoded scenario and the inputs hash) plus the keccak256 of its inputs text; the text
            itself is in the event. verify() recomputes one scenario&apos;s hold and strategy results, checks every field against its strategy, reads the cited Chainlink rounds (entry
            price must equal the anchor round; a history path must replay the move between its two rounds within half a unit). recordCheck() writes a passing check; challenge() marks a
            set Disputed when one of its own scenarios has a fault. No funds, no owner, no upgrade.
          </p>
          <p className="m-0 text-[var(--muted)]">
            What it cannot check: the option model itself (premiums are inputs it trusts), whether the paths are sensible, and anything about the future. A set that passes every check is
            arithmetic that adds up, not advice.
          </p>
        </section>
        <section className="card card-pad grid gap-3" id="limits">
          <h2 className="t-h3 m-0">7. Limits, plainly</h2>
          <ul className="m-0 grid gap-2 pl-5 text-[var(--muted)]">
            <li>Simulation only, virtual capital. Nothing trades and nothing here is advice.</li>
            <li>European exercise, no dividends, one volatility for the whole term (no skew, no term structure).</li>
            <li>Results at expiry; marks in between come from the same model.</li>
            <li>Constructed paths are stress shapes; the history path is one past path. Simulated results are not future results.</li>
            <li>Equity feeds do not move outside US market hours; their entry price can be days old at weekends.</li>
            <li>
              Proof of what this deployment reads: <Link className="link" href="/api/proof">/api/proof</Link>.
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}
