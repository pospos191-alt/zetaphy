// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// @notice ZETAPHY's Neuro threat flags, read from any contract on ZETAPHY mainnet (chain 3659).
/// @dev Mainnet address: 0xaACfc7Cf7148b7AE530c2Ab891D4220E648A2139 (zetaphy-launch/state/3659.contracts.json).
///      A flag is set only when Neuro's runners agree on a reproducible code fact (the Reason); read it, do not trust a
///      name. Import path: zetaphy-sdk package, contracts/IThreatRegistry.sol.
interface IThreatRegistry {
    enum Reason {
        None,
        CannotSellInSimulation,   // a simulated buy worked, the sell failed or returned almost nothing
        UnlimitedMint,            // an address can mint new tokens without a cap
        OwnerCanBlockTransfers,   // an owner/admin can stop holders from transferring or selling
        OwnerCanMoveHolderFunds,  // an owner/admin can move or burn tokens or funds held by others
        SameNameAsKnownToken,     // same name/symbol as a known token, at a different address
        SweepsApprovedTokens,     // in a test, moved tokens approved to it to an address the holder did not choose
        Other                     // another code fact: see the evidence
    }

    /// @notice Is this contract on ZETAPHY flagged (by its address or its code)?
    function isContractFlagged(address who) external view returns (bool flagged, Reason reason);

    /// @notice Is this address on another chain (e.g. 56 BNB Chain, 8453 Base) flagged?
    function isAddressFlagged(uint256 chainId, address who) external view returns (bool flagged, Reason reason);

    /// @notice Is this code (keccak256 of the runtime bytecode) flagged, wherever it is deployed?
    function isCodeFlagged(bytes32 codeHash) external view returns (bool flagged, Reason reason);
}
