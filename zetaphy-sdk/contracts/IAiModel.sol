// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// @notice ZETAPHY's AI precompile: Neuro's model (integer gradient-boosted trees) evaluated by every node, so the score
///         is part of consensus. Address 0x0000000000000000000000000000000000000902 on ZETAPHY mainnet (chain 3659).
/// @dev It answers once governance has set a model (`gov.sh ai-model`). `features` is the feature vector the model
///      expects, one big-endian int32 per feature, each value floor(x * 10000) (zetaphy-chain/tools/gbdt-export.mjs;
///      docs/future/chain-protocol.md, item 11). Import path: zetaphy-sdk package, contracts/IAiModel.sol.
interface IAiModel {
    /// @notice The risk score of a feature vector, in basis points (0 = no risk seen, 10000 = certain).
    function score(bytes calldata features) external view returns (uint16 bps);

    /// @notice The model in force: the sha256 of its bytes, how many features it reads, trees and nodes.
    function model() external view returns (bytes32 sha256Hash, uint16 features, uint16 trees, uint32 nodes);
}

/// @dev The fixed address, for `IAiModel(ZETAPHY_AI_MODEL).score(...)`.
address constant ZETAPHY_AI_MODEL = 0x0000000000000000000000000000000000000902;
/// @dev ThreatRegistry on ZETAPHY mainnet, for `IThreatRegistry(ZETAPHY_THREAT_REGISTRY).isContractFlagged(...)`.
address constant ZETAPHY_THREAT_REGISTRY = 0xaACfc7Cf7148b7AE530c2Ab891D4220E648A2139;
