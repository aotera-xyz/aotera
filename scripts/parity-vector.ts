// Prints the inputs hash and Merkle root of the five-scenario test set shared with the forge tests.
import { inputsHashOf, leafHash, merkleRoot, holdPnl, strategyPnl } from "../src/lib/model/leaf";
import type { LeafScenario } from "../src/lib/model/types";
const put = (index: number, sT: bigint): LeafScenario => {
  const s: LeafScenario = { index, strategy: 1, flags: 1, coverBps: 10000, units: 5n * 10n ** 18n, s0: 2000n * 10n ** 8n, sT, putStrike: 1900n * 10n ** 8n, putPremium: 6123450000n, putExitValue: 0n, callStrike: 0n, callPremium: 0n, feed: "0x2e234DAe75C793f67A35089C9d99245E1C58470b", anchorRound: 100n, fromRound: 0n, toRound: 0n, holdPnl: 0n, strategyPnl: 0n };
  s.holdPnl = holdPnl(s);
  s.strategyPnl = strategyPnl(s);
  return s;
};
const ih = inputsHashOf('{"v":1,"underlying":"ETH / USD","days":30}');
console.log(ih, merkleRoot([1400n, 1850n, 2000n, 2200n, 2600n].map((p, i) => leafHash(ih, put(i, p * 10n ** 8n)))));
