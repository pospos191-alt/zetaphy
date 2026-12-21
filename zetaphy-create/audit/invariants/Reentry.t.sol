// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {AirdropFactory} from "../../contracts/portable/AirdropFactory.sol";
import {AirdropCampaign} from "../../contracts/portable/AirdropCampaign.sol";

/// A token that calls back into the factory from transferFrom (Aderyn's "state change after external call" on
/// AirdropFactory.create): the nested create is a campaign of its own, made by the token itself; the outer one is
/// still funded with exactly its total, the records stay consistent, and no third party's coins move.
contract ReentrantToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    AirdropFactory public f;
    bool public reenter;
    address public nested;

    constructor(AirdropFactory f_) {
        f = f_;
    }

    function mint(address to, uint256 v) external {
        balanceOf[to] += v;
    }

    function arm() external {
        reenter = true;
        balanceOf[address(this)] += 50;
        allowance[address(this)][address(f)] = 50;
    }

    function approve(address s, uint256 v) external returns (bool) {
        allowance[msg.sender][s] = v;
        return true;
    }

    function transferFrom(address from, address to, uint256 v) external returns (bool) {
        if (reenter) {
            reenter = false;
            nested = f.create(address(this), bytes32(uint256(7)), 50, 1, uint64(block.timestamp), uint64(block.timestamp + 2 days), "https://nested.example/l.csv");
        }
        require(allowance[from][msg.sender] >= v && balanceOf[from] >= v, "funds");
        allowance[from][msg.sender] -= v;
        balanceOf[from] -= v;
        balanceOf[to] += v;
        return true;
    }
}

contract ReentryTest is Test {
    function test_reentrantTokenCannotCorruptTheFactory() public {
        vm.warp(1_800_000_000);
        AirdropFactory f = new AirdropFactory();
        // someone else's honest native campaign, made first
        address other = address(0xB0B);
        vm.deal(other, 10 ether);
        vm.prank(other);
        address honest = f.create{value: 10 ether}(address(0), bytes32(uint256(1)), 10 ether, 2, uint64(block.timestamp), uint64(block.timestamp + 2 days), "https://honest.example/l.csv");

        ReentrantToken t = new ReentrantToken(f);
        address creator = address(0xC0FFEE);
        t.mint(creator, 100);
        vm.prank(creator);
        t.approve(address(f), 100);
        t.arm();
        vm.prank(creator);
        address outer = f.create(address(t), bytes32(uint256(9)), 100, 2, uint64(block.timestamp), uint64(block.timestamp + 2 days), "https://outer.example/l.csv");

        address nested = t.nested();
        assertTrue(nested != address(0) && nested != outer);
        assertEq(f.campaignCount(), 3);
        assertTrue(f.isCampaign(honest) && f.isCampaign(outer) && f.isCampaign(nested));
        assertEq(AirdropCampaign(outer).balance(), 100, "outer funded with exactly its total");
        assertEq(AirdropCampaign(nested).balance(), 50, "nested funded with exactly its total");
        assertEq(AirdropCampaign(outer).creator(), creator);
        assertEq(AirdropCampaign(nested).creator(), address(t), "the nested campaign belongs to the token, not the creator");
        assertEq(f.campaignsOf(creator).length, 1);
        assertEq(honest.balance, 10 ether, "a third party's campaign is untouched");
    }
}
