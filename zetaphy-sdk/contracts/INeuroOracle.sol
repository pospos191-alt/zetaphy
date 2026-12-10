// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// @notice ZETAPHY's Neuro threat flags on THIS chain (BNB Chain, Base): the NeuroOracle mirror, written only by
///         ZETAPHY's NeuroOracleSender through Hyperlane and verified by ZETAPHY's validators. Read it from any contract.
/// @dev Addresses: zetaphy-chain/hyperlane/mainnet/saphan-mainnet-state.json, steps `neuro-oracle-bsc` / `neuro-oracle-base`
///      (empty until deployed and connected by a ZETAPHY governance vote). While the mirror is paused every view answers
///      "not flagged": decide yourself whether to fail open or closed (`paused()`).
///      Reasons are IThreatRegistry.Reason: 1 cannot sell in simulation, 2 unlimited mint, 3 owner can block transfers,
///      4 owner can move holder funds, 5 same name as a known token, 6 sweeps approved tokens, 7 other.
interface INeuroOracle {
    /// @notice A token on this chain, by its address or its code. `flagged`: the runner quorum flagged it (warn);
    ///         `enforced`: the registry's enforcement time has passed (refuse).
    function check(address token) external view returns (bool flagged, bool enforced, uint8 reason);

    /// @notice An address on any chain (chain id), as flagged on ZETAPHY.
    function isAddressFlagged(uint256 chainId, address who) external view returns (bool flagged, uint8 reason);

    /// @notice A runtime code hash (EXTCODEHASH), wherever it is deployed.
    function isCodeFlagged(bytes32 codeHash) external view returns (bool flagged, uint8 reason);

    /// @notice A ZETAPHY audit certificate: unexpired, not revoked and, for a contract on this chain, its code unchanged.
    function isCertified(uint64 chainId, address target) external view returns (bool);

    /// @notice True while a guardian has paused the mirror (every view then answers "not flagged").
    function paused() external view returns (bool);
}
