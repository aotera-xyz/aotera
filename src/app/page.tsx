import Link from "next/link";
import { Faq } from "@/components/home/Faq";
import { HeroPreview, LiveStrip, LiveTable } from "@/components/home/Live";
import { JsonLd } from "@/components/JsonLd";
import { MarkGlyph } from "@/components/site/Mark";
import { Words } from "@/components/site/Words";
import { Spark } from "@/components/studio/Charts";
import { BRAND, CHAIN, TOKEN } from "@/config/brand";
import { ledgerLive } from "@/config/contracts";
import { buildPath, PRESET_SCENARIOS } from "@/lib/model/paths";
import { appLd, faqLd, HOME_DESCRIPTION, HOME_TITLE, pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

/* Path shapes for the art (same formulas as the studio, drawn from a neutral 100). */
const SHAPES = [
  ...PRESET_SCENARIOS.map((s) => ({ label: s.label, move: s.movePct ?? 0, values: buildPath(s, 10_000_000_000n, 30).map((v) => Number(v) / 1e8) })),
  { label: "Custom", move: -20, values: buildPath({ id: "custom", kind: "custom", label: "Custom", movePct: -20 }, 10_000_000_000n, 30).map((v) => Number(v) / 1e8) },
];

const STEPS = [
  {
    n: "STEP 1",
    t: "Pick a strategy and its rules",
    d: "Protective put, covered call or collar on a Chainlink-priced underlying. Set the strike distance, cover, volatility cap, premium budget and when the put may be sold early.",
    icon: "M4 18h16M7 14l3-4 3 3 4-6",
  },
  {
    n: "STEP 2",
    t: "Run it across every path",
    d: "Crash, slow slide, dip and recover, chop, drift up, rally, your own move and the last weeks of real prices, all at once, each next to simply holding.",
    icon: "M4 12c4 0 5-6 10-6M4 12c4 0 6 0 10 0M4 12c4 0 5 6 10 6",
  },
  {
    n: "STEP 3",
    t: "Read why, then commit it",
    d: ledgerLive()
      ? "Every row opens its decision log, premium and time decay. Publish the set as a Merkle root so the results cannot be swapped after the fact."
      : "Every row opens its decision log, premium and time decay. Download the set file and check it on the ledger page; publishing it as a Merkle root opens once the ledger contract is deployed.",
    icon: "M6 4h9l3 3v13H6zM9 11h6M9 15h4",
  },
];

const FEATURES = [
  { t: "A rule behind every decision", d: "R1 to R6 are plain code: volatility cap, premium budget, strike, size, early sale of the put, expiry. Each log line shows the rule, its inputs and the cash it moved." },
  { t: "Costs split, not blended", d: "Premium paid or received, the part that is time value, what the put paid out and what the call owed, per path. Time decay is drawn, not hidden in a total." },
  { t: "Real prices where they exist", d: `Entry prices and the history replay come from Chainlink rounds on ${CHAIN.name}, each with its round id and age. Constructed paths are labelled as shapes, not forecasts.` },
  {
    t: "Results anyone can recompute",
    d: ledgerLive()
      ? "A published set carries its full inputs text. The ledger contract recomputes any scenario's arithmetic and the Chainlink rounds it cites, and lets anyone dispute a set that does not add up."
      : "A set carries its full inputs text, and its downloaded file is rebuilt and checked in your browser today. Once the ledger contract is deployed, it recomputes any scenario's arithmetic and the Chainlink rounds it cites on chain, and lets anyone dispute a set that does not add up.",
  },
];

const ROAD = [
  { s: "built", tag: "Built", t: "Scenario studio", d: "Three strategies, seven constructed paths plus custom, real history replay, rule log, cost split, charts. Runs in the browser." },
  { s: "built", tag: "Built", t: "Scenario ledger contract", d: "Merkle-root commitments, on-chain verification of one scenario, dispute by recomputation. Tested with forge (unit, fuzz, invariants, fork)." },
  { s: "next", tag: "Next", t: "Ledger on mainnet", d: "Deployment by the team, then the first published sets and checks on the public record." },
  { s: "concept", tag: "Concept", t: "More strategies", d: "Spreads and calendars, rolls between expiries. Not built." },
  { s: "concept", tag: "Concept", t: "Token features", d: "Extra backtest quota, many scenario sets at once, deeper reports for $AOTERA holders. Not built; the studio works without the token." },
  { s: "concept", tag: "Concept", t: "Real-money execution", d: "Only after a real options venue exists on the chain, integration work and testing. Nothing here trades today." },
];

const FAQ = [
  { q: "Is this real trading?", a: `No. Everything is a simulation with virtual capital. No options venue is assumed on ${CHAIN.name}, nothing is bought or sold, and no funds move. Real-money execution is a Concept for a later stage.` },
  { q: "Where do the premiums come from?", a: "A Black-Scholes model (European options, no dividends) with inputs you can see and edit: volatility and where it came from, the rate and the days to expiry. They are modelled numbers, not market quotes." },
  { q: "Where do the prices come from?", a: `Chainlink price feeds on ${CHAIN.name}: the entry price is the newest round of the feed you pick, and the history replay uses one round per day. Each shows its round id and age. Equity feeds follow US market hours.` },
  { q: "Who makes the decisions in a scenario?", a: "A rule-based agent: fixed code (R1 to R6) that applies the rules you set. No language model decides anything, and the agent never signs for you." },
  { q: "What does publishing a set prove?", a: `That these exact results existed for these exact inputs at that block. Anyone can rebuild them from the inputs text, verify one scenario against the root on chain, and dispute the set if a scenario's numbers do not follow from its own fields or from the Chainlink rounds it cites. It does not prove the model is right about the future.${ledgerLive() ? "" : " The ledger contract is not deployed yet, so no set has been published so far."}` },
  { q: `Do I need ${BRAND.symbol}?`, a: `No. The studio, the ledger and every check work without it. Token features (extra quota, many sets at once, deeper reports) are a Concept. ${TOKEN.isLive ? `The contract address is ${BRAND.ca} (Pons launchpad).` : "The contract address is TBA."}` },
];

export default function Home() {
  return (
    <>
      <JsonLd data={[appLd, faqLd(FAQ)]} />
      {/* HERO */}
      <section className="hero" id="top">
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-rings" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="wrap hero-inner" data-rise="">
          <p className="label m-0">Options scenario studio · simulation only</p>
          <h1 className="t-hero m-0 mt-6">
            Test options strategies.
            <br />
            Understand each decision.
          </h1>
          <p className="hero-sub">{BRAND.tagline} One strategy, many price paths, side by side with simply holding.</p>
          <div className="hero-ctas">
            <Link className="btn btn-orange" href="/studio" data-testid="cta-studio">
              Open the studio
            </Link>
            <Link className="btn btn-ghost" href="/method">
              Read the method
            </Link>
          </div>
          <LiveStrip />
        </div>
        <div className="hero-preview" data-parallax="0.12">
          <HeroPreview />
        </div>
      </section>

      {/* COIN + STATEMENT */}
      <section className="sec">
        <div className="wrap text-center">
          <div className="coin-stage coin-float" aria-hidden="true">
            <div className="coin">
              <div className="face">
                <div className="rim" />
                <MarkGlyph size={70} />
              </div>
              <div className="face back">
                <div className="rim" />
                <MarkGlyph size={70} />
              </div>
            </div>
          </div>
          <Words
            className="t-statement mx-auto mt-10 max-w-[1000px]"
            text={`${BRAND.name} runs one options strategy across many price paths at once and shows, for each, the result next to simply holding, what the option cost, how much of that was time, and the rule that made every decision.`}
          />
        </div>
      </section>

      {/* ORBIT */}
      <section className="sec relative overflow-clip">
        <span className="side-label left-[var(--gutter)]">Constructed stress paths</span>
        <span className="side-label right-[var(--gutter)]">Real Chainlink replay</span>
        <div className="orbit" aria-label="The price paths a set can hold">
          <div className="orbit-ring">
            {SHAPES.map((s, i) => {
              const a = (i / SHAPES.length) * Math.PI * 2;
              return (
                <div key={s.label} className="orbit-item" style={{ left: `${50 + Math.cos(a) * 42}%`, top: `${50 + Math.sin(a) * 42}%` }}>
                  <div className="orbit-card">
                    <Spark values={s.values} w={110} h={46} />
                    <div className="mt-1 flex justify-between">
                      <span>{s.label}</span>
                      <span className="num text-[var(--faint)]">{s.move > 0 ? "+" : ""}{s.move} %</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="orbit-center">
            <div>
              <p className="t-h3 m-0">One set</p>
              <p className="m-0 mt-1 text-[12px] text-[var(--muted)]">up to 12 paths</p>
            </div>
          </div>
        </div>
      </section>

      {/* HOW */}
      <section className="sec" id="how">
        <div className="wrap-wide grid gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)]">
          <div>
            <div className="sticky-head" data-rise="">
              <p className="label m-0">How it works</p>
              <h2 className="t-h2 m-0 mt-5">
                Set the rules,
                <br />
                run every path,
                <br />
                read every decision
              </h2>
            </div>
          </div>
          <div>
            <p className="m-0 mb-10 max-w-[360px] text-[14px] text-[var(--muted)] lg:ml-auto" data-reveal="">
              A strategy looks good or bad depending on the path the price takes. {BRAND.name} puts the paths next to each other so the cost of the protection, and what it bought, is plain.
            </p>
            <div className="steps-grid">
              {STEPS.map((s, i) => (
                <article key={s.n} className="step-card" data-reveal="" style={{ "--delay": `${i * 120}ms` } as React.CSSProperties}>
                  <span className="n">{s.n}</span>
                  <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="var(--orange)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={s.icon} />
                  </svg>
                  <div>
                    <h3 className="t-h3 m-0">{s.t}</h3>
                    <p className="t-body m-0 mt-3">{s.d}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* CTA streak */}
      <section className="sec relative overflow-clip text-center" style={{ paddingTop: 220, paddingBottom: 180 }}>
        <div className="streak" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="wrap relative" data-rise="">
          <h2 className="t-h2 m-0">
            See what a floor costs
            <br />
            before you pay for one
          </h2>
          <div className="mt-10">
            <Link className="btn btn-black btn-wide" href="/studio">
              Run a protective put
            </Link>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className="sec" id="features">
        <div className="wrap-wide">
          <div className="split">
            <p className="label m-0">Key features</p>
            <h2 className="t-h2 m-0">Built to be checked, not believed</h2>
            <span />
          </div>
          <div className="mt-14">
            {FEATURES.map((f, i) => (
              <div key={f.t} className="feat-row">
                <span className="num pt-1 text-[11px] text-[var(--faint)]">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <h3 className="t-h3 m-0">{f.t}</h3>
                  <p className="t-body m-0 mt-3 max-w-[620px]">{f.d}</p>
                </div>
                <span className="ico" aria-hidden="true">
                  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                    <circle cx="12" cy="12" r="9" />
                    <path d={["M8 12h8M12 8v8", "M7 15l3-3 3 2 4-5", "M12 7v5l3 2", "M8 12l3 3 5-6"][i]} />
                  </svg>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ORANGE: matrix fan */}
      <section className="orange" id="matrix">
        <div className="wrap-wide vrule grid gap-10 py-24 md:grid-cols-2">
          <div data-rise="">
            <p className="label m-0">The scenario matrix</p>
            <h2 className="t-h2 m-0 mt-5">
              Every path,
              <br />
              one strategy,
              <br />
              side by side
            </h2>
          </div>
          <p className="m-0 max-w-[420px] self-end text-[15px] text-[rgba(255,255,255,.9)] md:ml-auto" data-reveal="">
            A protective put looks expensive in a rally and cheap in a crash. Seeing one path at a time hides that. The matrix shows them together, with the premium and the rule that decided
            each outcome.
          </p>
        </div>
        <div className="text-center">
          <span className="tab-black">Paths in one set</span>
        </div>
        <div className="fan bg-[#0e0803]" data-fan="" aria-label="Scenario cards">
          {SHAPES.map((s) => (
            <div key={s.label} className="fan-card">
              <p className="label m-0 text-[var(--faint)]">{s.move > 0 ? "+" : ""}{s.move} % by expiry</p>
              <p className="t-h3 m-0 mt-2">{s.label}</p>
              <div className="mt-3">
                <Spark values={s.values} w={200} h={90} color="#ff3b0e" />
              </div>
            </div>
          ))}
        </div>
        <div className="wrap py-20 text-center" data-rise="">
          <h3 className="t-h2 m-0 text-[clamp(28px,3vw,40px)]">{ledgerLive() ? "Check a published set yourself" : "Check a set yourself"}</h3>
          <p className="mx-auto mt-4 max-w-[520px] text-[14px] text-[rgba(255,255,255,.9)]">
            {ledgerLive()
              ? `Pick any scenario of any published set and the ledger contract recomputes it on ${CHAIN.name}. If its numbers do not add up, anyone can mark the set disputed.`
              : `Download a set from the studio and the ledger page rebuilds it and checks every scenario in your browser. The ledger contract is not deployed yet; once it is, it recomputes published scenarios on ${CHAIN.name} and anyone can mark a set disputed.`}
          </p>
          <div className="mt-8">
            <Link className="btn btn-black" href="/sets">
              Open the ledger
            </Link>
          </div>
        </div>
      </section>

      {/* LIVE TABLE */}
      <section className="sec">
        <div className="wrap-wide">
          <div className="split">
            <p className="label m-0">Today&apos;s set</p>
            <h2 className="t-h2 m-0">
              A protective put
              <br />
              on today&apos;s ETH price
            </h2>
            <p className="t-body m-0">Computed in your browser from the newest Chainlink ETH / USD round, with the default rules. Simulated results, not future results.</p>
          </div>
          <div className="glow-panel mt-14">
            <LiveTable />
          </div>
        </div>
      </section>

      {/* ROADMAP */}
      <section className="road" id="roadmap">
        <div className="road-pin" data-road="">
          <div className="road-stage">
            <div className="road-track">
              <div className="road-intro">
                <p className="label m-0">Roadmap</p>
                <h2 className="t-h2 m-0 mt-5">Built is built. Planned is planned.</h2>
                <p className="mt-6 max-w-[360px] text-[14px] text-[rgba(0,0,0,.65)]">No dates we cannot keep. Each column says what exists today and what is still a Concept.</p>
                <Link className="btn btn-orange btn-sm mt-6" href="/studio">
                  Try what is built
                </Link>
              </div>
              {ROAD.map((r, i) => (
                <div key={r.t} className="road-col">
                  <span className={`pill-status ${r.s}`}>{r.tag}</span>
                  <div className="road-art" aria-hidden="true">
                    <svg width="120" height="80" viewBox="0 0 120 80">
                      <path d={["M10 60 C40 60 50 20 110 18", "M10 50 L50 50 L60 30 L110 30", "M10 40 C40 40 60 40 110 40", "M10 40 C30 10 60 70 110 30", "M60 10 L100 70 L20 70 Z", "M20 60 L50 30 L70 45 L110 15"][i]} fill="none" stroke="#ff3b0e" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                  <h3 className="t-h3 m-0">{r.t}</h3>
                  <p className="mt-3 text-[13px] text-[rgba(0,0,0,.65)]">{r.d}</p>
                  <div className="road-ruler">{r.tag.toUpperCase()}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="sec" id="faq">
        <div className="wrap-wide grid gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)]">
          <div data-rise="">
            <p className="label m-0">FAQ</p>
            <h2 className="t-h2 m-0 mt-5">Plain answers</h2>
            <p className="mt-6 text-[14px] text-[var(--muted)]">Still unsure? The method page lists every formula and every limit.</p>
            <Link className="btn btn-orange btn-sm mt-3" href="/method">
              Read the method
            </Link>
          </div>
          <Faq items={FAQ} />
        </div>
      </section>
    </>
  );
}
