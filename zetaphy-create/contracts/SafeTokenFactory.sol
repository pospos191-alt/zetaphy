// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {SafeToken} from "./SafeToken.sol";

/// @title SafeTokenFactory: anyone creates a SafeToken on ZETAPHY in one transaction, for gas only.
/// @notice No owner, no fee, no settings: the factory itself cannot be changed or paused. Every token it makes has
///         a fixed supply given entirely to its creator and no powers over holders (see SafeToken).
///         isSafeToken(address) tells wallets, explorers and Neuro that a token came from here.
contract SafeTokenFactory {
    /// @notice Supply limits, in whole tokens (18 decimals are added): 1 to 1,000,000,000,000,000 (10^15).
    uint256 public constant MAX_SUPPLY_WHOLE = 1e15;
    uint256 public constant MAX_NAME = 32;
    uint256 public constant MAX_SYMBOL = 11;

    mapping(address => bool) public isSafeToken;
    address[] public allTokens;

    event TokenCreated(address indexed token, address indexed creator, string name, string symbol, uint256 supply);

    error BadName();
    error BadSymbol();
    error BadSupply();

    /// @param supplyWhole the supply in whole tokens (1 = 10^18 base units)
    function create(string calldata name, string calldata symbol, uint256 supplyWhole) external returns (address token) {
        if (!_text(bytes(name), MAX_NAME, false)) revert BadName();
        if (!_text(bytes(symbol), MAX_SYMBOL, true)) revert BadSymbol();
        if (supplyWhole == 0 || supplyWhole > MAX_SUPPLY_WHOLE) revert BadSupply();
        uint256 supply = supplyWhole * 1e18;
        token = address(new SafeToken(name, symbol, supply, msg.sender));
        isSafeToken[token] = true;
        allTokens.push(token);
        emit TokenCreated(token, msg.sender, name, symbol, supply);
    }

    function allTokensLength() external view returns (uint256) {
        return allTokens.length;
    }

    /// @dev Names: letters, digits, space, "-" and "_" (no control characters, markup, quotes or web addresses): they are
    ///      shown by wallets, explorers and web pages. Symbols: letters and digits only. No leading/trailing space.
    function _text(bytes calldata b, uint256 max, bool symbolOnly) private pure returns (bool) {
        if (b.length == 0 || b.length > max) return false;
        if (b[0] == 0x20 || b[b.length - 1] == 0x20) return false;
        for (uint256 i; i < b.length; i++) {
            bytes1 c = b[i];
            bool alnum = (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);
            if (symbolOnly) {
                if (!alnum) return false;
            } else if (!alnum && c != 0x20 && c != 0x2d && c != 0x5f) {
                return false; // letters, digits, space, "-" and "_" only (no "." or "/": no web addresses)
            }
        }
        return true;
    }
}
