// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {AoteraScenarioLedger} from "../src/AoteraScenarioLedger.sol";
import {AoteraPayoff} from "../src/AoteraPayoff.sol";
import {AoteraTree} from "./AoteraMocks.sol";

interface IAoteraForkFeed {
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
    function getRoundData(uint80) external view returns (uint80, int256, uint256, uint256, uint80);
    function description() external view returns (string memory);
}

/// Runs against Robinhood Chain (4663) with the real Chainlink proxies:
///   forge test --match-contract Fork --fork-url <RH RPC> --evm-version cancun
contract AoteraForkTest is Test {
    address constant ETH_USD = 0x78F3556b67E17Df817D51Ef5a990cDaF09E8d3A9;
    address constant NVDA_USD = 0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15;
    string constant INPUTS = '{"v":1,"fork":true}';

    AoteraScenarioLedger ledger;

    function setUp() public {
        assertEq(block.chainid, 4663, "run with --fork-url pointing at Robinhood Chain");
        ledger = new AoteraScenarioLedger();
    }

    function _scenario(address feed, uint32 index) internal view returns (AoteraPayoff.Scenario memory s) {
        IAoteraForkFeed f = IAoteraForkFeed(feed);
        (uint80 rid, int256 a,,,) = f.latestRoundData();
        (, int256 a0,,,) = f.getRoundData(rid - 30);
        (, int256 a1,,,) = f.getRoundData(rid - 1);
        s.index = index;
        s.strategy = 3;
        s.flags = 1;
        s.coverBps = 10_000;
        s.units = 2e18;
        s.s0 = uint256(a);
        // replay the real move between round rid-30 and rid-1 from today's price, rounded to the nearest unit
        s.sT = (s.s0 * uint256(a1) + uint256(a0) / 2) / uint256(a0);
        s.putStrike = (s.s0 * 95) / 100;
        s.putPremium = s.s0 / 50;
        s.callStrike = (s.s0 * 110) / 100;
        s.callPremium = s.s0 / 80;
        s.feed = feed;
        s.anchorRound = rid;
        s.fromRound = rid - 30;
        s.toRound = rid - 1;
        s.holdPnl = AoteraPayoffView.hold(s);
        s.strategyPnl = AoteraPayoffView.strat(s);
    }

    function test_fork_real_rounds_verify_and_dispute() public {
        assertEq(IAoteraForkFeed(ETH_USD).description(), "ETH / USD");
        AoteraPayoff.Scenario[] memory ss = new AoteraPayoff.Scenario[](2);
        ss[0] = _scenario(ETH_USD, 0);
        ss[1] = _scenario(NVDA_USD, 1);
        bytes32 ih = keccak256(bytes(INPUTS));
        bytes32[] memory leaves = new bytes32[](2);
        for (uint256 i; i < 2; ++i) leaves[i] = ledger.leafHash(ih, ss[i]);
        uint64 id = ledger.publish(AoteraTree.root(leaves), 2, 1, 0, INPUTS);
        for (uint256 i; i < 2; ++i) {
            (bool inc, uint256 bits,,) = ledger.verify(id, ss[i], AoteraTree.proof(leaves, i));
            assertTrue(inc);
            assertEq(bits, 0);
            ledger.recordCheck(id, ss[i], AoteraTree.proof(leaves, i));
        }
        // a set that claims a better entry than the real round is disputable
        AoteraPayoff.Scenario memory bad = _scenario(ETH_USD, 0);
        bad.s0 += 1e8;
        bad.sT = (bad.s0 * uint256(_ans(ETH_USD, bad.toRound)) + uint256(_ans(ETH_USD, bad.fromRound)) / 2) / uint256(_ans(ETH_USD, bad.fromRound));
        bad.putStrike = (bad.s0 * 95) / 100;
        bad.holdPnl = AoteraPayoffView.hold(bad);
        bad.strategyPnl = AoteraPayoffView.strat(bad);
        bytes32[] memory one = new bytes32[](1);
        one[0] = ledger.leafHash(ih, bad);
        uint64 id2 = ledger.publish(one[0], 1, 1, 0, INPUTS);
        (, uint256 b2,,) = ledger.verify(id2, bad, new bytes32[](0));
        assertEq(b2, 8);
        ledger.challenge(id2, bad, new bytes32[](0));
        assertEq(ledger.getSet(id2).status, 2);
    }

    function test_fork_gas() public {
        AoteraPayoff.Scenario memory s = _scenario(ETH_USD, 0);
        bytes32 ih = keccak256(bytes(INPUTS));
        bytes32 leaf = ledger.leafHash(ih, s);
        uint256 g = gasleft();
        uint64 id = ledger.publish(leaf, 1, 1, 0, INPUTS);
        emit log_named_uint("publish gas (short inputs)", g - gasleft());
        g = gasleft();
        ledger.recordCheck(id, s, new bytes32[](0));
        emit log_named_uint("recordCheck gas (3 feed reads)", g - gasleft());
    }

    function _ans(address feed, uint80 r) internal view returns (int256 a) {
        (, a,,,) = IAoteraForkFeed(feed).getRoundData(r);
    }
}

/// External wrappers so memory structs reach the calldata-based library.
library AoteraPayoffView {
    function hold(AoteraPayoff.Scenario memory s) internal pure returns (int256) {
        int256 move = int256(s.sT) - int256(s.s0);
        return (move * int256(s.units)) / 1e18;
    }

    function strat(AoteraPayoff.Scenario memory s) internal pure returns (int256 p) {
        p = hold(s);
        int256 h = int256((s.units * s.coverBps) / 10_000);
        uint256 pay = s.putStrike > s.sT ? s.putStrike - s.sT : 0;
        p += ((int256(pay) - int256(s.putPremium)) * h) / 1e18;
        uint256 owed = s.sT > s.callStrike ? s.sT - s.callStrike : 0;
        p += ((int256(s.callPremium) - int256(owed)) * h) / 1e18;
    }
}
