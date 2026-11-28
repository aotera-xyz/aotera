# Aotera

Aotera runs one options strategy across many price paths side by side. A protective put looks expensive in a rally and cheap in a crash; seeing one path at a time hides that. You pick an underlying priced by Chainlink on Robinhood Chain, a strategy (protective put, covered call or collar) and the rules of a small rule-based agent, then run the matrix: crash, slow slide, dip and recover, chop, drift up, rally, your own move and a replay of the last 30 days of real prices. Every path shows the result next to simply holding, the modelled premium and how much of it was time value, and the rule behind every decision. A finished set can be committed as a Merkle root on the `AoteraScenarioLedger` contract, live on Robinhood Chain at `0x18a4c6254ba617f0e90c0321021cdd7c76a907d7` since 28 Nov 2026, so anyone can recompute any scenario later.

Test options strategies. Understand each decision. A scenario studio for options strategies on Robinhood Chain prices.

## Read this before anything else

This repository is the working code behind https://aotera.xyz.

- **What runs today.** The scenario studio, in the browser: Black-Scholes premiums from inputs shown on the page (volatility and where it came from, rate, days), six constructed price paths plus a custom move, a day-by-day replay of real Chainlink rounds, a rule-based agent (six rules of code, no language model), a cost split per path, charts and a decision log. The same inputs always give the same results.
- **Live data.** Prices are the newest Chainlink rounds of ten feeds on Robinhood Chain (crypto and US equity feeds), read through the site's own rate-limited relay, each shown with its round id and age. Realized volatility is computed from one round per day.
- **The contract.** `AoteraScenarioLedger` stores a scenario set as a Merkle root plus the hash of its full inputs text (the text itself is in the event). Anyone can verify one scenario against the root on chain: the contract recomputes its arithmetic and reads the Chainlink rounds it cites. Anyone can record a passing check, and anyone can mark a set disputed by submitting one of its scenarios whose numbers do not add up. No funds, no owner, no upgrade. **It is deployed** on Robinhood Chain at [`0x18a4c6254ba617f0e90c0321021cdd7c76a907d7`](https://robinhoodchain.blockscout.com/address/0x18a4c6254ba617f0e90c0321021cdd7c76a907d7?tab=contract) (source verified on Blockscout); the studio works without it.
- **Planned, not built.** More strategies (spreads, rolls), token features, and real-money execution, which would need a real options venue on the chain first.
- **What nothing here claims.** Premiums are modelled, not quoted, and no options venue is assumed on Robinhood Chain. Simulated results are not future results. A set that passes every check is arithmetic that adds up, not advice. No promised value for $AOTERA.

## Layout

| Path | What it is |
|---|---|
| `src/lib/model/` | The engine: Black-Scholes, price paths, the rule-based agent, canonical inputs, leaves and the Merkle tree. Pure and unit tested. |
| `src/lib/history.ts` | Picking one Chainlink round per day and realized volatility. |
| `src/lib/server/` | Chain reads: Chainlink prices and history, the ledger's events, the proof endpoint, relay, rate limits. |
| `src/app/` | Pages (`/`, `/studio`, `/sets`, `/method`, `/token`) and API routes (`/api/feeds`, `/api/history`, `/api/sets`, `/api/proof`, `/api/health`, `/api/chain`, `/api/rpc`) and `/llms.txt`. |
| `src/components/` | The studio, the ledger page, home sections, charts, the wallet dialog. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `contracts.ts` (ledger address), `feeds.ts` (Chainlink feeds read). |
| `contracts/` | Solidity sources (`src/`) and Foundry tests (`test/`: unit, fuzz, invariant, fork). |
| `scripts/` | `verify-deployment`, the contract artifact builder, the parity vector and a set builder used by tests. |
| `public/` | Static images and wallet icons. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test --no-match-contract Fork
```

The fork tests need a Robinhood Chain RPC: `forge test --match-contract Fork --fork-url <rpc> --evm-version cancun`.

### What was checked for this snapshot

2026-11-28 (UTC), Node.js 25.8.2, forge 1.5.1. Before deployment: `npm run typecheck` exit 0; `npm run lint` clean; `npm test` 39 pass / 0 fail (Black-Scholes against textbook values and put-call parity, paths, the agent's rules, leaf arithmetic, a Merkle root shared with the Solidity tests, history picking and realized volatility, relay, rate limits, verify-deployment); `npm run build` 21 routes; `forge test --no-match-contract Fork` 22 unit and fuzz tests + 3 invariant tests passed (1,024 fuzz runs, 64 x 48 invariant calls; hostile feeds, field rules, honest sets never disputable); 2 fork tests passed against Robinhood Chain with the real ETH / USD and NVDA / USD Chainlink rounds. An end-to-end run on an anvil fork of Robinhood Chain (chain id 4663) passed 8 of 8 steps: wallet dialog and network add, navbar at 360/390/1440, the studio on the forked Chainlink round with the 30-day replay, a set published from the wallet whose root the ledger page rebuilt, one scenario verified by the contract and the check recorded, a tampered set flagged and disputed on chain from its set file, `/api/proof` event counts, the home page live strip; then `verify-deployment` MATCH (and a mismatch for a wrong address). Deployment gas on the fork: 1,581,197.

After the mainnet deployment (same day): the creation transaction `0x9034c0366453c8ee0d8af4e5cecc20360626a81d43ec937132ce5afe0e5f39ec` has status 1, deployed `0x18a4c6254ba617f0e90c0321021cdd7c76a907d7` in block 124,873,962 and used 1,581,197 gas, the same as the fork; `npm run verify-deployment` printed MATCH (runtime byte for byte, constants `MAX_SCENARIOS` 64, `MAX_INPUTS_BYTES` 6144, `MAX_PROOF_LENGTH` 16, creation input exactly this build's creation code, no constructor arguments); the source was verified on Blockscout from the standard JSON input; `npm run typecheck` exit 0, `npm test` 39 pass / 0 fail, `npm run build` passed, and `/api/proof` reported the address with `runtimeMatchesBuild: true`. Not run: a publish, check or dispute on mainnet (no set has been published yet; the anvil fork run above covers those paths).

## Look at the site

```
npm install
npm run build
npm start
```

Then open http://localhost:6980. Nothing needs to be configured; no wallet is needed to run the studio.

## Contracts

Deployed on Robinhood Chain (chain id 4663):

| Contract | Address | Block | Creation tx |
|---|---|---|---|
| `AoteraScenarioLedger` | [`0x18a4c6254ba617f0e90c0321021cdd7c76a907d7`](https://robinhoodchain.blockscout.com/address/0x18a4c6254ba617f0e90c0321021cdd7c76a907d7?tab=contract) | [124873962](https://robinhoodchain.blockscout.com/block/124873962) | [`0x9034c036…0e5f39ec`](https://robinhoodchain.blockscout.com/tx/0x9034c0366453c8ee0d8af4e5cecc20360626a81d43ec937132ce5afe0e5f39ec) |

The source is verified on Blockscout. The two libraries below are internal and inlined into the ledger, so they have no address of their own.

| Contract | What it does |
|---|---|
| `AoteraScenarioLedger` | `publish(root, count, modelVersion, supersedes, inputs)`, `verify(setId, scenario, proof)` (view), `recordCheck`, `challenge`, `getSet`, `feedFaults`. |
| `AoteraPayoff` (library) | The scenario arithmetic at expiry: hold, put leg, call leg; every division truncates toward zero, exactly like the site. |
| `AoteraMerkle` (library) | Sorted-pair Merkle proofs. Leaves are a double keccak of the encoded scenario and the set's inputs hash. |

Fault bits: 1 a field is out of range, 2 the hold result is wrong, 4 the strategy result is wrong, 8 a cited Chainlink round does not give the declared price or move, 16 a cited round cannot be read. The contract checks the arithmetic built on the premiums, not the option model itself.

## Verify a deployment

Prove the deployed address runs this code:

```
cd contracts && bash setup.sh && forge build --force && cd ..
npm run contracts:artifacts -- --check
npm run verify-deployment -- --ledger 0x18a4c6254ba617f0e90c0321021cdd7c76a907d7 --ledger-tx 0x9034c0366453c8ee0d8af4e5cecc20360626a81d43ec937132ce5afe0e5f39ec
```

It prints MATCH only when the runtime code equals this build byte for byte, the public constants answer the documented values, and the creation transaction carries exactly this build's creation code.

## Add the network to your wallet

Robinhood Chain, chain id 4663, gas in ETH, RPC `https://rpc.mainnet.chain.robinhood.com`, explorer `https://robinhoodchain.blockscout.com`. The site adds it for you when you connect.

## Data sources and limits

- Chainlink price feeds on Robinhood Chain (addresses in `src/config/feeds.ts`). Equity feeds follow US market hours and do not move at weekends.
- Black-Scholes, European options, no dividends, one volatility for the whole term. Venue fees, spreads, slippage and taxes are not modelled.
- Constructed paths are stress shapes, not forecasts; the history path is one past path.
- When no feed can be read, the studio uses a labelled sample price and the set cites no rounds.

## Token

$AOTERA is a community token. Its contract address is `0xffe7669fa7fefa0639aa3ea93aec4e8d3e86cfbd` (launched on Pons, https://aotera.xyz/token). The studio, the ledger and every check work without it. Token features (extra quota, many sets at once, deeper reports) are a Concept and not built.

## Deploy your own

Nothing is required. Optional environment variables:

| Name | Format | Use |
|---|---|---|
| `ROBINHOOD_RPC_URL` | `https://…` | Server-side Robinhood Chain RPC (log scans, batches). |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | `https://…` | Browser RPC override; exposed to visitors. |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | 32 hex characters | Enables WalletConnect in the wallet dialog. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | URL, token | Shared rate-limit storage; without it limits are per instance. |
| `STORE_KEY_PREFIX` | text | Key prefix in that storage (default `aotera:`). |

## Contributing

Issues and pull requests are welcome. Keep the model deterministic, keep every number sourced, and run `npm test` and `forge test` before opening a pull request. To work on your own copy, fork the repository or use Download ZIP.

## Security

Please report security problems privately through the repository's Security tab ("Report a vulnerability"), not in a public issue.
If the Security tab does not offer a private report, open an issue titled 'security contact' without details and we will reply with a private channel.

## Notices and license

MIT, see `LICENSE`. Fonts: Geist and Geist Mono (SIL Open Font License, `src/fonts/`). Robinhood Chain is named as a network only; Aotera is not affiliated with Robinhood or Chainlink.
