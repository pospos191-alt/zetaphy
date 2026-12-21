// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {SafeTokenFactory} from "../../contracts/SafeTokenFactory.sol";
import {SafeToken} from "../../contracts/SafeToken.sol";
import {Multisend} from "../../contracts/portable/Multisend.sol";

/// SafeToken (made by SafeTokenFactory) and Multisend under fuzzing. SafeToken promises a fixed supply that only
/// burning lowers, no owner, no mint: the handler moves, approves, spends allowances, burns and sends through
/// Multisend among a few holders, and checks the books after every call. Multisend promises to hold nothing between
/// calls and to pay each recipient exactly its amount, all or nothing.
contract TokenHandler is Test {
    SafeToken public t;
    Multisend public m;
    address[5] public holders = [address(0x1001), address(0x1002), address(0x1003), address(0x1004), address(0x1005)];
    uint256 public startSupply;
    uint256 public ghostBurned;
    bool public multisendWrong;
    bool public allowanceWrong;

    constructor(SafeToken t_, Multisend m_) {
        t = t_;
        m = m_;
        startSupply = t_.totalSupply();
    }

    function _h(uint256 i) internal view returns (address) {
        return holders[i % 5];
    }

    function transfer(uint256 a, uint256 b, uint256 v) external {
        address from = _h(a);
        v = bound(v, 0, t.balanceOf(from) + 1); // sometimes one more than the balance: must revert
        vm.prank(from);
        try t.transfer(_h(b), v) {} catch {}
    }

    function approve(uint256 a, uint256 b, uint256 v, bool max) external {
        vm.prank(_h(a));
        t.approve(_h(b), max ? type(uint256).max : v);
    }

    function transferFrom(uint256 a, uint256 b, uint256 c, uint256 v) external {
        address owner = _h(a);
        address spender = _h(b);
        uint256 allowed = t.allowance(owner, spender);
        v = bound(v, 0, t.balanceOf(owner) + 1);
        vm.prank(spender);
        try t.transferFrom(owner, _h(c), v) {
            uint256 now_ = t.allowance(owner, spender);
            if (allowed == type(uint256).max ? now_ != allowed : now_ != allowed - v) allowanceWrong = true;
            if (allowed != type(uint256).max && v > allowed) allowanceWrong = true;
        } catch {}
    }

    function burn(uint256 a, uint256 v) external {
        address from = _h(a);
        v = bound(v, 0, t.balanceOf(from) + 1);
        vm.prank(from);
        try t.burn(v) {
            ghostBurned += v;
        } catch {}
    }

    function multisendToken(uint256 a, uint256 n, uint256 seed) external {
        address from = _h(a);
        n = bound(n, 1, 6);
        address[] memory to = new address[](n);
        uint256[] memory amounts = new uint256[](n);
        uint256 sum;
        for (uint256 i; i < n; i++) {
            to[i] = _h(seed + i);
            amounts[i] = 1 + (uint256(keccak256(abi.encode(seed, i))) % 1000 ether);
            sum += amounts[i];
        }
        uint256[5] memory before;
        for (uint256 i; i < 5; i++) before[i] = t.balanceOf(holders[i]);
        vm.prank(from);
        t.approve(address(m), sum);
        vm.prank(from);
        try m.sendToken(address(t), to, amounts) {
            int256[5] memory want;
            for (uint256 i; i < n; i++) for (uint256 k; k < 5; k++) if (to[i] == holders[k]) want[k] += int256(amounts[i]);
            for (uint256 k; k < 5; k++) if (holders[k] == from) want[k] -= int256(sum);
            for (uint256 k; k < 5; k++) if (int256(t.balanceOf(holders[k])) - int256(before[k]) != want[k]) multisendWrong = true;
        } catch {
            for (uint256 k; k < 5; k++) if (t.balanceOf(holders[k]) != before[k]) multisendWrong = true; // all or nothing
        }
        vm.prank(from);
        t.approve(address(m), 0);
    }

    function multisendNative(uint256 n, uint256 seed, bool wrongValue) external {
        n = bound(n, 1, 6);
        address[] memory to = new address[](n);
        uint256[] memory amounts = new uint256[](n);
        uint256 sum;
        for (uint256 i; i < n; i++) {
            to[i] = _h(seed + i);
            amounts[i] = 1 + (uint256(keccak256(abi.encode(seed, i))) % 5 ether);
            sum += amounts[i];
        }
        uint256 value = wrongValue ? sum + 1 : sum;
        vm.deal(address(this), value);
        uint256[5] memory before;
        for (uint256 i; i < 5; i++) before[i] = holders[i].balance;
        try m.sendNative{value: value}(to, amounts) {
            if (wrongValue) multisendWrong = true;
            uint256[5] memory want;
            for (uint256 i; i < n; i++) for (uint256 k; k < 5; k++) if (to[i] == holders[k]) want[k] += amounts[i];
            for (uint256 k; k < 5; k++) if (holders[k].balance - before[k] != want[k]) multisendWrong = true;
        } catch {
            if (!wrongValue) multisendWrong = true;
            for (uint256 k; k < 5; k++) if (holders[k].balance != before[k]) multisendWrong = true;
        }
    }

    function sumBalances() external view returns (uint256 s) {
        for (uint256 i; i < 5; i++) s += t.balanceOf(holders[i]);
        s += t.balanceOf(address(m));
    }
}

contract TokenInvariants is Test {
    SafeToken t;
    Multisend m;
    TokenHandler h;

    function setUp() public {
        SafeTokenFactory f = new SafeTokenFactory();
        vm.prank(address(0x1001));
        t = SafeToken(f.create("Safe Coin", "SAFE", 1_000_000));
        m = new Multisend();
        h = new TokenHandler(t, m);
        targetContract(address(h));
    }

    function invariant_supplyIsTheBooks() public view {
        assertEq(h.sumBalances(), t.totalSupply(), "balances do not add up to the supply");
        assertEq(t.totalSupply() + h.ghostBurned(), h.startSupply(), "supply changed other than by burning");
        assertEq(t.owner(), address(0));
    }

    function invariant_multisendHoldsNothingAndPaysExactly() public view {
        assertEq(address(m).balance, 0, "Multisend kept native coins");
        assertEq(t.balanceOf(address(m)), 0, "Multisend kept tokens");
        assertFalse(h.multisendWrong(), "Multisend paid other than listed, or not all-or-nothing");
    }

    function invariant_allowancesSpentExactly() public view {
        assertFalse(h.allowanceWrong(), "transferFrom spent more than allowed, or the wrong amount");
    }

    // ---- single-call properties ----

    function testFuzz_factoryNeverMintsMoreThanAsked(uint256 whole) public {
        SafeTokenFactory f = new SafeTokenFactory();
        whole = bound(whole, 1, f.MAX_SUPPLY_WHOLE());
        SafeToken x = SafeToken(f.create("X", "X", whole));
        assertEq(x.totalSupply(), whole * 1e18);
        assertEq(x.balanceOf(address(this)), whole * 1e18);
    }

    function testFuzz_multisendRejectsBadLists(uint8 n, uint8 zeroAt, bool zeroAddr) public {
        uint256 len = bound(n, 1, 20);
        address[] memory to = new address[](len);
        uint256[] memory amounts = new uint256[](len);
        for (uint256 i; i < len; i++) { to[i] = address(uint160(0x2000 + i)); amounts[i] = 1; }
        uint256 z = zeroAt % len;
        if (zeroAddr) to[z] = address(0);
        else amounts[z] = 0;
        vm.expectRevert(Multisend.BadInput.selector);
        m.sendNative{value: len}(to, amounts);
    }
}
