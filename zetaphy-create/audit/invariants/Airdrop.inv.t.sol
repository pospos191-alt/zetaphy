// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {AirdropFactory} from "../../contracts/portable/AirdropFactory.sol";
import {AirdropCampaign} from "../../contracts/portable/AirdropCampaign.sol";
import {SafeTokenFactory} from "../../contracts/SafeTokenFactory.sol";
import {SafeToken} from "../../contracts/SafeToken.sol";

/// The airdrop service (docs/AIRDROP-SERVICE.md) under stateful fuzzing: two campaigns made through the real
/// AirdropFactory, one in the native coin and one in a SafeToken, each with a real tree of N leaves built here the
/// way airdrop-service-core.js builds it (double-hashed leaves, sorted pairs, the odd last node moved up). The
/// handler claims (right and wrong proofs, amounts, accounts, indices, from random submitters), batches, sweeps
/// (anyone), aborts (creator or not), sends extra coins and moves time. What must always hold:
///   - nothing pays a leaf twice, and a claim pays exactly the leaf's amount to the leaf's account, nobody else
///   - totalClaimed never exceeds totalAllocated; claimCount = leaves paid
///   - solvency: until a sweep, a campaign holds at least what its unpaid leaves are owed
///   - a claim never succeeds before the start, after the deadline or after an abort
///   - a sweep never succeeds before the deadline unless aborted, and pays only the creator
///   - abort succeeds only by the creator and only before the first paid claim
///   - every coin is accounted for: funded = claimed + swept + held
contract AirdropHandler is Test {
    uint256 public constant N = 11; // odd on purpose: the tree has promoted nodes
    AirdropCampaign[2] public camps; // 0: native, 1: token
    SafeToken public token;
    address public immutable creator;
    address[N] public accounts;
    uint256[N] public amounts;
    bytes32[][] internal layers;
    address[3] public submitters = [address(0x5B1), address(0x5B2), address(0x5B3)];

    uint256[2] public ghostFunded;
    uint256[2] public ghostPaid;
    uint256[2] public ghostSwept;
    mapping(uint256 => uint256)[2] internal paidCount;
    bool public doublePaid;
    bool public wrongPaid;
    bool public claimOutsideWindow;
    bool public sweptEarly;
    bool public sweptToOther;
    bool public badAbort;
    mapping(bytes32 => uint256) public hits;

    constructor(address creator_) {
        creator = creator_;
        for (uint256 i; i < N; i++) {
            accounts[i] = address(uint160(0xA0000 + i * 7919));
            amounts[i] = (i + 1) * 1 ether + i * 31337;
        }
        bytes32[] memory leaves = new bytes32[](N);
        for (uint256 i; i < N; i++) leaves[i] = keccak256(bytes.concat(keccak256(abi.encode(i, accounts[i], amounts[i]))));
        layers.push(leaves);
        while (layers[layers.length - 1].length > 1) {
            bytes32[] memory prev = layers[layers.length - 1];
            bytes32[] memory next = new bytes32[]((prev.length + 1) / 2);
            for (uint256 i; i < prev.length; i += 2) next[i / 2] = i + 1 < prev.length ? _pair(prev[i], prev[i + 1]) : prev[i];
            layers.push(next);
        }
    }

    function _pair(bytes32 a, bytes32 b) internal pure returns (bytes32) {
        return a < b ? keccak256(abi.encodePacked(a, b)) : keccak256(abi.encodePacked(b, a));
    }

    function root() external view returns (bytes32) {
        return layers[layers.length - 1][0];
    }

    function total() public view returns (uint256 t) {
        for (uint256 i; i < N; i++) t += amounts[i];
    }

    function setUp_(AirdropCampaign native, AirdropCampaign tok, SafeToken t, uint256 funded) external {
        camps[0] = native;
        camps[1] = tok;
        token = t;
        ghostFunded[0] = funded;
        ghostFunded[1] = funded;
    }

    function proofOf(uint256 index) public view returns (bytes32[] memory proof) {
        uint256 n;
        for (uint256 l = 0; l + 1 < layers.length; l++) if (((index >> l) ^ 1) < layers[l].length) n++;
        proof = new bytes32[](n);
        uint256 k;
        for (uint256 l = 0; l + 1 < layers.length; l++) {
            uint256 sib = (index >> l) ^ 1;
            if (sib < layers[l].length) proof[k++] = layers[l][sib];
        }
    }

    function balOf(uint256 c, address a) public view returns (uint256) {
        return c == 0 ? a.balance : token.balanceOf(a);
    }

    function _bals(uint256 c) internal view returns (uint256[N] memory b) {
        for (uint256 i; i < N; i++) b[i] = balOf(c, accounts[i]);
    }

    function _closed(AirdropCampaign d) internal view returns (bool) {
        return d.aborted() || block.timestamp >= d.claimDeadline() || block.timestamp < d.claimStart();
    }

    function claim(uint256 which, uint256 seed, uint256 mode, uint256 who) external {
        uint256 c = which % 2;
        AirdropCampaign d = camps[c];
        uint256 index = seed % N;
        address account = accounts[index];
        uint256 amount = amounts[index];
        bytes32[] memory proof = proofOf(index);
        uint256 m = mode % 6;
        if (m == 1) amount += 1 + (seed % 3);
        else if (m == 2) account = accounts[(index + 1) % N];
        else if (m == 3) index = (index + 1) % N;
        else if (m == 4 && proof.length > 0) proof[0] = bytes32(uint256(proof[0]) ^ 1);
        else if (m == 5) index = N + (seed % 300);
        bool closed = _closed(d);
        uint256[N] memory before = _bals(c);
        address s = submitters[who % 3];
        uint256 sb = balOf(c, s);
        vm.prank(s);
        try d.claim(index, account, amount, proof) {
            if (closed) claimOutsideWindow = true;
            if (m != 0) wrongPaid = true; // a wrong proof, amount, account or index was paid
            if (++paidCount[c][index] > 1) doublePaid = true;
            ghostPaid[c] += amount;
            for (uint256 i; i < N; i++) {
                uint256 got = balOf(c, accounts[i]) - before[i];
                if (i == index ? got != amounts[i] : got != 0) wrongPaid = true;
            }
            if (balOf(c, s) != sb) wrongPaid = true;
            hits["claim"]++;
        } catch {
            hits["claimRevert"]++;
        }
    }

    function claimMany(uint256 which, uint256 seed, uint256 count, bool bad) external {
        uint256 c = which % 2;
        AirdropCampaign d = camps[c];
        count = bound(count, 1, 5);
        AirdropCampaign.Claim[] memory cs = new AirdropCampaign.Claim[](count);
        for (uint256 j; j < count; j++) {
            uint256 i = (seed + j * 5) % N;
            cs[j] = AirdropCampaign.Claim(i, accounts[i], amounts[i] + (bad && j == count - 1 ? 1 : 0), proofOf(i));
        }
        bool[N] memory was;
        for (uint256 i; i < N; i++) was[i] = d.isClaimed(i);
        bool closed = _closed(d);
        uint256[N] memory before = _bals(c);
        vm.prank(submitters[seed % 3]);
        try d.claimMany(cs) returns (uint256 paidNow) {
            if (closed) claimOutsideWindow = true;
            uint256 newly;
            for (uint256 i; i < N; i++) {
                uint256 got = balOf(c, accounts[i]) - before[i];
                if (!was[i] && d.isClaimed(i)) {
                    newly++;
                    if (++paidCount[c][i] > 1) doublePaid = true;
                    ghostPaid[c] += got;
                    if (got != amounts[i]) wrongPaid = true;
                } else if (got != 0) wrongPaid = true;
            }
            if (newly != paidNow) wrongPaid = true;
            hits["claimMany"]++;
        } catch {}
    }

    function sweep(uint256 which, uint256 who) external {
        uint256 c = which % 2;
        AirdropCampaign d = camps[c];
        bool early = !d.aborted() && block.timestamp < d.claimDeadline();
        uint256 bal = d.balance();
        uint256 cb = balOf(c, creator);
        address s = submitters[who % 3];
        uint256 sb = balOf(c, s);
        vm.prank(s);
        try d.sweep() {
            if (early) sweptEarly = true;
            if (balOf(c, creator) - cb != bal || d.balance() != 0) sweptToOther = true;
            if (balOf(c, s) != sb) sweptToOther = true;
            ghostSwept[c] += bal;
            hits["sweep"]++;
        } catch {}
    }

    function abort(uint256 which, bool asCreator) external {
        uint256 c = which % 2;
        AirdropCampaign d = camps[c];
        uint64 claimsBefore = d.claimCount();
        vm.prank(asCreator ? creator : submitters[0]);
        try d.abort() {
            if (!asCreator || claimsBefore != 0) badAbort = true;
            hits["abort"]++;
        } catch {}
    }

    /// Someone sends extra coins straight to a campaign (native: a plain transfer; token: a token transfer).
    function donate(uint256 which, uint256 v) external {
        uint256 c = which % 2;
        v = bound(v, 1, 3 ether);
        if (c == 0) {
            vm.deal(address(this), v);
            (bool ok, ) = address(camps[0]).call{value: v}("");
            if (ok) ghostFunded[0] += v; // AirdropCampaign has no receive(): expected to fail
            else hits["donateRefused"]++;
        } else {
            v = bound(v, 0, token.balanceOf(creator));
            if (v == 0) return;
            vm.prank(creator);
            token.transfer(address(camps[1]), v);
            ghostFunded[1] += v;
        }
    }

    function warp(uint256 dt) external {
        vm.warp(block.timestamp + bound(dt, 1, 20 days));
    }

    function paid(uint256 c, uint256 i) external view returns (uint256) {
        return paidCount[c][i];
    }
}

contract AirdropInvariants is Test {
    AirdropFactory f;
    AirdropHandler h;
    AirdropCampaign native;
    AirdropCampaign tok;
    SafeToken t;
    address constant CREATOR = address(0xC0FFEE);

    function setUp() public {
        vm.warp(1_800_000_000);
        f = new AirdropFactory();
        h = new AirdropHandler(CREATOR);
        uint256 total = h.total();
        bytes32 root = h.root();
        uint256 n = h.N();
        uint64 start = uint64(block.timestamp + 1 days);
        uint64 end = uint64(block.timestamp + 60 days);
        vm.deal(CREATOR, total);
        vm.prank(CREATOR);
        native = AirdropCampaign(f.create{value: total}(address(0), root, total, n, start, end, "https://x.example/list.csv"));
        SafeTokenFactory tf = new SafeTokenFactory();
        vm.prank(CREATOR);
        t = SafeToken(tf.create("Drop Coin", "DROP", 1_000_000));
        vm.startPrank(CREATOR);
        t.approve(address(f), total);
        tok = AirdropCampaign(f.create(address(t), root, total, n, start, end, "ipfs://bafylist"));
        vm.stopPrank();
        h.setUp_(native, tok, t, total);
        targetContract(address(h));
        bytes4[] memory sel = new bytes4[](6);
        sel[0] = h.claim.selector;
        sel[1] = h.claimMany.selector;
        sel[2] = h.sweep.selector;
        sel[3] = h.abort.selector;
        sel[4] = h.donate.selector;
        sel[5] = h.warp.selector;
        targetSelector(FuzzSelector({addr: address(h), selectors: sel}));
    }

    function invariant_noLeafPaidTwiceOrWrongly() public view {
        assertFalse(h.doublePaid(), "a leaf was paid twice");
        assertFalse(h.wrongPaid(), "a claim paid someone other than the leaf's account, or another amount");
        for (uint256 c; c < 2; c++) for (uint256 i; i < h.N(); i++) {
            AirdropCampaign d = c == 0 ? native : tok;
            assertEq(d.isClaimed(i) ? 1 : 0, h.paid(c, i), "isClaimed disagrees with what was paid");
        }
    }

    function invariant_neverOverAllocated() public view {
        for (uint256 c; c < 2; c++) {
            AirdropCampaign d = c == 0 ? native : tok;
            assertLe(d.totalClaimed(), d.totalAllocated());
            assertEq(d.totalClaimed(), h.ghostPaid(c));
            uint256 n;
            for (uint256 i; i < h.N(); i++) if (d.isClaimed(i)) n++;
            assertEq(d.claimCount(), n);
        }
    }

    function invariant_solventUntilSwept() public view {
        for (uint256 c; c < 2; c++) {
            AirdropCampaign d = c == 0 ? native : tok;
            if (h.ghostSwept(c) == 0) assertGe(d.balance(), d.totalAllocated() - d.totalClaimed(), "cannot pay the unpaid leaves");
        }
    }

    function invariant_everyCoinAccountedFor() public view {
        for (uint256 c; c < 2; c++) {
            AirdropCampaign d = c == 0 ? native : tok;
            assertEq(h.ghostFunded(c), h.ghostPaid(c) + h.ghostSwept(c) + d.balance());
        }
    }

    function invariant_windowAndRoles() public view {
        assertFalse(h.claimOutsideWindow(), "a claim was paid outside the window or after an abort");
        assertFalse(h.sweptEarly(), "swept before the deadline without an abort");
        assertFalse(h.sweptToOther(), "a sweep paid someone other than the creator");
        assertFalse(h.badAbort(), "abort by someone else, or after a paid claim");
    }

    function invariant_settingsNeverChange() public view {
        for (uint256 c; c < 2; c++) {
            AirdropCampaign d = c == 0 ? native : tok;
            assertEq(d.merkleRoot(), h.root());
            assertEq(d.totalAllocated(), h.total());
            assertEq(d.creator(), CREATOR);
            assertTrue(f.isCampaign(address(d)));
        }
    }
}
