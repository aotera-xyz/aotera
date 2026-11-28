// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {AoteraScenarioLedger} from "../src/AoteraScenarioLedger.sol";
import {AoteraPayoff} from "../src/AoteraPayoff.sol";
import {AoteraBase} from "./AoteraScenarioLedger.t.sol";
import {AoteraTree, AoteraMockFeed} from "./AoteraMocks.sol";

/// Random publishers publish honest and dishonest sets, random challengers try every scenario.
contract AoteraLedgerActor is AoteraBase {
    uint64[] public honest;
    uint64[] public all;
    mapping(uint64 => AoteraPayoff.Scenario[]) internal _ss;
    mapping(uint64 => bytes32[]) internal _leaves;
    mapping(uint64 => bool) public hasFault;
    uint256 public disputesSeen;

    constructor(AoteraScenarioLedger l, address f) {
        ledger = l;
        feed = AoteraMockFeed(f);
    }

    function publish(uint8 n, uint64 seed, bool cheat) external {
        uint256 count = bound(n, 1, 8);
        AoteraPayoff.Scenario[] memory ss = new AoteraPayoff.Scenario[](count);
        for (uint256 i; i < count; ++i) ss[i] = put(uint32(i), 1_000e8 + (uint256(keccak256(abi.encode(seed, i))) % 2_000e8));
        if (cheat) ss[seed % count].strategyPnl += 1;
        bytes32[] memory leaves = new bytes32[](count);
        for (uint256 i; i < count; ++i) leaves[i] = leaf(inputsHash, ss[i]);
        uint64 id = ledger.publish(AoteraTree.root(leaves), uint32(count), 1, 0, INPUTS);
        for (uint256 i; i < count; ++i) _ss[id].push(ss[i]);
        _leaves[id] = leaves;
        all.push(id);
        if (cheat) hasFault[id] = true;
        else honest.push(id);
    }

    function challenge(uint256 pickSet, uint256 pickIdx) external {
        if (all.length == 0) return;
        uint64 id = all[pickSet % all.length];
        uint256 i = pickIdx % _ss[id].length;
        try ledger.challenge(id, _ss[id][i], AoteraTree.proof(_leaves[id], i)) {
            disputesSeen++;
        } catch {}
    }

    function honestCount() external view returns (uint256) {
        return honest.length;
    }

    function allCount() external view returns (uint256) {
        return all.length;
    }
}


contract AoteraScenarioLedgerInvariantTest is Test {
    AoteraScenarioLedger ledger;
    AoteraLedgerActor actor;

    function setUp() public {
        vm.warp(1_800_000_000);
        ledger = new AoteraScenarioLedger();
        AoteraMockFeed f = new AoteraMockFeed();
        f.setRound(100, 2_000e8, 1_799_000_000);
        actor = new AoteraLedgerActor(ledger, address(f));
        targetContract(address(actor));
        bytes4[] memory sel = new bytes4[](2);
        sel[0] = AoteraLedgerActor.publish.selector;
        sel[1] = AoteraLedgerActor.challenge.selector;
        targetSelector(FuzzSelector({addr: address(actor), selectors: sel}));
    }

    /// An honest set can never become Disputed.
    function invariant_honest_sets_stay_open() public view {
        uint256 n = actor.honestCount();
        for (uint256 i; i < n; ++i) assertEq(ledger.getSet(actor.honest(i)).status, 1);
    }

    /// Every set is Open or Disputed, and a Disputed one had a fault planted.
    function invariant_status_domain() public view {
        uint256 n = actor.allCount();
        for (uint256 i; i < n; ++i) {
            uint64 id = actor.all(i);
            uint8 st = ledger.getSet(id).status;
            assertTrue(st == 1 || st == 2);
            if (st == 2) assertTrue(actor.hasFault(id));
        }
    }

    /// Set ids are dense: setCount equals the number of publishes.
    function invariant_count() public view {
        assertEq(ledger.setCount(), actor.allCount());
    }
}
