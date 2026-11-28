// Builds a scenario set from the newest Chainlink ETH / USD round (preset paths, default rules) and prints the publish()
// calldata plus the set file the studio would download. Used by the end-to-end test and for demo transactions.
//   npx tsx scripts/demo-set.mts --rpc <url> [--tamper <index>] [--out <file.json>]
// --tamper i adds one unit (1e-8 USD) to scenario i's declared strategy result AFTER computing it, so the published root
// commits a scenario whose numbers do not add up: the case a challenge() must catch. Never publish a tampered set on mainnet.
import { writeFileSync } from "node:fs";
import { encodeFunctionData } from "viem";
import artifacts from "../src/lib/contracts/artifacts.json";
import { defaultInputs, runSet } from "../src/lib/model/engine";
import { leafHash, leafToJson, merkleProof, merkleRoot } from "../src/lib/model/leaf";
import { PRESET_SCENARIOS } from "../src/lib/model/paths";
import { MODEL_VERSION } from "../src/lib/model/types";

const args = process.argv.slice(2);
const opt = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const RPC = opt("--rpc") ?? "https://rpc.mainnet.chain.robinhood.com";
const FEED = "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9";

const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: FEED, data: "0xfeaf968c" }, "latest"] }) });
const raw = ((await r.json()) as { result: string }).result;
const word = (i: number) => BigInt(`0x${raw.slice(2 + 64 * i, 2 + 64 * (i + 1))}`);
const inputs = defaultInputs({ label: "ETH / USD", feed: FEED, anchorRound: word(0).toString(), spotE8: word(1).toString(), spotAt: Number(word(3)) }, 60, "manual");
inputs.scenarios = PRESET_SCENARIOS.map((s) => ({ ...s }));
const run = runSet(inputs);
const tamper = opt("--tamper");
let leaves = run.leaves;
const scen = run.scenarios.map((s) => ({ ...s, leaf: { ...s.leaf } }));
if (tamper !== undefined) {
  scen[Number(tamper)].leaf.strategyPnl += 1n;
  leaves = scen.map((s) => leafHash(run.inputsHash, s.leaf));
}
const root = merkleRoot(leaves);
const data = encodeFunctionData({ abi: artifacts.contracts.AoteraScenarioLedger.abi, functionName: "publish", args: [root, scen.length, MODEL_VERSION, 0n, run.inputsText] });
const bundle = {
  app: "aotera",
  model: MODEL_VERSION,
  inputs: run.inputsText,
  inputsHash: run.inputsHash,
  root,
  scenarios: scen.map((s, i) => ({ label: s.spec.label, leaf: leafToJson(s.leaf), leafHash: leaves[i], proof: merkleProof(leaves, i) })),
};
const out = opt("--out");
if (out) writeFileSync(out, JSON.stringify(bundle, null, 2));
console.log(JSON.stringify({ root, inputsHash: run.inputsHash, scenarios: scen.length, calldata: data }));
