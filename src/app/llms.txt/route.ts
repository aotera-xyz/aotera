import { BRAND, CHAIN } from "@/config/brand";
import { CONTRACTS, CONTRACT_NAME, ledgerLive } from "@/config/contracts";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.slogan} ${BRAND.name} evaluates ONE options strategy (protective put, covered call or collar) across MANY price paths side by side: constructed stress paths (crash, slow slide, dip and recover, chop, drift up, rally, custom) and a replay of the last weeks of real Chainlink rounds on ${CHAIN.name}. Each path shows the result next to simply holding, the modelled premium and its time value, and the rule-based decision that produced every step. Premiums are modelled with Black-Scholes from inputs shown on the page (volatility source and value, rate, days); they are not market quotes and no options venue is assumed on ${CHAIN.name}. Simulation only, no funds move, not advice. The agent is fixed rule-based code, not a language model. Not affiliated with Robinhood.`,
    "",
    `Network: ${CHAIN.name} (chain ${CHAIN.id}), gas ETH`,
    `Studio (scenario matrix): ${BRAND.url}/studio`,
    `Ledger (${ledgerLive() ? "published sets, verify a scenario, dispute" : "contract not deployed yet; offline check of a downloaded set file works today"}): ${BRAND.url}/sets`,
    `Method (model, paths, rules, limits): ${BRAND.url}/method`,
    `Proof (chain id, block, contract, event counts, commit): ${BRAND.url}/api/proof (short form: ${BRAND.url}/api/health)`,
    `Prices (Chainlink, newest rounds): ${BRAND.url}/api/feeds`,
    `Daily history + realized volatility: ${BRAND.url}/api/history?id=eth&days=30`,
    `Published sets (events): ${BRAND.url}/api/sets`,
    `${CONTRACT_NAME}: ${ledgerLive() ? `${CONTRACTS.ledger} (block ${CONTRACTS.block}, source verified: ${CHAIN.explorer}/address/${CONTRACTS.ledger}?tab=contract)` : "not deployed yet"}`,
    `Source code (MIT): ${BRAND.github}`,
    `X: ${BRAND.x}`,
    `Token: ${BRAND.symbol} ${BRAND.ca === "TBA" ? "(contract address TBA; the studio never needs it)" : BRAND.ca}`,
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
