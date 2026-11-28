// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AoteraMerkle} from "../src/AoteraMerkle.sol";

/// Chainlink-shaped feed whose rounds the test sets by hand.
contract AoteraMockFeed {
    struct R {
        int256 answer;
        uint256 updatedAt;
    }

    mapping(uint80 => R) public rounds;

    function setRound(uint80 id, int256 answer, uint256 updatedAt) external {
        rounds[id] = R(answer, updatedAt);
    }

    function getRoundData(uint80 id) external view returns (uint80, int256, uint256, uint256, uint80) {
        R memory r = rounds[id];
        require(r.updatedAt != 0, "No data present");
        return (id, r.answer, r.updatedAt, r.updatedAt, id);
    }
}

/// Hostile "feeds" a publisher could cite.
contract AoteraRevertFeed {
    function getRoundData(uint80) external pure returns (uint80, int256, uint256, uint256, uint80) {
        revert("nope");
    }
}

contract AoteraShortFeed {
    fallback() external {
        assembly {
            mstore(0, 1)
            return(0, 32)
        }
    }
}

contract AoteraBurnFeed {
    fallback() external {
        while (true) {}
    }
}

/// Malformed words (uint80 fields far out of range): must read as data, not revert.
contract AoteraMalformedFeed {
    fallback() external {
        assembly {
            mstore(0x00, not(0))
            mstore(0x20, 5000000000)
            mstore(0x40, not(0))
            mstore(0x60, 1000)
            mstore(0x80, not(0))
            return(0, 0xa0)
        }
    }
}

/// Builds the same sorted-pair tree as the site (src/lib/model/merkle.ts): pair neighbours level by level, an odd last
/// node moves up unchanged.
library AoteraTree {
    function root(bytes32[] memory leaves) internal pure returns (bytes32) {
        bytes32[] memory level = leaves;
        while (level.length > 1) level = _up(level);
        return level[0];
    }

    function proof(bytes32[] memory leaves, uint256 index) internal pure returns (bytes32[] memory out) {
        bytes32[] memory tmp = new bytes32[](32);
        uint256 n;
        bytes32[] memory level = leaves;
        uint256 i = index;
        while (level.length > 1) {
            uint256 sib = i ^ 1;
            if (sib < level.length) tmp[n++] = level[sib];
            level = _up(level);
            i >>= 1;
        }
        out = new bytes32[](n);
        for (uint256 k; k < n; ++k) out[k] = tmp[k];
    }

    function _up(bytes32[] memory level) private pure returns (bytes32[] memory next) {
        next = new bytes32[]((level.length + 1) / 2);
        for (uint256 k; k < next.length; ++k) {
            uint256 a = 2 * k;
            next[k] = a + 1 < level.length ? AoteraMerkle.hashPair(level[a], level[a + 1]) : level[a];
        }
    }
}
