// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "./INeuroOracle.sol";

/// @notice Drop-in check for a DEX, launchpad, vault or router on BNB Chain / Base: refuse tokens that ZETAPHY's Neuro
///         network has flagged. Example:
///
///             contract MyLaunchpad is NeuroGuarded {
///                 constructor(INeuroOracle o) NeuroGuarded(o, false) {}
///                 function list(address token) external neuroSafe(token) { ... }
///             }
///
///         `failClosed`: what to do while the mirror is paused (false: allow, the usual choice for a DEX; true: refuse,
///         for a vault that would rather stop). Only `enforced` flags refuse; a fresh flag inside its hold window is
///         reported by `neuroStatus` for your UI but does not block, so one mistaken flag cannot freeze a pool at once.
abstract contract NeuroGuarded {
    INeuroOracle public immutable neuroOracle;
    bool public immutable neuroFailClosed;

    error NeuroFlagged(address token, uint8 reason);
    error NeuroOraclePaused();

    constructor(INeuroOracle oracle, bool failClosed) {
        require(address(oracle) != address(0), "oracle");
        neuroOracle = oracle;
        neuroFailClosed = failClosed;
    }

    /// @notice (flagged, enforced, reason) for a token, as the oracle reports it.
    function neuroStatus(address token) public view returns (bool flagged, bool enforced, uint8 reason) {
        return neuroOracle.check(token);
    }

    function _neuroRequireSafe(address token) internal view {
        if (neuroFailClosed && neuroOracle.paused()) revert NeuroOraclePaused();
        (, bool enforced, uint8 reason) = neuroOracle.check(token);
        if (enforced) revert NeuroFlagged(token, reason);
    }

    modifier neuroSafe(address token) {
        _neuroRequireSafe(token);
        _;
    }
}
