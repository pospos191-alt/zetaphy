// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IVerifyingIsm {
    function verify(bytes calldata metadata, bytes calldata message) external returns (bool);
}

/// @title PQAndIsm: a Hyperlane aggregation ISM, 2 of 2: the classical (ECDSA multisig) ISM AND a post-quantum one
/// @notice For messages INTO ZETAPHY (a Saphan vault's ISM): a forged ECDSA checkpoint alone, or a forged ML-DSA
///         approval alone, releases nothing. Hyperlane's relayer builds the metadata as for its own static aggregation
///         ISM (module type AGGREGATION): for module i, bytes [8i, 8i+4) are the start and [8i+4, 8i+8) the end of its
///         metadata (start 0: none). Both modules must have metadata (it may be empty) and both must verify.
///         The two modules are fixed; to change either, governance points the vault at a new PQAndIsm.
contract PQAndIsm {
    uint8 public constant AGGREGATION = 2;

    address public immutable classical;
    address public immutable postQuantum;

    error BadSet();
    error BadMetadata(uint256 module);
    error ModuleFailed(uint256 module);

    constructor(address classical_, address postQuantum_) {
        if (classical_ == address(0) || postQuantum_ == address(0) || classical_ == postQuantum_) revert BadSet();
        classical = classical_;
        postQuantum = postQuantum_;
    }

    function moduleType() external pure returns (uint8) { return AGGREGATION; }

    function modulesAndThreshold(bytes calldata) external view returns (address[] memory modules, uint8 threshold) {
        modules = new address[](2);
        modules[0] = classical;
        modules[1] = postQuantum;
        threshold = 2;
    }

    function verify(bytes calldata metadata, bytes calldata message) external returns (bool) {
        if (!IVerifyingIsm(classical).verify(_at(metadata, 0), message)) revert ModuleFailed(0);
        if (!IVerifyingIsm(postQuantum).verify(_at(metadata, 1), message)) revert ModuleFailed(1);
        return true;
    }

    /// Module i's metadata (Hyperlane's AggregationIsmMetadata layout).
    function _at(bytes calldata m, uint256 i) private pure returns (bytes calldata) {
        if (m.length < 16) revert BadMetadata(i);
        uint256 start = uint32(bytes4(m[8 * i:8 * i + 4]));
        uint256 end = uint32(bytes4(m[8 * i + 4:8 * i + 8]));
        if (start < 16 || end < start || end > m.length) revert BadMetadata(i);
        return m[start:end];
    }
}
