// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title SaphanPanic: one quantum-safe panic message stops a user's accounts on every Saphan chain at once
/// @notice TESTNET ONLY, not audited (docs/SAPHAN-GUARD.md, item 8).
///         The user makes one SaphanPanic on ZETAPHY and lets it own their SaphanAccounts (SaphanAccounts.sol: the
///         account on every chain obeys only its owner's calls from ZETAPHY). Two keys:
///           - the operator (a normal ECDSA wallet) runs everyday calls through execute: on ZETAPHY directly, on the
///             other chains through ZetaphyGateway.withdrawAndCall to the account;
///           - an ML-DSA-44 key (FIPS 204, the precompile at 0x…0900) kept offline, e.g. on paper.
///         The user signs ONE panic message ahead of time (panicDigest: no time, no nonce, so it can be printed as a QR
///         and kept). If the operator key is stolen, ANYONE submits it: the operator is removed at once, and because
///         every account on every chain only obeys this contract, no new call reaches any of them. Funds this contract
///         holds go to the fixed safe address (rescue, anyone). After that only the ML-DSA key moves anything
///         (recover: e.g. withdrawAndCall that sweeps each remote account to the safe), and it can re-arm a new operator.
///         Limits: calls the operator sent BEFORE the panic are already on the way (they still arrive after the route's
///         delay); it cannot touch an account it does not own; a quantum computer cannot forge the panic, the recovery
///         or the re-arm, but the operator key is ECDSA (that is why it is the one that can be cut off).
contract SaphanPanic {
    struct Call { address target; uint256 value; bytes data; }

    address private constant MLDSA = address(0x0900);
    uint8 private constant VARIANT = 44;
    uint256 private constant PK_BYTES = 1312;

    bytes32 public immutable pqKey;     // keccak256(ML-DSA-44 public key)
    address public operator;            // zero after a panic
    address public safe;                // where rescue sends; only the ML-DSA key changes it
    bool public panicked;
    uint256 public pqNonce;             // recover / rearm / setSafe, in order
    uint256 private _lock = 1;

    event Executed(address indexed by, uint256 calls);
    event Panicked(address indexed submitter, address oldOperator);
    event Rescued(address indexed token, uint256 amount);
    event Recovered(uint256 nonce, uint256 calls);
    event Rearmed(uint256 nonce, address operator);
    event SafeSet(uint256 nonce, address safe);

    error NotOperator();
    error BadSignature();
    error AlreadyPanicked();
    error NotPanicked();
    error CallFailed(uint256 index, bytes reason);
    error TokenFailed();
    error Reentered();
    error Zero();

    modifier nonReentrant() { if (_lock != 1) revert Reentered(); _lock = 2; _; _lock = 1; }

    constructor(bytes32 pqKey_, address operator_, address safe_) {
        if (pqKey_ == bytes32(0) || operator_ == address(0) || safe_ == address(0)) revert Zero();
        pqKey = pqKey_;
        operator = operator_;
        safe = safe_;
    }

    receive() external payable {}

    /// Everyday: the operator's calls from this contract (to ZETAPHY contracts, or withdrawAndCall to the accounts).
    function execute(Call[] calldata calls) external payable nonReentrant {
        if (msg.sender != operator || panicked) revert NotOperator();
        _run(calls);
        emit Executed(msg.sender, calls.length);
    }

    /// The fixed message the user signs ahead of time. It names this contract and chain only.
    function panicDigest() public view returns (bytes32) {
        return keccak256(abi.encode("ZETAPHY SaphanPanic v1: panic", block.chainid, address(this)));
    }

    /// Anyone, with the pre-signed panic message: the operator is gone, every account on every chain stops.
    function panic(bytes calldata publicKey, bytes calldata sig) external {
        if (panicked) revert AlreadyPanicked();
        _pq(panicDigest(), publicKey, sig);
        address old = operator;
        panicked = true;
        operator = address(0);
        emit Panicked(msg.sender, old);
    }

    /// Anyone, after a panic: what this contract holds (native when token is zero) goes to the safe address.
    function rescue(address[] calldata tokens) external nonReentrant {
        if (!panicked) revert NotPanicked();
        address to = safe;
        for (uint256 i = 0; i < tokens.length; i++) {
            address t = tokens[i];
            uint256 amount;
            if (t == address(0)) {
                amount = address(this).balance;
                (bool ok, ) = payable(to).call{value: amount}("");
                if (!ok) revert TokenFailed();
            } else {
                (bool okb, bytes memory rb) = t.staticcall(abi.encodeWithSignature("balanceOf(address)", address(this)));
                if (!okb || rb.length != 32) revert TokenFailed();
                amount = abi.decode(rb, (uint256));
                (bool ok, bytes memory ret) = t.call(abi.encodeWithSignature("transfer(address,uint256)", to, amount));
                if (!ok || t.code.length == 0 || (ret.length != 0 && (ret.length != 32 || !abi.decode(ret, (bool))))) revert TokenFailed();
            }
            emit Rescued(t, amount);
        }
    }

    function recoverDigest(Call[] calldata calls, uint256 nonce) public view returns (bytes32) {
        return keccak256(abi.encode("ZETAPHY SaphanPanic v1: recover", block.chainid, address(this), nonce, keccak256(abi.encode(calls))));
    }
    function rearmDigest(address newOperator, uint256 nonce) public view returns (bytes32) {
        return keccak256(abi.encode("ZETAPHY SaphanPanic v1: rearm", block.chainid, address(this), nonce, newOperator));
    }
    function safeDigest(address newSafe, uint256 nonce) public view returns (bytes32) {
        return keccak256(abi.encode("ZETAPHY SaphanPanic v1: safe", block.chainid, address(this), nonce, newSafe));
    }

    /// The ML-DSA key's own calls (any time; after a panic the only way anything moves). Anyone may submit them.
    function recover(Call[] calldata calls, bytes calldata publicKey, bytes calldata sig) external payable nonReentrant {
        uint256 n = pqNonce;
        _pq(recoverDigest(calls, n), publicKey, sig);
        pqNonce = n + 1;
        _run(calls);
        emit Recovered(n, calls.length);
    }

    /// The ML-DSA key gives control back to a new operator (a new wallet) and ends the panic.
    function rearm(address newOperator, bytes calldata publicKey, bytes calldata sig) external {
        if (newOperator == address(0)) revert Zero();
        uint256 n = pqNonce;
        _pq(rearmDigest(newOperator, n), publicKey, sig);
        pqNonce = n + 1;
        operator = newOperator;
        panicked = false;
        emit Rearmed(n, newOperator);
    }

    function setSafe(address newSafe, bytes calldata publicKey, bytes calldata sig) external {
        if (newSafe == address(0)) revert Zero();
        uint256 n = pqNonce;
        _pq(safeDigest(newSafe, n), publicKey, sig);
        pqNonce = n + 1;
        safe = newSafe;
        emit SafeSet(n, newSafe);
    }

    function _run(Call[] calldata calls) private {
        for (uint256 i = 0; i < calls.length; i++) {
            (bool ok, bytes memory ret) = calls[i].target.call{value: calls[i].value}(calls[i].data);
            if (!ok) revert CallFailed(i, ret);
        }
    }

    function _pq(bytes32 d, bytes calldata pk, bytes calldata sig) private view {
        if (pk.length != PK_BYTES || keccak256(pk) != pqKey) revert BadSignature();
        (bool ok, bytes memory ret) = MLDSA.staticcall(bytes.concat(bytes1(VARIANT), d, pk, sig));
        if (!ok || ret.length != 32 || uint256(bytes32(ret)) != 1) revert BadSignature();
    }
}
