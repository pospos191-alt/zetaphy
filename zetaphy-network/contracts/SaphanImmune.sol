// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IImmuneAirlock {
    function transferId(uint256 srcChainId, address srcContract, uint256 srcNonce, address sender, address to, uint256 amount) external pure returns (bytes32);
    function hold(bytes32 id) external;
    function unhold(bytes32 id) external;
}

/// @title SaphanImmune: a bridge that learns from other bridges' hacks
/// @notice TESTNET ONLY, not audited (docs/SAPHAN-GUARD.md, item 10).
///         ThreatRegistry / ImmuneRegistry already say WHO is bad (an address, a code hash). This says what a hack
///         LOOKS LIKE: a fingerprint is an AND of transfer features, taken from an exploit seen on another bridge
///         (src/saphanimmune.js fingerprintFromExploit): the source contract or sender, the receiver, the receiver's
///         code hash (the attacker's contract, often redeployed unchanged), and an amount floor. When k of n reporters
///         (Neuro runners, independent keys) sign a fingerprint it is ACTIVE at once, for a bounded time (MAX_TTL).
///         Anyone then screens a transfer waiting in the airlock's quarantine: if it matches an active fingerprint,
///         this contract (the airlock's challenger) holds it. Like every challenger it can only DELAY: it cannot
///         release, veto, mint or move funds. The hold ends by itself: once no active fingerprint matches (expired or
///         revoked by governance), anyone clears it; meanwhile the airlock's vetoers decide.
///         Limits: a fingerprint only catches repeats and copycats (the same contract, address or shape), not a brand
///         new attack; reporters are a k-of-n trust assumption (bounded by MAX_TTL and governance revoke); the
///         airlock has ONE challenger slot (this, or SaphanChallenges, or a router in front of both).
contract SaphanImmune {
    struct Fingerprint {
        uint256 srcChainId;    // 0: any
        address srcContract;   // 0: any
        address sender;        // 0: any
        address to;            // 0: any
        bytes32 toCodeHash;    // 0: any (EXTCODEHASH of `to` on this chain)
        uint256 minAmount;     // 0: any
    }
    struct Rule { uint64 expiresAt; bool revoked; }

    uint64 public constant MAX_TTL = 3 days;
    uint256 public constant MAX_ACTIVE = 64;

    IImmuneAirlock public immutable airlock;
    address public governance;
    uint8 public quorum;
    mapping(address => bool) public isReporter;
    mapping(bytes32 => Rule) public rules;
    mapping(bytes32 => Fingerprint) private _fp;
    bytes32[] public ruleList;                  // active or recently active (pruned when expired)
    mapping(bytes32 => bytes32) public heldBy;  // transfer id => fingerprint that held it

    event ReporterSet(address who, bool on);
    event QuorumSet(uint8 quorum);
    event Activated(bytes32 indexed ruleId, uint64 expiresAt, Fingerprint fp);
    event Revoked(bytes32 indexed ruleId);
    event Screened(bytes32 indexed transferId, bytes32 indexed ruleId);
    event Cleared(bytes32 indexed transferId);

    error NotGovernance();
    error BadReport();
    error EmptyFingerprint();
    error TooLong();
    error Full();
    error NoMatch();
    error StillMatches(bytes32 ruleId);
    error NotHeld();

    modifier onlyGov() { if (msg.sender != governance) revert NotGovernance(); _; }

    constructor(IImmuneAirlock airlock_, address governance_, uint8 quorum_) {
        require(address(airlock_) != address(0) && governance_ != address(0) && quorum_ > 0, "config");
        airlock = airlock_;
        governance = governance_;
        quorum = quorum_;
    }

    function setReporter(address who, bool on) external onlyGov { isReporter[who] = on; emit ReporterSet(who, on); }
    function setQuorum(uint8 q) external onlyGov { require(q > 0, "quorum"); quorum = q; emit QuorumSet(q); }
    function setGovernance(address g) external onlyGov { require(g != address(0), "zero"); governance = g; }

    function ruleId(Fingerprint calldata fp) public pure returns (bytes32) { return keccak256(abi.encode(fp)); }

    /// What each reporter signs (raw digest, ECDSA).
    function reportDigest(bytes32 id, uint64 expiresAt) public view returns (bytes32) {
        return keccak256(abi.encode("ZETAPHY SaphanImmune v1", block.chainid, address(this), id, expiresAt));
    }

    /// Anyone, with k reporters' signatures: the fingerprint is active until expiresAt (at most MAX_TTL from now).
    function activate(Fingerprint calldata fp, uint64 expiresAt, bytes[] calldata sigs) external returns (bytes32 id) {
        if (fp.srcChainId == 0 && fp.srcContract == address(0) && fp.sender == address(0) && fp.to == address(0) && fp.toCodeHash == bytes32(0)) revert EmptyFingerprint(); // an amount floor alone would hold everyone
        if (expiresAt <= block.timestamp || expiresAt > block.timestamp + MAX_TTL) revert TooLong();
        id = ruleId(fp);
        _quorum(reportDigest(id, expiresAt), sigs);
        Rule storage r = rules[id];
        if (r.revoked) revert BadReport(); // governance said no; a new fingerprint is a new id
        if (r.expiresAt == 0) {
            _prune();
            if (ruleList.length >= MAX_ACTIVE) revert Full();
            ruleList.push(id);
            _fp[id] = fp;
        }
        if (expiresAt > r.expiresAt) r.expiresAt = expiresAt;
        emit Activated(id, r.expiresAt, fp);
    }

    function revoke(bytes32 id) external onlyGov { rules[id].revoked = true; emit Revoked(id); }

    function fingerprint(bytes32 id) external view returns (Fingerprint memory) { return _fp[id]; }
    function activeCount() external view returns (uint256 n) {
        for (uint256 i = 0; i < ruleList.length; i++) if (_active(ruleList[i])) n++;
    }

    /// The first active fingerprint this transfer matches, or zero.
    function matchOf(uint256 srcChainId, address srcContract, address sender, address to, uint256 amount) public view returns (bytes32) {
        bytes32 code = to.codehash;
        for (uint256 i = 0; i < ruleList.length; i++) {
            bytes32 id = ruleList[i];
            if (!_active(id)) continue;
            Fingerprint storage f = _fp[id];
            if (f.srcChainId != 0 && f.srcChainId != srcChainId) continue;
            if (f.srcContract != address(0) && f.srcContract != srcContract) continue;
            if (f.sender != address(0) && f.sender != sender) continue;
            if (f.to != address(0) && f.to != to) continue;
            if (f.toCodeHash != bytes32(0) && f.toCodeHash != code) continue;
            if (amount < f.minAmount) continue;
            return id;
        }
        return bytes32(0);
    }

    /// Anyone: a transfer that matches an active fingerprint is held in the airlock.
    function screen(uint256 srcChainId, address srcContract, uint256 srcNonce, address sender, address to, uint256 amount) external returns (bytes32 tid) {
        bytes32 id = matchOf(srcChainId, srcContract, sender, to, amount);
        if (id == bytes32(0)) revert NoMatch();
        tid = _transferId(srcChainId, srcContract, srcNonce, sender, to, amount);
        heldBy[tid] = id;
        emit Screened(tid, id);
        airlock.hold(tid);
    }

    /// Anyone: a transfer this contract held is let go once no active fingerprint matches it.
    function clear(uint256 srcChainId, address srcContract, uint256 srcNonce, address sender, address to, uint256 amount) external {
        bytes32 tid = _transferId(srcChainId, srcContract, srcNonce, sender, to, amount);
        if (heldBy[tid] == bytes32(0)) revert NotHeld();
        bytes32 still = matchOf(srcChainId, srcContract, sender, to, amount);
        if (still != bytes32(0)) revert StillMatches(still);
        delete heldBy[tid];
        emit Cleared(tid);
        airlock.unhold(tid);
    }

    /// BridgeAirlock.transferId, computed here (no external call before the state change; the test checks they agree).
    function _transferId(uint256 srcChainId, address srcContract, uint256 srcNonce, address sender, address to, uint256 amount) private pure returns (bytes32) {
        return keccak256(abi.encode(srcChainId, srcContract, srcNonce, sender, to, amount));
    }

    function _active(bytes32 id) private view returns (bool) {
        Rule storage r = rules[id];
        return !r.revoked && r.expiresAt > block.timestamp;
    }

    function _prune() private {
        uint256 i = 0;
        while (i < ruleList.length) {
            if (_active(ruleList[i])) { i++; continue; }
            bytes32 gone = ruleList[i];
            ruleList[i] = ruleList[ruleList.length - 1];
            ruleList.pop();
            if (!rules[gone].revoked) delete rules[gone]; // expired: may be reported again later
            delete _fp[gone];
        }
    }

    function _quorum(bytes32 d, bytes[] calldata sigs) private view {
        address last = address(0);
        uint256 n = 0;
        for (uint256 i = 0; i < sigs.length; i++) {
            address s = _recover(d, sigs[i]);
            if (s <= last || !isReporter[s]) revert BadReport();
            last = s;
            n++;
        }
        if (n < quorum) revert BadReport();
    }

    function _recover(bytes32 d, bytes calldata sig) private pure returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 r = bytes32(sig[0:32]);
        bytes32 s = bytes32(sig[32:64]);
        uint8 v = uint8(sig[64]);
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) return address(0);
        return ecrecover(d, v, r, s);
    }
}
