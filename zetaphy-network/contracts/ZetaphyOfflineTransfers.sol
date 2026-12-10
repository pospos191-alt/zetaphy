// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IOTERC20 {
    function transferFrom(address, address, uint256) external returns (bool);
    function transfer(address, uint256) external returns (bool);
    function balanceOf(address) external view returns (uint256);
}
/// The part of ZETAPHY's ThreatRegistry this contract reads (zetaphy-sdk/contracts/IThreatRegistry.sol).
interface IOTThreats {
    function isContractFlagged(address who) external view returns (bool flagged, uint8 reason);
}

/// @title ZetaphyOfflineTransfers: send ZTPHY or any ERC-20 with no internet, in 3 steps, quantum-safe; fee in ZTPHY
/// @notice Design and limits: docs/OFFLINE-TRANSFERS.md (testnet first, not audited).
///
///         1. FILL (online, once): fill(publicKey, token, amount) puts ZTPHY (sent as value; this is also the fee
///            money) and, optionally, a token into a vault named by an ML-DSA-44 public key (FIPS 204). Anyone may
///            fill any vault; only that key can move what is in it.
///         2. SIGN (offline): the key signs transferDigest(key, token, to, amount, fee, nonce, deadline) with no
///            network (src/qsafe/offline.js, the hub). The text / file goes to the receiver.
///         3. SEND (whoever is online): send(t, publicKey, sig). The contract checks the ML-DSA-44 signature through
///            ZETAPHY's precompile at 0x…0900, spends the nonce, pays `amount` of `token` to `to` and `fee` ZTPHY to
///            the caller. The caller pays only gas and cannot change anything signed. Native ZTPHY goes straight to
///            `to` when `to` sends it itself; otherwise it waits for `to` in owed[to] and claim() pays it out (so a
///            receiver that refuses ZTPHY cannot block anyone, and ZTPHY is only ever sent to the caller).
///
///         Quantum-safe: there is no ecrecover anywhere. A quantum computer that derives secp256k1 keys cannot
///         move a vault. Taking money out is the same 3rd step: sign a transfer to your own address. Cancelling a
///         signed transfer: sign another one with the same nonce (e.g. to yourself) and send it first.
///
///         Honest limit: until a transfer is sent, the receiver holds a signed promise. The vault balance it saw is
///         real, but the sender could sign the same money to someone else, and the first transfer sent wins. Send as
///         soon as anyone is online; for value that must be final offline, use ZetaphyOfflineCash (bonded notes).
///
///         ZETAPHY's Neuro ThreatRegistry (optional, fixed at deploy): a token flagged there is refused at fill and
///         at send, so nobody is paid offline in a token Neuro found to be a trap.
///
///         No owner, no fee of its own, no upgrade. Fee-on-transfer tokens are refused at fill.
///         nonReentrant; the nonce and balances change before any call out.
contract ZetaphyOfflineTransfers {
    struct Transfer {
        bytes32 key;      // keccak256 of the sender's ML-DSA-44 public key (the vault)
        address token;    // address(0) = native ZTPHY
        address to;
        uint256 amount;
        uint256 fee;      // native ZTPHY to whoever sends it, from the vault
        uint256 nonce;
        uint256 deadline;
    }

    address public constant MLDSA = 0x0000000000000000000000000000000000000900;
    uint8 public constant VARIANT = 44;
    uint256 public constant PK_BYTES = 1312;
    uint256 public constant MAX_BATCH = 20;

    IOTThreats public immutable threats; // address(0): no Neuro check

    /// vault key => token (address(0) = ZTPHY) => amount
    mapping(bytes32 => mapping(address => uint256)) public held;
    /// vault key => word position (nonce >> 8) => bits of used nonces
    mapping(bytes32 => mapping(uint256 => uint256)) public nonceBitmap;
    /// vault key => its public key was published (VaultKey event)
    mapping(bytes32 => bool) public known;
    /// receiver => native ZTPHY sent to it by someone else, waiting for claim()
    mapping(address => uint256) public owed;
    uint256 private locked = 1;

    event VaultKey(bytes32 indexed key, bytes publicKey);
    event Filled(bytes32 indexed key, address indexed token, uint256 amount, address by);
    event Owed(address indexed to, uint256 amount);
    event Claimed(address indexed to, uint256 amount);
    event Sent(bytes32 indexed key, address indexed to, address indexed token, uint256 amount, uint256 fee, uint256 nonce, address sender, bytes32 digest);

    error Expired();
    error NonceUsed();
    error BadKey();
    error BadSignature();
    error BadTransfer();
    error NotEnough(uint256 have, uint256 want);
    error TokenFlagged(address token, uint8 reason);
    error TokenFailed();
    error FeeOnTransfer();
    error NothingOwed();
    error SendFailed();
    error Reentrancy();

    modifier nonReentrant() {
        if (locked != 1) revert Reentrancy();
        locked = 2;
        _;
        locked = 1;
    }

    constructor(IOTThreats threats_) {
        threats = threats_;
    }

    // ------------------------------------------------------------------ views

    /// What the vault key signs for a transfer (the JS side: transferDigest in src/qsafe/offline.js).
    function transferDigest(Transfer calldata t) public view returns (bytes32) {
        return keccak256(abi.encode("ZETAPHY OfflineTransfers v1", block.chainid, address(this),
            t.key, t.token, t.to, t.amount, t.fee, t.nonce, t.deadline));
    }

    function isNonceUsed(bytes32 key, uint256 nonce) public view returns (bool) {
        return nonceBitmap[key][nonce >> 8] & (1 << (nonce & 0xff)) != 0;
    }

    /// What send() would do now, without sending: 0 = ok, else a reason code
    /// (1 expired, 2 nonce used, 3 bad signature or key, 4 bad transfer, 5 not enough ZTPHY, 6 not enough token, 7 token flagged).
    function check(Transfer calldata t, bytes calldata pk, bytes calldata sig) external view returns (uint8) {
        if (block.timestamp > t.deadline) return 1;
        if (isNonceUsed(t.key, t.nonce)) return 2;
        if (!_validShape(t)) return 4;
        if (keccak256(pk) != t.key || !_pqValid(transferDigest(t), pk, sig)) return 3;
        uint256 z = held[t.key][address(0)];
        if (t.token == address(0)) {
            if (z < t.fee + t.amount) return 5;
        } else {
            if (z < t.fee) return 5;
            if (held[t.key][t.token] < t.amount) return 6;
        }
        (bool f, ) = _threat(t.token);
        if (f) return 7;
        return 0;
    }

    // ------------------------------------------------------------------ 1. fill

    /// Puts msg.value ZTPHY and `amount` of `token` (0 / address(0) for none; approve it first) into the vault of
    /// `publicKey`. The first fill publishes the key (VaultKey), so a receiver can read it from the chain.
    function fill(bytes calldata publicKey, address token, uint256 amount) external payable nonReentrant {
        if (publicKey.length != PK_BYTES) revert BadKey();
        if (msg.value == 0 && amount == 0) revert BadTransfer();
        bytes32 key = keccak256(publicKey);
        if (!known[key]) {
            known[key] = true;
            emit VaultKey(key, publicKey);
        }
        if (msg.value != 0) {
            held[key][address(0)] += msg.value;
            emit Filled(key, address(0), msg.value, msg.sender);
        }
        if (amount != 0) {
            if (token == address(0) || token == address(this)) revert BadTransfer();
            _refuseFlagged(token);
            if (token.code.length == 0) revert TokenFailed();
            held[key][token] += amount; // credited first; the checks below revert everything if less arrives
            emit Filled(key, token, amount, msg.sender);
            uint256 before = IOTERC20(token).balanceOf(address(this));
            _safe(token, abi.encodeCall(IOTERC20.transferFrom, (msg.sender, address(this), amount)));
            if (IOTERC20(token).balanceOf(address(this)) - before != amount) revert FeeOnTransfer();
        }
    }

    /// Pays out the native ZTPHY others sent to the caller (owed[msg.sender]).
    function claim() external nonReentrant {
        uint256 amount = owed[msg.sender];
        if (amount == 0) revert NothingOwed();
        owed[msg.sender] = 0;
        emit Claimed(msg.sender, amount);
        _payCaller(amount);
    }

    // ------------------------------------------------------------------ 3. send (2. is offline)

    function send(Transfer calldata t, bytes calldata pk, bytes calldata sig) external nonReentrant {
        _send(t, pk, sig);
    }

    /// Several transfers at once (e.g. everything a shop collected offline). All or nothing.
    function sendBatch(Transfer[] calldata ts, bytes[] calldata pks, bytes[] calldata sigs) external nonReentrant {
        if (ts.length == 0 || ts.length > MAX_BATCH || ts.length != pks.length || ts.length != sigs.length) revert BadTransfer();
        for (uint256 i = 0; i < ts.length; ++i) _send(ts[i], pks[i], sigs[i]);
    }

    // ------------------------------------------------------------------ internals

    function _validShape(Transfer calldata t) private view returns (bool) {
        return t.to != address(0) && t.amount != 0 && t.token != address(this);
    }

    function _threat(address token) private view returns (bool flagged, uint8 reason) {
        if (token == address(0) || address(threats) == address(0)) return (false, 0);
        return threats.isContractFlagged(token);
    }

    function _refuseFlagged(address token) private view {
        (bool f, uint8 reason) = _threat(token);
        if (f) revert TokenFlagged(token, reason);
    }

    function _send(Transfer calldata t, bytes calldata pk, bytes calldata sig) private {
        if (block.timestamp > t.deadline) revert Expired();
        if (!_validShape(t)) revert BadTransfer();
        if (keccak256(pk) != t.key) revert BadKey();
        bytes32 d = transferDigest(t);
        if (!_pqValid(d, pk, sig)) revert BadSignature();
        if (t.token != address(0)) _refuseFlagged(t.token);

        uint256 bit = 1 << (t.nonce & 0xff);
        uint256 word = nonceBitmap[t.key][t.nonce >> 8];
        if (word & bit != 0) revert NonceUsed();
        nonceBitmap[t.key][t.nonce >> 8] = word | bit;

        _debit(t);
        _payout(t, d);
    }

    function _debit(Transfer calldata t) private {
        uint256 z = held[t.key][address(0)];
        uint256 zWant = t.token == address(0) ? t.fee + t.amount : t.fee;
        if (z < zWant) revert NotEnough(z, zWant);
        held[t.key][address(0)] = z - zWant;
        if (t.token != address(0)) {
            uint256 have = held[t.key][t.token];
            if (have < t.amount) revert NotEnough(have, t.amount);
            held[t.key][t.token] = have - t.amount;
        }
    }

    function _payout(Transfer calldata t, bytes32 d) private {
        uint256 toCaller = t.fee;
        if (t.token == address(0)) {
            if (t.to == msg.sender) toCaller += t.amount;
            else {
                owed[t.to] += t.amount;
                emit Owed(t.to, t.amount);
            }
        }
        emit Sent(t.key, t.to, t.token, t.amount, t.fee, t.nonce, msg.sender, d);
        if (t.token != address(0)) _safe(t.token, abi.encodeCall(IOTERC20.transfer, (t.to, t.amount)));
        if (toCaller != 0) _payCaller(toCaller);
    }

    /// Native ZTPHY only ever goes to the caller.
    function _payCaller(uint256 amount) private {
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert SendFailed();
    }

    /// ML-DSA-44 verify through the precompile (variant ‖ digest ‖ pk ‖ sig -> uint256(1)), as ZetaphyPQCheques.
    function _pqValid(bytes32 d, bytes calldata pk, bytes calldata sig) private view returns (bool) {
        if (pk.length != PK_BYTES) return false; // fixed key length: the key / signature split cannot shift
        (bool ok, bytes memory ret) = MLDSA.staticcall(bytes.concat(bytes1(VARIANT), d, pk, sig));
        return ok && ret.length == 32 && uint256(bytes32(ret)) == 1;
    }

    /// A token call that must not revert and, if it returns data, must return true (USDT-style tokens return nothing).
    function _safe(address token, bytes memory data) private {
        if (token.code.length == 0) revert TokenFailed();
        (bool ok, bytes memory ret) = token.call(data);
        if (!ok || (ret.length != 0 && (ret.length != 32 || !abi.decode(ret, (bool))))) revert TokenFailed();
    }
}
