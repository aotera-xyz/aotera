// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {AoteraScenarioLedger} from "../src/AoteraScenarioLedger.sol";
import {AoteraPayoff} from "../src/AoteraPayoff.sol";
import {AoteraMerkle} from "../src/AoteraMerkle.sol";
import {AoteraMockFeed, AoteraRevertFeed, AoteraShortFeed, AoteraBurnFeed, AoteraMalformedFeed, AoteraTree} from "./AoteraMocks.sol";

/// Shared helpers: scenario builders and an independent reference of the payoff arithmetic.
abstract contract AoteraBase is Test {
    AoteraScenarioLedger ledger;
    AoteraMockFeed feed;
    string constant INPUTS = '{"v":1,"underlying":"ETH / USD","days":30}';
    bytes32 inputsHash = keccak256(bytes(INPUTS));

    address alice = address(0xA11CE);
    address bob = address(0xB0B);

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        ledger = new AoteraScenarioLedger();
        feed = new AoteraMockFeed();
        feed.setRound(100, 2_000e8, 1_799_000_000);
        feed.setRound(10, 1_800e8, 1_790_000_000);
        feed.setRound(50, 1_500e8, 1_795_000_000);
    }

    /// Independent reference: same rules as AoteraPayoff, written leg by leg with explicit branches.
    function refHold(AoteraPayoff.Scenario memory s) internal pure returns (int256) {
        if (s.sT >= s.s0) return int256(((s.sT - s.s0) * s.units) / 1e18);
        return -int256(((s.s0 - s.sT) * s.units) / 1e18);
    }

    function refLeg(int256 perUnit, uint256 hedged) internal pure returns (int256) {
        if (perUnit >= 0) return int256((uint256(perUnit) * hedged) / 1e18);
        return -int256((uint256(-perUnit) * hedged) / 1e18);
    }

    function refStrategy(AoteraPayoff.Scenario memory s) internal pure returns (int256 r) {
        r = refHold(s);
        if (s.flags & 1 == 0) return r;
        uint256 hedged = (s.units * s.coverBps) / 10_000;
        if (s.strategy == 1 || s.strategy == 3) {
            uint256 pay = s.flags & 2 != 0 ? s.putExitValue : (s.putStrike > s.sT ? s.putStrike - s.sT : 0);
            r += refLeg(int256(pay) - int256(s.putPremium), hedged);
        }
        if (s.strategy == 2 || s.strategy == 3) {
            uint256 owed = s.sT > s.callStrike ? s.sT - s.callStrike : 0;
            r += refLeg(int256(s.callPremium) - int256(owed), hedged);
        }
    }

    function put(uint32 index, uint256 sT) internal view returns (AoteraPayoff.Scenario memory s) {
        s.index = index;
        s.strategy = 1;
        s.flags = 1;
        s.coverBps = 10_000;
        s.units = 5e18;
        s.s0 = 2_000e8;
        s.sT = sT;
        s.putStrike = 1_900e8;
        s.putPremium = 61.2345e8;
        s.feed = address(feed);
        s.anchorRound = 100;
        s.holdPnl = refHold(s);
        s.strategyPnl = refStrategy(s);
    }

    function finish(AoteraPayoff.Scenario memory s) internal pure returns (AoteraPayoff.Scenario memory) {
        s.holdPnl = refHold(s);
        s.strategyPnl = refStrategy(s);
        return s;
    }

    function leaf(bytes32 ih, AoteraPayoff.Scenario memory s) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(ih, s))));
    }

    function defaultSet() internal view returns (AoteraPayoff.Scenario[] memory ss) {
        ss = new AoteraPayoff.Scenario[](5);
        ss[0] = put(0, 1_400e8); // crash
        ss[1] = put(1, 1_850e8); // slide
        ss[2] = put(2, 2_000e8); // flat
        ss[3] = put(3, 2_200e8); // drift up
        ss[4] = put(4, 2_600e8); // rally
    }

    function publishSet(AoteraPayoff.Scenario[] memory ss, address who) internal returns (uint64 id, bytes32[] memory leaves) {
        leaves = new bytes32[](ss.length);
        for (uint256 i; i < ss.length; ++i) leaves[i] = leaf(inputsHash, ss[i]);
        vm.prank(who);
        id = ledger.publish(AoteraTree.root(leaves), uint32(ss.length), 1, 0, INPUTS);
    }
}

contract AoteraScenarioLedgerTest is AoteraBase {
    // ---------- publish ----------

    function test_publish_stores_and_emits() public {
        AoteraPayoff.Scenario[] memory ss = defaultSet();
        bytes32[] memory leaves = new bytes32[](5);
        for (uint256 i; i < 5; ++i) leaves[i] = leaf(inputsHash, ss[i]);
        bytes32 root = AoteraTree.root(leaves);
        vm.expectEmit(true, true, false, true);
        emit AoteraScenarioLedger.SetPublished(1, alice, root, inputsHash, 5, 1, 0, INPUTS);
        vm.prank(alice);
        uint64 id = ledger.publish(root, 5, 1, 0, INPUTS);
        assertEq(id, 1);
        assertEq(ledger.setCount(), 1);
        AoteraScenarioLedger.ScenarioSet memory s = ledger.getSet(1);
        assertEq(s.publisher, alice);
        assertEq(s.root, root);
        assertEq(s.inputsHash, inputsHash);
        assertEq(s.scenarioCount, 5);
        assertEq(s.status, 1);
        assertEq(s.publishedAt, block.timestamp);
    }

    function test_publish_rejects_bad_input() public {
        vm.expectRevert(AoteraScenarioLedger.EmptyRoot.selector);
        ledger.publish(bytes32(0), 1, 1, 0, INPUTS);
        vm.expectRevert(AoteraScenarioLedger.BadCount.selector);
        ledger.publish(bytes32(uint256(1)), 0, 1, 0, INPUTS);
        vm.expectRevert(AoteraScenarioLedger.BadCount.selector);
        ledger.publish(bytes32(uint256(1)), 65, 1, 0, INPUTS);
        vm.expectRevert(AoteraScenarioLedger.BadModelVersion.selector);
        ledger.publish(bytes32(uint256(1)), 1, 0, 0, INPUTS);
        vm.expectRevert(AoteraScenarioLedger.BadInputs.selector);
        ledger.publish(bytes32(uint256(1)), 1, 1, 0, "");
        vm.expectRevert(AoteraScenarioLedger.BadInputs.selector);
        ledger.publish(bytes32(uint256(1)), 1, 1, 0, string(new bytes(6145)));
        ledger.publish(bytes32(uint256(1)), 1, 1, 0, string(new bytes(6144)));
    }

    function test_supersede_rules() public {
        (uint64 a,) = publishSet(defaultSet(), alice);
        vm.prank(bob);
        vm.expectRevert(AoteraScenarioLedger.NotYourSet.selector);
        ledger.publish(bytes32(uint256(7)), 1, 1, a, INPUTS);
        vm.expectRevert(AoteraScenarioLedger.UnknownSet.selector);
        vm.prank(alice);
        ledger.publish(bytes32(uint256(7)), 1, 1, 99, INPUTS);
        vm.expectEmit(true, true, false, false);
        emit AoteraScenarioLedger.SetSuperseded(a, 2);
        vm.prank(alice);
        uint64 b = ledger.publish(bytes32(uint256(7)), 1, 2, a, INPUTS);
        assertEq(ledger.getSet(a).supersededBy, b);
        assertEq(ledger.getSet(b).supersedes, a);
        vm.prank(alice);
        vm.expectRevert(AoteraScenarioLedger.AlreadySuperseded.selector);
        ledger.publish(bytes32(uint256(8)), 1, 2, a, INPUTS);
    }

    // ---------- verify / recordCheck ----------

    function test_every_scenario_verifies() public {
        AoteraPayoff.Scenario[] memory ss = defaultSet();
        (uint64 id, bytes32[] memory leaves) = publishSet(ss, alice);
        for (uint256 i; i < ss.length; ++i) {
            (bool inc, uint256 bits, int256 h, int256 st) = ledger.verify(id, ss[i], AoteraTree.proof(leaves, i));
            assertTrue(inc);
            assertEq(bits, 0);
            assertEq(h, ss[i].holdPnl);
            assertEq(st, ss[i].strategyPnl);
        }
    }

    function test_known_numbers_protective_put() public view {
        // 5 units, entry 2000, strike 1900, premium 61.2345; crash to 1400: hold -3000, put pays 500 x 5 - 306.1725
        AoteraPayoff.Scenario memory s = put(0, 1_400e8);
        assertEq(s.holdPnl, -3_000e8);
        assertEq(s.strategyPnl, -3_000e8 + 2_500e8 - 306.1725e8);
        // rally to 2600: hold +3000, put expires worthless: -306.1725
        s = put(4, 2_600e8);
        assertEq(s.strategyPnl, 3_000e8 - 306.1725e8);
    }

    function test_recordCheck_emits() public {
        AoteraPayoff.Scenario[] memory ss = defaultSet();
        (uint64 id, bytes32[] memory leaves) = publishSet(ss, alice);
        vm.expectEmit(true, true, true, true);
        emit AoteraScenarioLedger.ScenarioChecked(id, 2, bob, ss[2].holdPnl, ss[2].strategyPnl);
        vm.prank(bob);
        ledger.recordCheck(id, ss[2], AoteraTree.proof(leaves, 2));
    }

    function test_not_included_cases() public {
        AoteraPayoff.Scenario[] memory ss = defaultSet();
        (uint64 id, bytes32[] memory leaves) = publishSet(ss, alice);
        bytes32[] memory p = AoteraTree.proof(leaves, 1);
        // wrong proof index
        (bool inc,,,) = ledger.verify(id, ss[2], p);
        assertFalse(inc);
        // unknown set
        (inc,,,) = ledger.verify(9, ss[1], p);
        assertFalse(inc);
        // index beyond count (even with a valid-looking proof)
        AoteraPayoff.Scenario memory x = ss[1];
        x.index = 5;
        (inc,,,) = ledger.verify(id, x, p);
        assertFalse(inc);
        vm.expectRevert(AoteraScenarioLedger.NotInSet.selector);
        ledger.recordCheck(id, ss[2], p);
        // proof too long
        bytes32[] memory longP = new bytes32[](17);
        (inc,,,) = ledger.verify(id, ss[1], longP);
        assertFalse(inc);
    }

    function test_leaf_is_bound_to_inputs_hash() public {
        AoteraPayoff.Scenario[] memory ss = defaultSet();
        bytes32[] memory leaves = new bytes32[](5);
        for (uint256 i; i < 5; ++i) leaves[i] = leaf(inputsHash, ss[i]);
        // Same root published with different inputs text: leaves no longer match.
        uint64 id = ledger.publish(AoteraTree.root(leaves), 5, 1, 0, '{"v":1,"other":true}');
        (bool inc,,,) = ledger.verify(id, ss[0], AoteraTree.proof(leaves, 0));
        assertFalse(inc);
    }

    function test_inner_node_is_not_a_leaf() public {
        AoteraPayoff.Scenario[] memory ss = defaultSet();
        (uint64 id, bytes32[] memory leaves) = publishSet(ss, alice);
        // An attacker cannot make an inner node verify: leafHash is a double hash of an encoded scenario, so the
        // only way in is a real scenario. Check that the single-hash form of a real scenario is not accepted.
        AoteraPayoff.Scenario memory s = ss[0];
        bytes32 single = keccak256(abi.encode(inputsHash, s));
        assertTrue(single != leaves[0]);
        assertEq(ledger.leafHash(inputsHash, s), leaves[0]);
        (bool inc,,,) = ledger.verify(id, s, AoteraTree.proof(leaves, 0));
        assertTrue(inc);
    }

    // ---------- challenge ----------

    function test_challenge_wrong_strategy_result() public {
        AoteraPayoff.Scenario[] memory ss = defaultSet();
        ss[3].strategyPnl += 1; // one unit (1e-8 USD) too generous
        (uint64 id, bytes32[] memory leaves) = publishSet(ss, alice);
        // honest scenarios cannot be used
        vm.expectRevert(AoteraScenarioLedger.NoFault.selector);
        ledger.challenge(id, ss[0], AoteraTree.proof(leaves, 0));
        vm.expectRevert(abi.encodeWithSelector(AoteraScenarioLedger.HasFaults.selector, 4));
        ledger.recordCheck(id, ss[3], AoteraTree.proof(leaves, 3));
        vm.expectEmit(true, true, true, true);
        emit AoteraScenarioLedger.SetDisputed(id, 3, bob, 4);
        vm.prank(bob);
        ledger.challenge(id, ss[3], AoteraTree.proof(leaves, 3));
        AoteraScenarioLedger.ScenarioSet memory s = ledger.getSet(id);
        assertEq(s.status, 2);
        assertEq(s.challenger, bob);
        assertEq(s.disputedIndex, 3);
        assertEq(s.disputedFaults, 4);
        vm.expectRevert(AoteraScenarioLedger.AlreadyDisputed.selector);
        ledger.challenge(id, ss[3], AoteraTree.proof(leaves, 3));
    }

    function test_challenge_wrong_hold() public {
        AoteraPayoff.Scenario[] memory ss = defaultSet();
        ss[1].holdPnl = 0;
        (uint64 id, bytes32[] memory leaves) = publishSet(ss, alice);
        ledger.challenge(id, ss[1], AoteraTree.proof(leaves, 1));
        assertEq(ledger.getSet(id).disputedFaults, 2);
    }

    function test_challenge_anchor_price() public {
        AoteraPayoff.Scenario[] memory ss = defaultSet();
        ss[2].s0 = 2_100e8; // claims a better entry than the cited round
        ss[2] = finish(ss[2]);
        (uint64 id, bytes32[] memory leaves) = publishSet(ss, alice);
        (bool inc, uint256 bits,,) = ledger.verify(id, ss[2], AoteraTree.proof(leaves, 2));
        assertTrue(inc);
        assertEq(bits, 8);
        ledger.challenge(id, ss[2], AoteraTree.proof(leaves, 2));
        assertEq(ledger.getSet(id).status, 2);
    }

    function test_history_ratio_check() public view {
        // Real move round 10 -> 50: 1800 -> 1500 (x 0.8333...). Replayed from s0 = 2000: sT = 1666.66666667
        AoteraPayoff.Scenario memory s = put(0, 166_666_666_667);
        s.fromRound = 10;
        s.toRound = 50;
        s = finish(s);
        assertEq(ledger.feedFaults(s), 0);
        s.sT -= 1; // the exact value is ...666.67: one unit below is no longer the rounded move
        assertEq(ledger.feedFaults(s), 8);
        s.sT += 2;
        assertEq(ledger.feedFaults(s), 8);
        // reversed order of rounds
        s.sT = 240_000_000_000;
        s.fromRound = 50;
        s.toRound = 10;
        assertEq(ledger.feedFaults(s), 8);
        // only one end cited
        s.fromRound = 0;
        assertEq(ledger.feedFaults(s), 1);
        // missing round
        s.fromRound = 10;
        s.toRound = 77;
        assertEq(ledger.feedFaults(s), 16);
    }

    function test_manual_price_cites_no_rounds() public view {
        AoteraPayoff.Scenario memory s = put(0, 1_500e8);
        s.feed = address(0);
        assertEq(ledger.feedFaults(s), 1);
        s.anchorRound = 0;
        assertEq(ledger.feedFaults(s), 0);
    }

    // ---------- hostile feeds ----------

    function test_hostile_feeds_read_as_unreadable() public {
        address[3] memory bad = [address(new AoteraRevertFeed()), address(new AoteraShortFeed()), address(new AoteraBurnFeed())];
        for (uint256 i; i < 3; ++i) {
            AoteraPayoff.Scenario memory s = put(0, 1_500e8);
            s.feed = bad[i];
            uint256 g = gasleft();
            assertEq(ledger.feedFaults(s), 16);
            assertLt(g - gasleft(), 200_000); // the burn feed is capped
        }
        AoteraPayoff.Scenario memory m = put(0, 1_500e8);
        m.feed = address(new AoteraMalformedFeed());
        // answer word = 5e9 (50 USD), not s0: mismatch, no revert
        assertEq(ledger.feedFaults(m), 8);
        m.feed = address(0xdead); // no code at all
        assertEq(ledger.feedFaults(m), 16);
    }

    function test_publisher_cannot_hide_behind_a_hostile_feed() public {
        // A set citing a reverting feed is disputable (unreadable round = fault).
        AoteraPayoff.Scenario[] memory ss = defaultSet();
        ss[0].feed = address(new AoteraRevertFeed());
        (uint64 id, bytes32[] memory leaves) = publishSet(ss, alice);
        ledger.challenge(id, ss[0], AoteraTree.proof(leaves, 0));
        assertEq(ledger.getSet(id).disputedFaults, 16);
    }

    // ---------- field rules ----------

    function test_field_rules() public view {
        AoteraPayoff.Scenario memory s = put(0, 1_500e8);
        AoteraPayoff.Scenario memory t;
        t = _copy(s); t.strategy = 0; assertEq(_bits(t), 1);
        t = _copy(s); t.strategy = 4; assertEq(_bits(t), 1);
        t = _copy(s); t.flags = 4; assertEq(_bits(t), 1);
        t = _copy(s); t.coverBps = 10_001; assertEq(_bits(t), 1);
        t = _copy(s); t.units = 0; assertEq(_bits(t), 1);
        t = _copy(s); t.s0 = 0; assertEq(_bits(t), 1);
        t = _copy(s); t.putStrike = 0; assertEq(_bits(t), 1);
        t = _copy(s); t.callStrike = 2_100e8; assertEq(_bits(t), 1); // protective put has no call
        t = _copy(s); t.putPremium = 1_901e8; assertEq(_bits(t), 1); // premium above strike
        t = _copy(s); t.flags = 0; assertEq(_bits(t), 1); // gate blocked but premium recorded
        t = _copy(s); t.putExitValue = 5e8; assertEq(_bits(t), 1); // exit value without early close
        t = _copy(s); t.coverBps = 0; assertEq(_bits(t), 1); // hedged with zero cover
        // covered call without a put strike, call premium above spot
        t = _copy(s); t.strategy = 2; t.putStrike = 0; t.putPremium = 0; t.callStrike = 2_100e8; t.callPremium = 2_001e8; assertEq(_bits(t), 1);
        // collar with put above call
        t = _copy(s); t.strategy = 3; t.callStrike = 1_800e8; assertEq(_bits(t), 1);
        // early close on a covered call
        t = _copy(s); t.strategy = 2; t.putStrike = 0; t.putPremium = 0; t.callStrike = 2_100e8; t.flags = 3; t.putExitValue = 1; assertEq(_bits(t), 1);
    }

    function test_gate_blocked_scenario_equals_hold() public view {
        AoteraPayoff.Scenario memory s = put(0, 1_500e8);
        s.flags = 0;
        s.coverBps = 0;
        s.putPremium = 0;
        s = finish(s);
        assertEq(s.strategyPnl, s.holdPnl);
        assertEq(_bits(s), 0);
    }

    function test_collar_and_early_close_numbers() public view {
        AoteraPayoff.Scenario memory s = put(0, 2_400e8);
        s.strategy = 3;
        s.callStrike = 2_200e8;
        s.callPremium = 40e8;
        s = finish(s);
        // hold +2000; put -306.1725; call +200 - 1000 = -800 per... (40 - 200) x 5 = -800
        assertEq(s.strategyPnl, 2_000e8 - 306.1725e8 - 800e8);
        assertEq(_bits(s), 0);
        AoteraPayoff.Scenario memory e = put(0, 1_950e8);
        e.flags = 3;
        e.putExitValue = 250e8;
        e = finish(e);
        assertEq(e.strategyPnl, -250e8 + (250e8 - 61.2345e8) * 5);
        assertEq(_bits(e), 0);
    }

    // ---------- fuzz ----------

    function testFuzz_payoff_matches_reference(uint8 kind, uint16 cover, uint96 units, uint64 s0, uint64 sT, uint64 k1, uint64 k2, uint32 p1, uint32 p2, bool closed, uint64 exitV)
        public
        view
    {
        AoteraPayoff.Scenario memory s;
        s.strategy = uint8(bound(kind, 1, 3));
        s.flags = 1;
        s.coverBps = uint16(bound(cover, 1, 10_000));
        s.units = bound(units, 1, 1e30);
        s.s0 = bound(s0, 1, 1e14);
        s.sT = bound(sT, 1, 1e14);
        bool hasPut = s.strategy != 2;
        bool hasCall = s.strategy != 1;
        if (hasPut) {
            s.putStrike = bound(k1, 1, 1e14);
            s.putPremium = bound(p1, 0, s.putStrike);
            if (closed) {
                s.flags = 3;
                s.putExitValue = bound(exitV, 0, 1e14);
            }
        }
        if (hasCall) {
            s.callStrike = bound(k2, hasPut ? s.putStrike + 1 : 1, 2e14);
            s.callPremium = bound(p2, 0, s.s0);
        }
        s = finish(s);
        assertEq(_bits(s), 0);
        assertEq(this.recompute(s), s.strategyPnl);
    }

    function testFuzz_any_change_of_a_result_is_caught(int64 delta, uint64 sT) public view {
        vm.assume(delta != 0);
        AoteraPayoff.Scenario memory s = put(0, bound(sT, 1, 1e14));
        s.strategyPnl += delta;
        assertEq(_bits(s) & 4, 4);
    }

    function testFuzz_merkle_roundtrip(uint8 n, uint8 pick, bytes32 salt) public pure {
        uint256 count = bound(n, 1, 64);
        bytes32[] memory leaves = new bytes32[](count);
        for (uint256 i; i < count; ++i) leaves[i] = keccak256(abi.encode(salt, i));
        uint256 i0 = bound(pick, 0, count - 1);
        bytes32 r = AoteraTree.root(leaves);
        bytes32[] memory p = AoteraTree.proof(leaves, i0);
        assertLe(p.length, 6);
        bytes32 node = leaves[i0];
        for (uint256 k; k < p.length; ++k) node = AoteraMerkle.hashPair(node, p[k]);
        assertEq(node, r);
    }

    /// Cross-language parity: the site's TypeScript (src/lib/model/model.test.ts, scripts/parity-vector.ts) builds the
    /// same five scenarios and gets this exact inputs hash and root.
    function test_parity_root_with_site() public view {
        assertEq(inputsHash, 0x649b3530b1d79ca5ad8335590c2e31770726ec2488859327adedeef2c15bb73c);
        AoteraPayoff.Scenario[] memory ss = defaultSet();
        bytes32[] memory leaves = new bytes32[](5);
        for (uint256 i; i < 5; ++i) {
            ss[i].feed = 0x2e234DAe75C793f67A35089C9d99245E1C58470b;
            leaves[i] = leaf(inputsHash, ss[i]);
            assertEq(ledger.leafHash(inputsHash, ss[i]), leaves[i]);
        }
        assertEq(AoteraTree.root(leaves), 0x5f158caa7e33fe309765cd6965bcfbba273d97d72972ce18388ad2c7618c0468);
    }

    // ---------- helpers ----------

    function recompute(AoteraPayoff.Scenario calldata s) external pure returns (int256) {
        return AoteraPayoff.strategyPnl(s);
    }

    function bitsOf(AoteraPayoff.Scenario calldata s) external pure returns (uint256) {
        return AoteraPayoff.faults(s);
    }

    function _bits(AoteraPayoff.Scenario memory s) internal view returns (uint256) {
        return this.bitsOf(s);
    }

    function _copy(AoteraPayoff.Scenario memory s) internal pure returns (AoteraPayoff.Scenario memory t) {
        t = abi.decode(abi.encode(s), (AoteraPayoff.Scenario));
    }
}
