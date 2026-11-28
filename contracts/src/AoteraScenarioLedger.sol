// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AoteraMerkle} from "./AoteraMerkle.sol";
import {AoteraPayoff} from "./AoteraPayoff.sol";

/// @title AoteraScenarioLedger
/// @notice Public record of Aotera scenario sets: one options strategy evaluated across many price paths. A publisher
///         commits a set as a Merkle root of its scenario results, together with the full inputs text (stored only in the
///         event; its keccak256 is kept). Anyone can then
///           - verify one scenario against the root, with the arithmetic and the Chainlink rounds it cites recomputed here;
///           - record a passing check (an event others can read);
///           - challenge a set by submitting one of its own scenarios whose numbers do not add up: the contract recomputes
///             it and, on any fault, marks the whole set Disputed. A correct scenario cannot be used to dispute a set.
///         Simulation only: no funds, no token, no owner, no admin, no upgrade, no fee. Premiums are model outputs; the
///         contract checks the arithmetic built on them and the feed prices, not the option model itself.
contract AoteraScenarioLedger {
    /// Set status.
    uint8 public constant OPEN = 1;
    uint8 public constant DISPUTED = 2;

    /// Limits.
    uint32 public constant MAX_SCENARIOS = 64;
    uint256 public constant MAX_INPUTS_BYTES = 6144;
    uint256 public constant MAX_PROOF_LENGTH = 16;

    /// Fault bits beyond AoteraPayoff's (1 bad fields, 2 hold mismatch, 4 strategy mismatch).
    uint256 public constant FEED_MISMATCH = 8; // a cited Chainlink round does not give the declared price or move
    uint256 public constant FEED_UNREADABLE = 16; // a cited round could not be read from the cited feed

    /// Gas handed to each feed read; a Chainlink proxy needs well under 30k.
    uint256 internal constant FEED_GAS = 100_000;

    struct ScenarioSet {
        address publisher;
        uint32 scenarioCount;
        uint16 modelVersion;
        uint8 status;
        uint40 publishedAt;
        bytes32 root;
        bytes32 inputsHash;
        uint64 supersedes;
        uint64 supersededBy;
        address challenger;
        uint32 disputedIndex;
        uint256 disputedFaults;
    }

    uint64 public setCount;
    mapping(uint64 => ScenarioSet) internal _sets;

    event SetPublished(
        uint64 indexed setId,
        address indexed publisher,
        bytes32 root,
        bytes32 inputsHash,
        uint32 scenarioCount,
        uint16 modelVersion,
        uint64 supersedes,
        string inputs
    );
    event SetSuperseded(uint64 indexed oldSetId, uint64 indexed newSetId);
    event ScenarioChecked(uint64 indexed setId, uint32 indexed index, address indexed checker, int256 holdPnl, int256 strategyPnl);
    event SetDisputed(uint64 indexed setId, uint32 indexed index, address indexed challenger, uint256 faultBits);

    error EmptyRoot();
    error BadCount();
    error BadModelVersion();
    error BadInputs();
    error UnknownSet();
    error NotYourSet();
    error AlreadySuperseded();
    error NotInSet();
    error HasFaults(uint256 faultBits);
    error NoFault();
    error AlreadyDisputed();

    /// @notice Publish a scenario set. `inputs` is the canonical inputs text (JSON) the scenarios were computed from;
    ///         its keccak256 becomes the set's inputsHash and every leaf is bound to it. `supersedes` = 0, or an earlier
    ///         set of the same publisher that this one replaces (the old one stays readable and marked superseded).
    function publish(bytes32 root, uint32 scenarioCount, uint16 modelVersion, uint64 supersedes, string calldata inputs)
        external
        returns (uint64 setId)
    {
        if (root == bytes32(0)) revert EmptyRoot();
        if (scenarioCount == 0 || scenarioCount > MAX_SCENARIOS) revert BadCount();
        if (modelVersion == 0) revert BadModelVersion();
        uint256 len = bytes(inputs).length;
        if (len == 0 || len > MAX_INPUTS_BYTES) revert BadInputs();
        if (supersedes != 0) {
            ScenarioSet storage old = _sets[supersedes];
            if (old.status == 0) revert UnknownSet();
            if (old.publisher != msg.sender) revert NotYourSet();
            if (old.supersededBy != 0) revert AlreadySuperseded();
        }
        setId = ++setCount;
        bytes32 inputsHash = keccak256(bytes(inputs));
        ScenarioSet storage s = _sets[setId];
        s.publisher = msg.sender;
        s.scenarioCount = scenarioCount;
        s.modelVersion = modelVersion;
        s.status = OPEN;
        s.publishedAt = uint40(block.timestamp);
        s.root = root;
        s.inputsHash = inputsHash;
        s.supersedes = supersedes;
        emit SetPublished(setId, msg.sender, root, inputsHash, scenarioCount, modelVersion, supersedes, inputs);
        if (supersedes != 0) {
            _sets[supersedes].supersededBy = setId;
            emit SetSuperseded(supersedes, setId);
        }
    }

    /// @notice Leaf of a scenario inside a set whose inputs hash is `inputsHash`.
    function leafHash(bytes32 inputsHash, AoteraPayoff.Scenario calldata s) public pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(inputsHash, s))));
    }

    /// @notice Is the scenario part of the set, and do its numbers hold? Reverts never; read with eth_call.
    /// @return included  the scenario (with this proof) rebuilds the set's root
    /// @return faultBits 0 when the arithmetic and every cited Chainlink round agree with the declared numbers
    /// @return holdPnl recomputed hold result (0 when the fields are out of range)
    /// @return strategyPnl recomputed strategy result (0 when the fields are out of range)
    function verify(uint64 setId, AoteraPayoff.Scenario calldata s, bytes32[] calldata proof)
        public
        view
        returns (bool included, uint256 faultBits, int256 holdPnl, int256 strategyPnl)
    {
        included = _included(setId, s, proof);
        faultBits = AoteraPayoff.faults(s);
        if (faultBits & AoteraPayoff.BAD_FIELDS == 0) {
            holdPnl = AoteraPayoff.holdPnl(s);
            strategyPnl = AoteraPayoff.strategyPnl(s);
        }
        faultBits |= feedFaults(s);
    }

    /// @notice Record on chain that a scenario of a set was checked and holds. Reverts when it is not in the set or
    ///         when it has faults (use challenge for those).
    function recordCheck(uint64 setId, AoteraPayoff.Scenario calldata s, bytes32[] calldata proof) external {
        (bool included, uint256 bits, int256 hold, int256 strat) = verify(setId, s, proof);
        if (!included) revert NotInSet();
        if (bits != 0) revert HasFaults(bits);
        emit ScenarioChecked(setId, s.index, msg.sender, hold, strat);
    }

    /// @notice Dispute a set by recomputation: submit one of its scenarios (with its proof) whose declared numbers do
    ///         not follow from its own fields or from the Chainlink rounds it cites. The set becomes Disputed for good.
    function challenge(uint64 setId, AoteraPayoff.Scenario calldata s, bytes32[] calldata proof) external {
        ScenarioSet storage set = _sets[setId];
        if (set.status == 0) revert UnknownSet();
        if (set.status == DISPUTED) revert AlreadyDisputed();
        (bool included, uint256 bits,,) = verify(setId, s, proof);
        if (!included) revert NotInSet();
        if (bits == 0) revert NoFault();
        set.status = DISPUTED;
        set.challenger = msg.sender;
        set.disputedIndex = s.index;
        set.disputedFaults = bits;
        emit SetDisputed(setId, s.index, msg.sender, bits);
    }

    /// @notice Full record of a set (status 0 = unknown id).
    function getSet(uint64 setId) external view returns (ScenarioSet memory) {
        return _sets[setId];
    }

    /// @notice Feed fault bits for the Chainlink rounds a scenario cites.
    function feedFaults(AoteraPayoff.Scenario calldata s) public view returns (uint256 bits) {
        bool history = s.fromRound != 0 || s.toRound != 0;
        if (s.feed == address(0)) {
            // A manual price cites no rounds.
            return (s.anchorRound != 0 || history) ? AoteraPayoff.BAD_FIELDS : 0;
        }
        if (s.anchorRound != 0) {
            (bool ok, int256 a,) = _round(s.feed, s.anchorRound);
            if (!ok) return FEED_UNREADABLE;
            if (a <= 0 || uint256(a) != s.s0) bits |= FEED_MISMATCH;
        }
        if (history) {
            if (s.fromRound == 0 || s.toRound == 0) return bits | AoteraPayoff.BAD_FIELDS;
            (bool okA, int256 a0, uint256 t0) = _round(s.feed, s.fromRound);
            (bool okB, int256 a1, uint256 t1) = _round(s.feed, s.toRound);
            if (!okA || !okB) return bits | FEED_UNREADABLE;
            if (a0 <= 0 || a1 <= 0 || t0 >= t1) return bits | FEED_MISMATCH;
            // The path replays the real move from `fromRound` to `toRound` from s0: sT = s0 * a1 / a0, rounded to
            // the nearest unit, so |sT * a0 - s0 * a1| may be at most a0 / 2 (+1 for the rounding of a0 / 2 itself).
            uint256 lhs = s.sT * uint256(a0);
            uint256 rhs = s.s0 * uint256(a1);
            uint256 diff = lhs > rhs ? lhs - rhs : rhs - lhs;
            if (diff > uint256(a0) / 2 + 1) bits |= FEED_MISMATCH;
        }
    }

    function _included(uint64 setId, AoteraPayoff.Scenario calldata s, bytes32[] calldata proof) internal view returns (bool) {
        ScenarioSet storage set = _sets[setId];
        if (set.status == 0) return false;
        if (s.index >= set.scenarioCount) return false;
        if (proof.length > MAX_PROOF_LENGTH) return false;
        return AoteraMerkle.verify(set.root, leafHash(set.inputsHash, s), proof);
    }

    /// Reads one Chainlink round with a gas cap. ok = false when the call fails or returns too little data.
    function _round(address feed, uint80 roundId) internal view returns (bool ok, int256 answer, uint256 updatedAt) {
        (bool success, bytes memory data) =
            feed.staticcall{gas: FEED_GAS}(abi.encodeWithSelector(0x9a6fc8f5, roundId)); // getRoundData(uint80)
        if (!success || data.length < 160) return (false, 0, 0);
        // Raw words, not abi.decode: a malformed answer from a cited contract must read as "unreadable", never revert.
        assembly ("memory-safe") {
            answer := mload(add(data, 0x40))
            updatedAt := mload(add(data, 0x80))
        }
        ok = updatedAt != 0;
    }
}
