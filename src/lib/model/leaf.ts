import { concat, encodeAbiParameters, keccak256, toBytes, type Hex } from "viem";
import type { LeafScenario } from "./types";

/*
 * The on-chain side of a scenario: AoteraPayoff's arithmetic in BigInt (every division truncates toward zero, like
 * Solidity), the leaf hash AoteraScenarioLedger.leafHash computes, and the sorted-pair Merkle tree.
 */

export const PROTECTIVE_PUT = 1;
export const COVERED_CALL = 2;
export const COLLAR = 3;
export const HEDGED = 1;
export const PUT_CLOSED_EARLY = 2;

/** Fault bits, as the contract returns them. */
export const FAULTS: [number, string][] = [
  [1, "A field is out of range or does not fit the strategy"],
  [2, "The hold result does not equal units x (end price - entry price)"],
  [4, "The strategy result does not follow from its option legs"],
  [8, "A cited Chainlink round does not give the declared price or move"],
  [16, "A cited Chainlink round could not be read"],
];

export function faultText(bits: number): string[] {
  return FAULTS.filter(([b]) => (bits & b) !== 0).map(([, t]) => t);
}

const ONE = 10n ** 18n;
const hasPut = (k: number) => k === PROTECTIVE_PUT || k === COLLAR;
const hasCall = (k: number) => k === COVERED_CALL || k === COLLAR;

export function holdPnl(s: LeafScenario): bigint {
  return ((s.sT - s.s0) * s.units) / ONE;
}

export function strategyPnl(s: LeafScenario): bigint {
  let p = holdPnl(s);
  if ((s.flags & HEDGED) === 0) return p;
  const hedged = (s.units * BigInt(s.coverBps)) / 10_000n;
  if (hasPut(s.strategy)) {
    const pay = (s.flags & PUT_CLOSED_EARLY) !== 0 ? s.putExitValue : s.putStrike > s.sT ? s.putStrike - s.sT : 0n;
    p += ((pay - s.putPremium) * hedged) / ONE;
  }
  if (hasCall(s.strategy)) {
    const owed = s.sT > s.callStrike ? s.sT - s.callStrike : 0n;
    p += ((s.callPremium - owed) * hedged) / ONE;
  }
  return p;
}

export const SCENARIO_COMPONENTS = [
  { name: "index", type: "uint32" },
  { name: "strategy", type: "uint8" },
  { name: "flags", type: "uint8" },
  { name: "coverBps", type: "uint16" },
  { name: "units", type: "uint256" },
  { name: "s0", type: "uint256" },
  { name: "sT", type: "uint256" },
  { name: "putStrike", type: "uint256" },
  { name: "putPremium", type: "uint256" },
  { name: "putExitValue", type: "uint256" },
  { name: "callStrike", type: "uint256" },
  { name: "callPremium", type: "uint256" },
  { name: "feed", type: "address" },
  { name: "anchorRound", type: "uint80" },
  { name: "fromRound", type: "uint80" },
  { name: "toRound", type: "uint80" },
  { name: "holdPnl", type: "int256" },
  { name: "strategyPnl", type: "int256" },
] as const;

/** keccak256(bytes.concat(keccak256(abi.encode(inputsHash, scenario)))): the contract's leafHash. */
export function leafHash(inputsHash: Hex, s: LeafScenario): Hex {
  const enc = encodeAbiParameters([{ type: "bytes32" }, { type: "tuple", components: SCENARIO_COMPONENTS }], [inputsHash, s]);
  return keccak256(keccak256(enc, "bytes"));
}

export function inputsHashOf(text: string): Hex {
  return keccak256(toBytes(text));
}

export function hashPair(a: Hex, b: Hex): Hex {
  const [x, y] = BigInt(a) < BigInt(b) ? [a, b] : [b, a];
  return keccak256(concat([x, y]));
}

function up(level: Hex[]): Hex[] {
  const next: Hex[] = [];
  for (let k = 0; k < level.length; k += 2) next.push(k + 1 < level.length ? hashPair(level[k], level[k + 1]) : level[k]);
  return next;
}

/** Root of the sorted-pair tree: neighbours paired level by level, an odd last node moves up unchanged. */
export function merkleRoot(leaves: Hex[]): Hex {
  if (leaves.length === 0) throw new Error("No leaves.");
  let level = leaves;
  while (level.length > 1) level = up(level);
  return level[0];
}

export function merkleProof(leaves: Hex[], index: number): Hex[] {
  const out: Hex[] = [];
  let level = leaves;
  let i = index;
  while (level.length > 1) {
    const sib = i ^ 1;
    if (sib < level.length) out.push(level[sib]);
    level = up(level);
    i >>= 1;
  }
  return out;
}

export function rootFromProof(leaf: Hex, proof: Hex[]): Hex {
  return proof.reduce<Hex>((node, p) => hashPair(node, p), leaf);
}

/** JSON-safe form of a scenario (BigInt as decimal strings), for downloads and the API. */
export function leafToJson(s: LeafScenario): Record<string, string | number> {
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, typeof v === "bigint" ? v.toString() : v]));
}

export function leafFromJson(o: Record<string, unknown>): LeafScenario {
  const b = (k: string) => BigInt(String(o[k] ?? "0"));
  const n = (k: string) => Number(o[k] ?? 0);
  return {
    index: n("index"),
    strategy: n("strategy"),
    flags: n("flags"),
    coverBps: n("coverBps"),
    units: b("units"),
    s0: b("s0"),
    sT: b("sT"),
    putStrike: b("putStrike"),
    putPremium: b("putPremium"),
    putExitValue: b("putExitValue"),
    callStrike: b("callStrike"),
    callPremium: b("callPremium"),
    feed: String(o.feed ?? "0x0000000000000000000000000000000000000000") as `0x${string}`,
    anchorRound: b("anchorRound"),
    fromRound: b("fromRound"),
    toRound: b("toRound"),
    holdPnl: b("holdPnl"),
    strategyPnl: b("strategyPnl"),
  };
}
