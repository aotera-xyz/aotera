import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { selectors, verifyDeployment } from "./verify-lib.mjs";

const require = createRequire(import.meta.url);
const { keccak256, toHex } = require("viem");
const keccak = (s) => keccak256(toHex(s));
const ART = JSON.parse(readFileSync(new URL("../src/lib/contracts/artifacts.json", import.meta.url), "utf8")).contracts;
const R = ART.AoteraScenarioLedger;
const LEDGER = `0x${"5e4d".padStart(40, "0")}`;
const TX1 = `0x${"ab".repeat(32)}`;
const word = (n) => `0x${BigInt(n).toString(16).padStart(64, "0")}`;

function chain(over = {}) {
  const sel = selectors(ART, keccak);
  const consts = { [sel["MAX_SCENARIOS()"]]: word(64), [sel["MAX_INPUTS_BYTES()"]]: word(6144), [sel["MAX_PROOF_LENGTH()"]]: word(16), ...over.consts };
  return async (method, params) => {
    if (method === "eth_chainId") return over.chainId ?? "0x1237";
    if (method === "eth_getCode") return params[0] === LEDGER ? (over.code ?? R.runtime) : "0x";
    if (method === "eth_call") return consts[params[0].data];
    if (method === "eth_getTransactionByHash") return params[0] === TX1 ? { input: over.input ?? R.creation, to: over.to ?? null } : null;
    if (method === "eth_getTransactionReceipt") return params[0] === TX1 ? { status: over.status ?? "0x1", contractAddress: over.created ?? LEDGER } : null;
    throw new Error(`unexpected ${method}`);
  };
}
const run = (over = {}, args = {}) => verifyDeployment({ ledger: LEDGER, ledgerTx: TX1, rpc: chain(over), ART, keccak, ...args });

test("the ledger artifact has no immutables and the ABI has the three constants", () => {
  assert.equal(R.immutables.length, 0);
  for (const n of ["MAX_SCENARIOS", "MAX_INPUTS_BYTES", "MAX_PROOF_LENGTH", "publish", "verify", "challenge", "recordCheck"]) assert.ok(R.abi.some((f) => f.name === n), n);
});

test("a faithful deployment is a MATCH", async () => {
  const r = await run();
  assert.equal(r.ok, true, r.lines.join("\n"));
  assert.equal(r.lines.filter((l) => l.startsWith("OK")).length, 6);
});

test("every deviation fails closed", async () => {
  const cases = [
    { chainId: "0x1" },
    { code: R.runtime.slice(0, -2) + "00" },
    { consts: { [selectors(ART, keccak)["MAX_SCENARIOS()"]]: word(65) } },
    { input: R.creation + "00" },
    { status: "0x0" },
    { created: `0x${"1".repeat(40)}` },
    { to: LEDGER },
  ];
  for (const c of cases) assert.equal((await run(c)).ok, false, JSON.stringify(c));
  assert.equal((await run({}, { ledgerTx: undefined })).ok, false);
  assert.equal((await run({}, { ledger: "0x12" })).ok, false);
  const broken = await verifyDeployment({ ledger: LEDGER, ledgerTx: TX1, ART, keccak, rpc: async () => { throw new Error("down"); } });
  assert.equal(broken.ok, false);
});
