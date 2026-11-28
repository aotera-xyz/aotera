"use client";

import { useMemo, useState } from "react";
import { encodeFunctionData } from "viem";
import { CHAIN, explorerAddress, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { feedByAddress } from "@/config/feeds";
import { LEDGER_ABI } from "@/lib/abi";
import { explain, read, simulate, waitForReceipt } from "@/lib/client";
import { STRATEGY_LABEL, canonicalInputs, runSet } from "@/lib/model/engine";
import { faultText, holdPnl, leafFromJson, leafHash, merkleProof, rootFromProof, strategyPnl } from "@/lib/model/leaf";
import type { LeafScenario, SetInputs, SetResult } from "@/lib/model/types";
import { useJson } from "@/lib/useJson";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { signed, tone } from "@/components/studio/fmt";

/*
 * The public record: every set published on AoteraScenarioLedger, rebuilt in this browser from the inputs text stored in its
 * event (root reproduced or not), and a checker for any single scenario: the contract's own verify() through eth_call, then
 * recordCheck (passes) or challenge (faults) from the visitor's wallet. A downloaded set file can be checked offline too.
 */

type PublishedSet = {
  setId: number;
  publisher: string;
  root: string;
  inputsHash: string;
  scenarioCount: number;
  modelVersion: number;
  supersedes: number;
  supersededBy: number;
  status: "Open" | "Disputed" | "Unknown";
  publishedAt: number;
  inputs: string;
  tx: string;
  block: number;
  checks: { index: number; checker: string; tx: string }[];
  dispute: { index: number; challenger: string; faultBits: number; tx: string } | null;
};
type SetsAnswer = { deployed: boolean; ledger: string; fromBlock: number; toBlock: number; gaps: [number, number][]; sets: PublishedSet[]; counts: { published: number; checked: number; disputed: number }; readAt: number };

type Rebuilt = { ok: true; run: SetResult; same: boolean; canonical: boolean } | { ok: false; why: string };

function rebuild(text: string, root: string): Rebuilt {
  try {
    const inputs = JSON.parse(text) as SetInputs;
    const run = runSet(inputs);
    return { ok: true, run, same: run.root.toLowerCase() === root.toLowerCase(), canonical: canonicalInputs(inputs) === text };
  } catch (e) {
    return { ok: false, why: e instanceof Error ? e.message : "The inputs text could not be read." };
  }
}

export function Ledger() {
  const { data, error, loading } = useJson<SetsAnswer>("/api/sets", 60_000);
  const live = ledgerLive();
  return (
    <div className="grid gap-8" data-testid="ledger">
      <div className="card card-pad grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`chip ${live ? "good" : "warn"}`}>{live ? "Ledger deployed" : "Ledger not deployed yet"}</span>
          {data?.deployed ? (
            <>
              <span className="chip" data-testid="count-published">{data.counts.published} published</span>
              <span className="chip">{data.counts.checked} checks recorded</span>
              <span className="chip">{data.counts.disputed} disputes</span>
              <span className="chip">
                blocks {data.fromBlock.toLocaleString("en-US")} to {data.toBlock.toLocaleString("en-US")}
                {data.gaps.length ? `, ${data.gaps.length} unread ranges` : ""}
              </span>
            </>
          ) : null}
        </div>
        <p className="m-0 text-[13px] text-[var(--muted)]">
          {live ? (
            <>
              AoteraScenarioLedger at{" "}
              <a className="link" href={explorerAddress(CONTRACTS.ledger)} target="_blank" rel="noreferrer">
                {CONTRACTS.ledger}
              </a>{" "}
              on {CHAIN.name}. Sets are read from its events; each one is rebuilt here from its own inputs text.
            </>
          ) : (
            <>The ledger contract is written and tested but not deployed yet, so there is nothing on chain to list. A downloaded set file can still be checked below, offline.</>
          )}
        </p>
        {error && live ? <p className="m-0 text-[13px] neg">{error}</p> : null}
        {loading && !data && live ? <p className="m-0 text-[13px] text-[var(--muted)]">Reading the ledger&apos;s events…</p> : null}
      </div>
      {data?.sets.length ? (
        <div className="grid gap-5" data-rows="">
          {data.sets.map((s) => (
            <SetCard key={s.setId} s={s} />
          ))}
        </div>
      ) : data?.deployed ? (
        <p className="m-0 text-[14px] text-[var(--muted)]">No set has been published yet. Run one in the studio and publish it.</p>
      ) : null}
      <OfflineCheck sets={data?.sets ?? []} />
    </div>
  );
}

function SetCard({ s }: { s: PublishedSet }) {
  const r = useMemo(() => rebuild(s.inputs, s.root), [s.inputs, s.root]);
  const [pick, setPick] = useState<number | null>(null);
  return (
    <article className="card card-pad grid gap-4" data-testid={`set-${s.setId}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="t-h3 m-0">
          Set #{s.setId}
          {r.ok ? ` · ${STRATEGY_LABEL[r.run.inputs.strategy]} on ${r.run.inputs.underlying.label}, ${r.run.inputs.days} days` : ""}
        </h3>
        <div className="flex flex-wrap gap-2">
          <span className={`chip ${s.status === "Disputed" ? "bad" : s.status === "Open" ? "good" : ""}`} data-testid="set-status">
            {s.status}
          </span>
          <span className={`chip ${r.ok && r.same ? "good" : "bad"}`} data-testid="set-rebuilt">
            {r.ok ? (r.same ? "Root reproduced here" : "Root NOT reproduced") : "Inputs unreadable"}
          </span>
          {s.supersededBy ? <span className="chip warn">Superseded by #{s.supersededBy}</span> : null}
        </div>
      </div>
      <dl className="kv m-0">
        <dt>Publisher</dt>
        <dd>
          <a className="link" href={explorerAddress(s.publisher)} target="_blank" rel="noreferrer">
            {s.publisher}
          </a>
        </dd>
        <dt>Root</dt>
        <dd>{s.root}</dd>
        <dt>Published</dt>
        <dd>
          block {s.block.toLocaleString("en-US")}
          {s.publishedAt ? ` · ${new Date(s.publishedAt * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC` : ""} ·{" "}
          <a className="link" href={explorerTx(s.tx)} target="_blank" rel="noreferrer">
            tx
          </a>
        </dd>
        {s.dispute ? (
          <>
            <dt>Dispute</dt>
            <dd className="neg">
              scenario {s.dispute.index + 1} by {shortAddress(s.dispute.challenger)}: {faultText(s.dispute.faultBits).join("; ")} ·{" "}
              <a className="link" href={explorerTx(s.dispute.tx)} target="_blank" rel="noreferrer">
                tx
              </a>
            </dd>
          </>
        ) : null}
      </dl>
      {!r.ok ? <p className="m-0 text-[13px] neg">{r.why}</p> : null}
      {r.ok ? (
        <div className="matrix-wrap">
          <table className="matrix" style={{ minWidth: 640 }}>
            <thead>
              <tr>
                <th>Scenario</th>
                <th>Hold only</th>
                <th>Strategy</th>
                <th>Checks on chain</th>
                <th>Check it</th>
              </tr>
            </thead>
            <tbody>
              {r.run.scenarios.map((sc, i) => (
                <tr key={sc.spec.id} aria-selected={pick === i} onClick={() => setPick(i)}>
                  <td className="sc-name">{sc.spec.label}</td>
                  <td className={tone(sc.metrics.holdPnl)}>{signed(sc.metrics.holdPnl)}</td>
                  <td className={tone(sc.metrics.strategyPnl)}>{signed(sc.metrics.strategyPnl)}</td>
                  <td>{s.checks.filter((c) => c.index === i).length}</td>
                  <td>
                    <button type="button" className="chip orange" onClick={() => setPick(i)} data-testid={`check-${s.setId}-${i}`}>
                      Verify on chain
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {r.ok && pick !== null ? (
        <Verifier key={pick} setId={s.setId} leaf={r.run.scenarios[pick].leaf} proof={merkleProof(r.run.leaves, pick)} label={r.run.scenarios[pick].spec.label} inputsHash={r.run.inputsHash} status={s.status} />
      ) : null}
      {r.ok && !r.same ? (
        <p className="m-0 text-[13px] neg">
          The inputs text does not rebuild this root, so the published scenarios differ from what the inputs give. To dispute it on chain, paste the publisher&apos;s set file below: any
          of its scenarios whose numbers do not add up can be submitted.
        </p>
      ) : null}
    </article>
  );
}

type VerifyOut = { included: boolean; faultBits: number; hold: bigint; strategy: bigint };

function Verifier({ setId, leaf, proof, label, inputsHash, status }: { setId: number; leaf: LeafScenario; proof: `0x${string}`[]; label: string; inputsHash: `0x${string}`; status: string }) {
  const w = useWallet();
  const { open } = useWalletModal();
  const index = leaf.index;
  const [out, setOut] = useState<VerifyOut | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; tx?: string } | null>(null);
  const verify = async () => {
    setBusy("verify");
    setMsg(null);
    try {
      const [included, faultBits, hold, strategy] = await read<[boolean, bigint, bigint, bigint]>({ to: CONTRACTS.ledger, abi: LEDGER_ABI, fn: "verify", args: [BigInt(setId), leaf, proof] });
      setOut({ included, faultBits: Number(faultBits), hold, strategy });
    } catch (e) {
      setMsg({ ok: false, text: explain(e) });
    } finally {
      setBusy(null);
    }
  };
  const send = async (fn: "recordCheck" | "challenge") => {
    if (!w.address) return open();
    setBusy(fn);
    setMsg(null);
    try {
      if (!w.onChain) await w.switchNetwork();
      const data = encodeFunctionData({ abi: LEDGER_ABI, functionName: fn, args: [BigInt(setId), leaf, proof] });
      await simulate(w.address, CONTRACTS.ledger, data);
      const tx = await w.sendTransaction({ to: CONTRACTS.ledger, data });
      setMsg({ ok: true, text: "Sent. Waiting for the block…", tx });
      const rc = await waitForReceipt(tx);
      setMsg(rc.ok ? { ok: true, text: fn === "recordCheck" ? "Check recorded on chain." : "Set marked disputed on chain.", tx } : { ok: false, text: "The transaction failed.", tx });
    } catch (e) {
      setMsg({ ok: false, text: explain(e) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="rounded-lg border border-[var(--line-2)] bg-[#120b06] p-4" data-testid="verifier">
      <p className="m-0 text-[14px]">
        Set #{setId}, scenario {index + 1}: <b>{label}</b>. Leaf {leafHash(inputsHash, leaf).slice(0, 18)}… with a proof of {proof.length} hashes.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={`btn btn-orange btn-sm ${busy === "verify" ? "running" : ""}`} onClick={verify} disabled={Boolean(busy)} data-testid="verify-btn">
          Ask the contract (eth_call)
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => send("recordCheck")} disabled={Boolean(busy) || !out || !out.included || out.faultBits !== 0} data-testid="record-btn">
          Record this check
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => send("challenge")} disabled={Boolean(busy) || !out || !out.included || out.faultBits === 0 || status === "Disputed"} data-testid="challenge-btn">
          Dispute the set
        </button>
      </div>
      {out ? (
        <div className="pop mt-3 grid gap-1 text-[13px]" data-testid="verify-out">
          <p className={`m-0 ${out.included ? "pos" : "neg"}`}>{out.included ? "Included: this scenario rebuilds the set's root." : "Not included under this root."}</p>
          <p className={`m-0 ${out.faultBits === 0 ? "pos" : "neg"}`}>
            {out.faultBits === 0 ? "No faults: the contract's arithmetic and the cited Chainlink rounds agree with the declared numbers." : `Faults: ${faultText(out.faultBits).join("; ")}.`}
          </p>
          <p className="m-0 text-[var(--muted)]">
            Contract recomputed: hold {signed(Number(out.hold) / 1e8)}, strategy {signed(Number(out.strategy) / 1e8)}.
          </p>
        </div>
      ) : null}
      {msg ? (
        <p className={`m-0 mt-2 text-[13px] ${msg.ok ? "pos" : "neg"}`} role="status">
          {msg.text}{" "}
          {msg.tx ? (
            <a className="link" href={explorerTx(msg.tx)} target="_blank" rel="noreferrer">
              View transaction
            </a>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/** Checks a downloaded set file with no chain at all: inputs rebuild the root, every leaf's arithmetic, every proof. */
function OfflineCheck({ sets }: { sets: PublishedSet[] }) {
  const [text, setText] = useState("");
  const [res, setRes] = useState<{ ok: boolean; lines: string[]; match: PublishedSet | null; leaves: { label: string; leaf: LeafScenario; proof: `0x${string}`[]; bad: boolean }[]; inputsHash: `0x${string}` } | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const check = () => {
    const lines: string[] = [];
    let ok = true;
    let match: PublishedSet | null = null;
    const leaves: { label: string; leaf: LeafScenario; proof: `0x${string}`[]; bad: boolean }[] = [];
    let ih = "0x" as `0x${string}`;
    try {
      const b = JSON.parse(text) as { inputs: string; root: string; scenarios: { label: string; leaf: Record<string, unknown>; proof: `0x${string}`[] }[] };
      const r = rebuild(b.inputs, b.root);
      if (!r.ok) throw new Error(r.why);
      ih = r.run.inputsHash;
      lines.push(r.same ? `Root ${b.root.slice(0, 14)}… rebuilt from the inputs text.` : "The inputs text does NOT rebuild this root.");
      ok &&= r.same;
      match = sets.find((x) => x.root.toLowerCase() === String(b.root).toLowerCase()) ?? null;
      lines.push(match ? `This root is published on chain as set #${match.setId} (${match.status}).` : "This root is not among the published sets read here.");
      b.scenarios.forEach((s, i) => {
        const leaf: LeafScenario = leafFromJson(s.leaf);
        const arith = holdPnl(leaf) === leaf.holdPnl && strategyPnl(leaf) === leaf.strategyPnl;
        const inTree = rootFromProof(leafHash(r.run.inputsHash, leaf), s.proof) === b.root;
        leaves.push({ label: s.label, leaf, proof: s.proof, bad: !arith });
        ok &&= arith && inTree;
        lines.push(`${i + 1}. ${s.label}: ${inTree ? "in the tree" : "NOT in the tree"}, ${arith ? "numbers add up" : "numbers do NOT add up"}${leaf.feed !== "0x0000000000000000000000000000000000000000" ? ` (feed ${feedByAddress(leaf.feed)?.label ?? leaf.feed}; its rounds are checked on chain only)` : ""}.`);
      });
    } catch (e) {
      ok = false;
      lines.push(e instanceof Error ? e.message : "Not a set file.");
    }
    setRes({ ok, lines, match, leaves, inputsHash: ih });
    setPick(null);
  };
  return (
    <section className="card card-pad grid gap-3" data-testid="offline">
      <h3 className="t-h3 m-0">Check a set file offline</h3>
      <p className="m-0 text-[13px] text-[var(--muted)]">Paste a file downloaded from the studio. The inputs are rebuilt into every scenario, and each leaf and proof is checked in this browser. Chainlink rounds need the chain.</p>
      <textarea className="input min-h-[120px]" value={text} onChange={(e) => setText(e.target.value)} placeholder='{"app":"aotera","inputs":"…","root":"0x…","scenarios":[…]}' aria-label="Set file" data-testid="offline-input" />
      <div>
        <button type="button" className="btn btn-orange btn-sm" onClick={check} disabled={!text.trim()} data-testid="offline-btn">
          Check the file
        </button>
      </div>
      {res ? (
        <div className={`pop text-[13px] ${res.ok ? "pos" : "neg"}`} data-testid="offline-out">
          {res.lines.map((l) => (
            <p key={l} className="m-0">
              {l}
            </p>
          ))}
        </div>
      ) : null}
      {res?.match ? (
        <div className="flex flex-wrap gap-2">
          {res.leaves.map((l, i) => (
            <button key={i} type="button" className={`chip ${l.bad ? "bad" : ""}`} onClick={() => setPick(i)} data-testid={`file-leaf-${i}`}>
              {l.bad ? "Faulty: " : ""}
              {l.label}
            </button>
          ))}
        </div>
      ) : null}
      {res?.match && pick !== null ? (
        <Verifier key={pick} setId={res.match.setId} leaf={res.leaves[pick].leaf} proof={res.leaves[pick].proof} label={res.leaves[pick].label} inputsHash={res.inputsHash} status={res.match.status} />
      ) : null}
    </section>
  );
}
