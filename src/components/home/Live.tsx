"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CHAIN, explorerAddress } from "@/config/brand";
import { ledgerLive } from "@/config/contracts";
import { useChain } from "@/components/site/useChain";
import { Spark } from "@/components/studio/Charts";
import { ageText, pct, signed, tone } from "@/components/studio/fmt";
import { presetInputs, useFeeds } from "@/components/studio/useMarket";
import { STRATEGY_LABEL, runSet } from "@/lib/model/engine";

/* Live pieces of the home page. Every number is read from Robinhood Chain or computed from such a read in this browser. */

function Tick({ v }: { v: string }) {
  const [k, setK] = useState(0);
  const last = useRef(v);
  useEffect(() => {
    if (last.current !== v) {
      last.current = v;
      setK((x) => x + 1);
    }
  }, [v]);
  return (
    <span key={k} className={k ? "tick inline-block" : "inline-block"}>
      {v}
    </span>
  );
}

const price = (e: string) => `$${(Number(e) / 1e8).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The strip under the hero buttons, in place of the reference's partner logos. */
export function LiveStrip() {
  const { data: chain } = useChain();
  const { feeds } = useFeeds();
  const eth = feeds?.find((f) => f.id === "eth");
  const nvda = feeds?.find((f) => f.id === "nvda");
  return (
    <div className="hero-live" data-testid="live-strip">
      <p className="label m-0">Read live from {CHAIN.name}</p>
      <div className="live-row">
        <div className="live-chip">
          <span className="v" data-testid="live-block">
            {chain?.block ? <Tick v={`#${chain.block.toLocaleString("en-US")}`} /> : "—"}
          </span>
          <span className="k">newest block</span>
        </div>
        <a className="live-chip" href={eth ? explorerAddress(eth.feed) : undefined} target="_blank" rel="noreferrer">
          <span className="v" data-testid="live-eth">
            {eth ? <Tick v={price(eth.answerE8)} /> : "—"}
          </span>
          <span className="k">ETH / USD · Chainlink · {eth ? ageText(eth.updatedAt) : "reading"}</span>
        </a>
        <a className="live-chip" href={nvda ? explorerAddress(nvda.feed) : undefined} target="_blank" rel="noreferrer">
          <span className="v">{nvda ? <Tick v={price(nvda.answerE8)} /> : "—"}</span>
          <span className="k">NVDA / USD · Chainlink · {nvda ? ageText(nvda.updatedAt) : "reading"}</span>
        </a>
        <div className="live-chip">
          <span className="v">{ledgerLive() ? (chain?.ledgerCode ? "live" : "—") : "not deployed"}</span>
          <span className="k">scenario ledger contract</span>
        </div>
      </div>
    </div>
  );
}

function useHomeSet() {
  const { feeds, error } = useFeeds();
  return useMemo(() => {
    if (!feeds && !error) return null;
    try {
      return runSet(presetInputs(feeds?.find((f) => f.id === "eth") ?? null, null));
    } catch {
      return null;
    }
  }, [feeds, error]);
}

/** The app frame that rises over the fold: a real (small) scenario matrix for ETH, computed now. */
export function HeroPreview() {
  const set = useHomeSet();
  return (
    <div className="appframe" data-testid="hero-preview">
      <div className="appframe-bar">
        <span className="inline-flex items-center gap-2">
          <i className="inline-block h-2 w-2 rounded-full bg-[var(--orange)]" /> Studio ·{" "}
          {set ? `${STRATEGY_LABEL[set.inputs.strategy]} on ${set.inputs.underlying.label}, ${set.inputs.days} days` : "computing…"}
        </span>
        <span className="hidden sm:inline">{set && !set.inputs.underlying.feed ? "Sample data" : "entry = newest Chainlink round · simulated"}</span>
      </div>
      <div className="grid gap-px bg-[var(--line)] sm:grid-cols-3">
        {(set?.scenarios ?? []).map((s) => (
          <div key={s.spec.id} className="bg-[#120c07] p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px]">{s.spec.label}</span>
              <span className={`num text-[12px] ${tone(s.metrics.endMovePct)}`}>{pct(s.metrics.endMovePct, 0)}</span>
            </div>
            <div className="mt-2 overflow-hidden">
              <Spark values={s.series.map((p) => p.strategy)} w={300} h={44} color="#ff3b0e" />
            </div>
            <div className="mt-2 flex justify-between text-[11.5px] text-[var(--muted)]">
              <span>
                hold <b className={`num ${tone(s.metrics.holdPnl)}`}>{signed(s.metrics.holdPnl, 0)}</b>
              </span>
              <span>
                with put <b className={`num ${tone(s.metrics.strategyPnl)}`}>{signed(s.metrics.strategyPnl, 0)}</b>
              </span>
            </div>
          </div>
        ))}
        {!set ? <div className="bg-[#120c07] p-6 text-[13px] text-[var(--muted)] sm:col-span-3">Reading the newest ETH / USD round…</div> : null}
      </div>
    </div>
  );
}

/** The reference's tokenomics table, here the real numbers of today's default set. */
export function LiveTable() {
  const set = useHomeSet();
  if (!set) return <p className="m-0 p-6 text-[13px] text-[var(--muted)]">Computing today&apos;s set…</p>;
  return (
    <div>
      <div className="matrix-wrap">
        <table className="tbl min-w-[780px]" data-testid="live-table">
          <thead>
            <tr>
              <th>Path</th>
              <th className="r">End move</th>
              <th className="r">Hold only</th>
              <th className="r">Protective put</th>
              <th className="r">Difference</th>
              <th className="r">Premium paid</th>
              <th>Decided by</th>
            </tr>
          </thead>
          <tbody data-rows="">
            {set.scenarios.map((s) => (
              <tr key={s.spec.id}>
                <td>{s.spec.label}</td>
                <td className={`r num ${tone(s.metrics.endMovePct)}`}>{pct(s.metrics.endMovePct)}</td>
                <td className={`r num ${tone(s.metrics.holdPnl)}`}>{signed(s.metrics.holdPnl)}</td>
                <td className={`r num ${tone(s.metrics.strategyPnl)}`}>{signed(s.metrics.strategyPnl)}</td>
                <td className={`r num ${tone(s.metrics.diff)}`}>{signed(s.metrics.diff)}</td>
                <td className="r num">{s.metrics.premiumPaid ? `$${s.metrics.premiumPaid.toFixed(2)}` : "—"}</td>
                <td className="text-[12px] text-[var(--muted)]">{s.metrics.decidedBy}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="m-0 px-4 py-4 text-[12px] text-[var(--faint)]">
        ${set.inputs.capitalUsd.toLocaleString("en-US")} virtual in {set.inputs.underlying.label}, put {set.inputs.rules.putOtmPct} % below entry, {set.inputs.days} days, volatility{" "}
        {set.inputs.vol.pct} % (set by hand here; the studio uses realized volatility from Chainlink history), rate {set.inputs.ratePct} %. Entry price ={" "}
        {set.inputs.underlying.feed ? `Chainlink round ${set.inputs.underlying.anchorRound}` : "sample data"}. Simulated, not future results.{" "}
        <Link className="link" href="/studio">
          Change any of it in the studio
        </Link>
        .
      </p>
    </div>
  );
}
