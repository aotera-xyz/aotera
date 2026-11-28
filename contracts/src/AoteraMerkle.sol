// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title AoteraMerkle
/// @notice Merkle proof checks for Aotera scenario sets. Pairs are hashed in sorted order, so a proof is a plain list of
///         sibling hashes with no left/right flags. Leaves are hashed twice by the ledger (keccak of keccak of the encoded
///         scenario), so a 64-byte inner node can never be presented as a leaf.
library AoteraMerkle {
    /// @notice Root rebuilt from a leaf and its proof.
    function rootFrom(bytes32 leaf, bytes32[] calldata proof) internal pure returns (bytes32 node) {
        node = leaf;
        uint256 n = proof.length;
        for (uint256 i; i < n; ++i) {
            node = hashPair(node, proof[i]);
        }
    }

    /// @notice True when `leaf` with `proof` rebuilds `root`.
    function verify(bytes32 root, bytes32 leaf, bytes32[] calldata proof) internal pure returns (bool) {
        return rootFrom(leaf, proof) == root;
    }

    /// @notice keccak256 of the two hashes, smaller one first.
    function hashPair(bytes32 a, bytes32 b) internal pure returns (bytes32 h) {
        (bytes32 x, bytes32 y) = a < b ? (a, b) : (b, a);
        assembly ("memory-safe") {
            mstore(0x00, x)
            mstore(0x20, y)
            h := keccak256(0x00, 0x40)
        }
    }
}
