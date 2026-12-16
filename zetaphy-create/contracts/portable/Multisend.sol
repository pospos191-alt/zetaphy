// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title Multisend: send a coin to many addresses in one transaction (the "push" way to airdrop). docs/AIRDROP-SERVICE.md.
/// @notice Free: no fee, no owner, holds nothing between calls. Everything in a call succeeds or nothing does.
///   - sendNative: the native coin sent with the call is split exactly as listed (the sum must equal the value).
///   - sendToken: each amount is moved straight from the caller to the recipient (the caller approves this contract
///     for the total first). The contract never holds the tokens.
///   Same address on every chain (deterministic CREATE2 deployment, no constructor arguments).
contract Multisend {
    uint256 public constant MAX_RECIPIENTS = 500;

    event Sent(address indexed sender, address indexed token, uint256 recipients, uint256 total);

    error BadInput();
    error BadValue();
    error PayFailed(uint256 i);
    error NotAToken();

    function sendNative(address[] calldata to, uint256[] calldata amounts) external payable {
        uint256 n = _check(to, amounts);
        uint256 total;
        for (uint256 i; i < n; ++i) total += amounts[i];
        if (total != msg.value) revert BadValue();
        for (uint256 i; i < n; ++i) {
            (bool ok, ) = to[i].call{value: amounts[i]}("");
            if (!ok) revert PayFailed(i);
        }
        emit Sent(msg.sender, address(0), n, total);
    }

    function sendToken(address token, address[] calldata to, uint256[] calldata amounts) external {
        if (token.code.length == 0) revert NotAToken();
        uint256 n = _check(to, amounts);
        uint256 total;
        for (uint256 i; i < n; ++i) {
            (bool ok, bytes memory ret) = token.call(abi.encodeWithSelector(0x23b872dd, msg.sender, to[i], amounts[i]));
            if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert PayFailed(i);
            total += amounts[i];
        }
        emit Sent(msg.sender, token, n, total);
    }

    function _check(address[] calldata to, uint256[] calldata amounts) private pure returns (uint256 n) {
        n = to.length;
        if (n == 0 || n > MAX_RECIPIENTS || amounts.length != n) revert BadInput();
        for (uint256 i; i < n; ++i) if (to[i] == address(0) || amounts[i] == 0) revert BadInput();
    }
}
