// Checks behind scripts/verify-deployment.mjs, free of I/O so they can be tested with a fake chain.
//
// How it decides that an address runs this repository's AoteraScenarioLedger:
//   - The contract has no constructor arguments and no immutables, so its runtime code must equal
//     src/lib/contracts/artifacts.json byte for byte (`npm run contracts:artifacts -- --check` proves the file is a fresh
//     forge build).
//   - Its public constants must answer the documented values (MAX_SCENARIOS 64, MAX_INPUTS_BYTES 6144, MAX_PROOF_LENGTH 16).
//   - The creation transaction is required (no tx => FAIL, never MATCH). It must have succeeded, created exactly the address
//     checked, have no recipient, and carry exactly this build's creation code.
// Every check fails closed: an RPC error, an empty or malformed answer is a FAIL, never a skip.

export const CHAIN_ID = 4663;
export const NAME = "AoteraScenarioLedger";
const CONSTANTS = [
  ["MAX_SCENARIOS()", 64n],
  ["MAX_INPUTS_BYTES()", 6144n],
  ["MAX_PROOF_LENGTH()", 16n],
];

const isAddr = (v) => typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v);
const isHex = (v) => typeof v === "string" && /^0x([0-9a-fA-F]{2})*$/.test(v);
const isTx = (v) => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/** Selectors of the constant getters (first 4 bytes of keccak256 of the signature). */
export function selectors(ART, keccak) {
  const out = {};
  for (const [sig] of CONSTANTS) out[sig] = keccak(sig).slice(0, 10);
  return out;
}

/** input: { ledger, ledgerTx, rpc, ART, keccak }. Returns { ok, lines }. */
export async function verifyDeployment({ ledger, ledgerTx, rpc, ART, keccak }) {
  const lines = [];
  let failed = false;
  const ok = (m) => lines.push(`OK   ${m}`);
  const fail = (m) => {
    failed = true;
    lines.push(`FAIL ${m}`);
  };
  const done = () => ({ ok: !failed, lines });
  const a = ART[NAME];
  if (!a) {
    fail(`${NAME} missing from artifacts.json`);
    return done();
  }
  try {
    const id = await rpc("eth_chainId", []);
    if (Number(BigInt(id)) !== CHAIN_ID) {
      fail(`chain id ${id}, expected ${CHAIN_ID}`);
      return done();
    }
    ok(`chain id ${CHAIN_ID} (Robinhood Chain)`);
  } catch (e) {
    fail(`chain id unreadable: ${e.message}`);
    return done();
  }
  if (!isAddr(ledger)) {
    fail("give --ledger <address>");
    return done();
  }
  try {
    const c = await rpc("eth_getCode", [ledger, "latest"]);
    if (!isHex(c) || c.length <= 2) throw new Error(`no code at ${ledger}`);
    if (same(c, a.runtime)) ok(`${NAME} at ${ledger}: runtime matches this build byte for byte`);
    else fail(`${NAME} at ${ledger}: runtime differs from this build`);
  } catch (e) {
    fail(`${NAME}: ${e.message}`);
  }
  const sel = selectors(ART, keccak);
  for (const [sig, want] of CONSTANTS) {
    try {
      const r = await rpc("eth_call", [{ to: ledger, data: sel[sig] }, "latest"]);
      if (isHex(r) && r.length === 66 && BigInt(r) === want) ok(`${sig} = ${want}`);
      else fail(`${sig} answered ${r}, expected ${want}`);
    } catch (e) {
      fail(`${sig} unreadable: ${e.message}`);
    }
  }
  if (!isTx(ledgerTx)) {
    fail(`${NAME}: no valid creation tx given; runtime alone is not a full match`);
    return done();
  }
  try {
    const [t, rc] = await Promise.all([rpc("eth_getTransactionByHash", [ledgerTx]), rpc("eth_getTransactionReceipt", [ledgerTx])]);
    if (!t || !rc) fail(`${NAME}: creation tx ${ledgerTx} not found`);
    else if (rc.status !== "0x1") fail(`${NAME}: creation tx failed`);
    else if (!same(rc.contractAddress, ledger)) fail(`${NAME}: tx created ${rc.contractAddress}, not ${ledger}`);
    else if (t.to) fail(`${NAME}: tx has a recipient, not a deployment`);
    else if (same(t.input, a.creation)) ok(`${NAME}: creation input is exactly this build's creation code (no constructor arguments)`);
    else fail(`${NAME}: creation input differs from this build`);
  } catch (e) {
    fail(`${NAME}: creation tx unreadable: ${e.message}`);
  }
  return done();
}
