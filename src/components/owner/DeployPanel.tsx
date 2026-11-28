"use client";

import { useState } from "react";
import artifacts from "@/lib/contracts/artifacts.json";
import { CHAIN, explorerTx } from "@/config/brand";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { explain, waitForReceipt } from "@/lib/client";

/* Deploys AoteraScenarioLedger from the owner's wallet and prints what to paste into src/config/contracts.ts. */
export function DeployPanel() {
  const wallet = useWallet();
  const { open } = useWalletModal();
  const [out, setOut] = useState<string | null>(null);
  const [tx, setTx] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const a = artifacts.contracts.AoteraScenarioLedger;
  async function deploy() {
    setErr(null);
    setBusy(true);
    try {
      const hash = await wallet.sendTransaction({ data: a.creation });
      setTx(hash);
      const r = await waitForReceipt(hash, 300_000);
      if (!r.ok || !r.contractAddress) throw new Error("The deployment reverted.");
      setOut(`ledger: "${r.contractAddress.toLowerCase()}",\nblock: ${r.blockNumber},\ntx: "${hash}",`);
    } catch (e) {
      setErr(explain(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="wrap-wide pb-28">
      <section className="card card-pad grid max-w-[760px] gap-4">
        <p className="m-0 text-[14px] text-[var(--muted)]">
          AoteraScenarioLedger: creation code {(a.creation.length - 2) / 2} bytes, sha256 {a.sha256.slice(0, 16)}…, no constructor arguments, no owner. Network: {CHAIN.name} ({CHAIN.id}).
        </p>
        {!wallet.address ? (
          <button type="button" className="btn btn-orange" onClick={open}>
            Connect the owner wallet
          </button>
        ) : !wallet.onChain ? (
          <button type="button" className="btn btn-orange" onClick={wallet.switchNetwork}>
            Switch to {CHAIN.name}
          </button>
        ) : (
          <button type="button" className={`btn btn-orange ${busy ? "running" : ""}`} onClick={deploy} disabled={busy} data-testid="deploy-go">
            {busy ? "Waiting for the receipt…" : "Deploy the ledger"}
          </button>
        )}
        {tx ? (
          <a className="link text-[13px]" href={explorerTx(tx)} target="_blank" rel="noreferrer">
            {tx}
          </a>
        ) : null}
        {err ? <p className="note m-0 neg">{err}</p> : null}
        {out ? (
          <pre className="m-0 overflow-x-auto rounded-lg bg-[#0b0704] p-4 text-[12.5px]" data-testid="deploy-out">
            {out}
          </pre>
        ) : null}
        <p className="m-0 text-[13px] text-[var(--faint)]">
          Then paste the three lines into DEPLOYED in src/config/contracts.ts, run npm run verify-deployment, verify the source with the kit in referensi/explorer, and remove this page.
        </p>
      </section>
    </div>
  );
}
