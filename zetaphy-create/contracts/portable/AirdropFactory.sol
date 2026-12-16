// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {AirdropCampaign} from "./AirdropCampaign.sol";

/// @title AirdropFactory: anyone makes a claim-based airdrop of their own coin on any EVM chain. docs/AIRDROP-SERVICE.md.
/// @notice Free: no fee, no owner, no settings. The creator pays only gas and the coins they give away.
///   One call checks the settings, deploys an AirdropCampaign and funds it with exactly `total` in the same
///   transaction (the native coin sent with the call, or an ERC-20 pulled from the creator after their approve).
///   A token that delivers less than it was asked to move (a fee on transfer) is refused, so a campaign always holds
///   what its list promises.
///   Deployed through the deterministic CREATE2 deployer with no constructor arguments, so it has the same address
///   on every chain it is deployed on; a page knows a campaign is real when `isCampaign` says so.
contract AirdropFactory {
    uint64 public constant MIN_WINDOW = 1 days;
    uint64 public constant MAX_WINDOW = 730 days;
    uint64 public constant MAX_START_DELAY = 90 days;
    uint256 public constant MAX_URI = 256;

    mapping(address => bool) public isCampaign;
    address[] private _campaigns;
    mapping(address => address[]) private _byCreator;

    event CampaignCreated(
        address indexed campaign,
        address indexed creator,
        address indexed token,
        bytes32 root,
        uint256 total,
        uint256 leafCount,
        uint64 claimStart,
        uint64 claimDeadline,
        string listURI
    );

    error BadConfig();
    error BadURI();
    error BadFunding();
    error FeeOnTransfer();
    error NotAToken();

    /// @param token     address(0) for the native coin (send `total` with the call), else an ERC-20 the caller approved
    /// @param root      Merkle root of the published list
    /// @param total     sum of all amounts in the list
    /// @param leafCount number of entries in the list
    /// @param claimStart / claimDeadline  the claim window (1 to 730 days, starting within 90 days)
    /// @param listURI   where the list is published: https://… or ipfs://…, at most 256 bytes
    function create(
        address token,
        bytes32 root,
        uint256 total,
        uint256 leafCount,
        uint64 claimStart,
        uint64 claimDeadline,
        string calldata listURI
    ) external payable returns (address campaign) {
        if (root == bytes32(0) || total == 0 || total > type(uint128).max || leafCount == 0 || leafCount > total) revert BadConfig();
        if (claimStart > block.timestamp + MAX_START_DELAY || claimDeadline <= block.timestamp) revert BadConfig();
        if (claimDeadline < claimStart + MIN_WINDOW || claimDeadline > claimStart + MAX_WINDOW) revert BadConfig();
        _checkURI(bytes(listURI));

        if (token == address(0)) {
            if (msg.value != total) revert BadFunding();
            campaign = address(new AirdropCampaign{value: msg.value}(token, msg.sender, root, total, leafCount, claimStart, claimDeadline, listURI));
        } else {
            if (msg.value != 0) revert BadFunding();
            if (token.code.length == 0) revert NotAToken();
            campaign = address(new AirdropCampaign(token, msg.sender, root, total, leafCount, claimStart, claimDeadline, listURI));
            (bool ok, bytes memory ret) = token.call(abi.encodeWithSelector(0x23b872dd, msg.sender, campaign, total));
            if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert BadFunding();
            if (AirdropCampaign(campaign).balance() != total) revert FeeOnTransfer();
        }

        isCampaign[campaign] = true;
        _campaigns.push(campaign);
        _byCreator[msg.sender].push(campaign);
        emit CampaignCreated(campaign, msg.sender, token, root, total, leafCount, claimStart, claimDeadline, listURI);
    }

    function campaignCount() external view returns (uint256) {
        return _campaigns.length;
    }

    function campaignAt(uint256 i) external view returns (address) {
        return _campaigns[i];
    }

    /// The creator's campaigns, newest last.
    function campaignsOf(address creator) external view returns (address[] memory) {
        return _byCreator[creator];
    }

    /// https:// or ipfs://, printable ASCII without spaces or quotes, at most MAX_URI bytes.
    function _checkURI(bytes calldata u) private pure {
        if (u.length < 9 || u.length > MAX_URI) revert BadURI();
        bool https = u[0] == "h" && u[1] == "t" && u[2] == "t" && u[3] == "p" && u[4] == "s" && u[5] == ":" && u[6] == "/" && u[7] == "/";
        bool ipfs = u[0] == "i" && u[1] == "p" && u[2] == "f" && u[3] == "s" && u[4] == ":" && u[5] == "/" && u[6] == "/";
        if (!https && !ipfs) revert BadURI();
        for (uint256 i; i < u.length; ++i) {
            bytes1 c = u[i];
            if (c <= 0x20 || c >= 0x7f || c == '"' || c == "'" || c == "<" || c == ">" || c == "\\" || c == "`") revert BadURI();
        }
    }
}
