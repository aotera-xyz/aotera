import { isAddress } from "@/config/brand";

/*
 * Aotera's own contract on Robinhood Chain (chain 4663), deployed 28 Nov 2026 and verified on Blockscout. Check it yourself:
 *   npm run verify-deployment -- --ledger <address> --ledger-tx <tx>
 *   ledger  AoteraScenarioLedger (+ internal libraries AoteraMerkle and AoteraPayoff, inlined): scenario sets published as a
 *           Merkle root plus their full inputs text; anyone verifies one scenario with a proof (arithmetic and cited Chainlink
 *           rounds recomputed on chain), records a passing check, or disputes a set by recomputation. No funds, no admin.
 * The studio works without it (every scenario, chart and decision log is computed in the browser).
 */
const DEPLOYED = {
  ledger: "0x18a4c6254ba617f0e90c0321021cdd7c76a907d7",
  /** Block of the deployment transaction (log scans start here). */
  block: 124873962,
  /** Creation transaction. */
  tx: "0x9034c0366453c8ee0d8af4e5cecc20360626a81d43ec937132ce5afe0e5f39ec",
};

/**
 * Local tests only: NEXT_PUBLIC_AOTERA_TEST_CONTRACTS='{"ledger":"0x…","block":1}' at build time points a second build at a
 * contract on an anvil chain. Never set it on Vercel.
 */
function testOverride(): typeof DEPLOYED | null {
  const raw = process.env.NEXT_PUBLIC_AOTERA_TEST_CONTRACTS;
  if (!raw) return null;
  try {
    const v = { ...DEPLOYED, ...(JSON.parse(raw) as Partial<typeof DEPLOYED>) };
    return isAddress(v.ledger) ? v : null;
  } catch {
    return null;
  }
}

export const CONTRACTS = testOverride() ?? DEPLOYED;
export const ledgerLive = () => isAddress(CONTRACTS.ledger);
export const CONTRACT_NAME = "AoteraScenarioLedger" as const;
