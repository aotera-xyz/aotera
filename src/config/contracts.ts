import { isAddress } from "@/config/brand";

/*
 * Aotera's own contract on Robinhood Chain (chain 4663). NOT DEPLOYED YET: the owner deploys it from /deploy (localhost only),
 * then writes the address, block and creation tx below. Check it yourself afterwards:
 *   npm run verify-deployment -- --ledger <address> --ledger-tx <tx>
 *   ledger  AoteraScenarioLedger (+ internal libraries AoteraMerkle and AoteraPayoff, inlined): scenario sets published as a
 *           Merkle root plus their full inputs text; anyone verifies one scenario with a proof (arithmetic and cited Chainlink
 *           rounds recomputed on chain), records a passing check, or disputes a set by recomputation. No funds, no admin.
 * The studio works without it (every scenario, chart and decision log is computed in the browser).
 */
const DEPLOYED = {
  ledger: "TBA",
  /** Block of the deployment transaction (log scans start here). */
  block: 0,
  /** Creation transaction. */
  tx: "",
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
