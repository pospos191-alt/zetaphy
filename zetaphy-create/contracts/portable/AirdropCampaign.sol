// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title AirdropCampaign: one claim-based airdrop of one coin (the chain's native coin or an ERC-20), made by
///   AirdropFactory for anyone. docs/AIRDROP-SERVICE.md.
/// @notice The list (index, account, amount) is published by the creator (a CSV at `listURI`); this contract holds
///   only its Merkle root. The leaf and tree are the ones of ZtphyMerkleDistributor (zetaphy-network): leaf =
///   keccak256(bytes.concat(keccak256(abi.encode(uint256 index, address account, uint256 amount)))), inner nodes hash
///   the sorted pair.
///   - Funded in full by the factory in the same transaction that creates it (exactly `totalAllocated`).
///   - Each index pays once. Anyone may submit a claim (a relayer, a sponsor, the person); the coins go only to the
///     leaf's `account`. Claiming never asks anyone to approve anything.
///   - Claims open at `claimStart` and close at `claimDeadline`. After the deadline anyone may `sweep`: what is left
///     goes back to `creator`, and only there.
///   - `creator` may `abort` only while no claim has been paid (a wrong list): then everything can be swept back at
///     once. The creator can never change the list, the dates or the receiver, take coins during a live round, or
///     stop claims once one has been paid. There is no other role and no upgrade.
contract AirdropCampaign {
    /// address(0): the chain's native coin; otherwise an ERC-20.
    address public immutable token;
    address public immutable creator;
    address public immutable factory;
    bytes32 public immutable merkleRoot;
    uint256 public immutable totalAllocated;
    uint256 public immutable leafCount;
    uint64 public immutable claimStart;
    uint64 public immutable claimDeadline;
    /// Where the creator publishes the list (https:// or ipfs://). Information only: a claim page checks the list it
    /// downloads against `merkleRoot` before it uses it.
    string public listURI;

    uint128 public totalClaimed;
    uint64 public claimCount;
    bool public aborted;
    mapping(uint256 => uint256) private claimedBitMap;

    event Claimed(uint256 indexed index, address indexed account, uint256 amount, address indexed submitter);
    event Swept(address indexed to, uint256 amount);
    event Aborted();

    error AlreadyClaimed();
    error BadProof();
    error NotOpen();
    error Closed();
    error StillOpen();
    error NotCreator();
    error ClaimsStarted();
    error OverAllocated();
    error NotFunded();
    error PayFailed();

    struct Claim {
        uint256 index;
        address account;
        uint256 amount;
        bytes32[] proof;
    }

    /// Called only by AirdropFactory, which checks the settings and funds the campaign.
    constructor(
        address token_,
        address creator_,
        bytes32 root_,
        uint256 totalAllocated_,
        uint256 leafCount_,
        uint64 claimStart_,
        uint64 claimDeadline_,
        string memory listURI_
    ) payable {
        token = token_;
        creator = creator_;
        factory = msg.sender;
        merkleRoot = root_;
        totalAllocated = totalAllocated_;
        leafCount = leafCount_;
        claimStart = claimStart_;
        claimDeadline = claimDeadline_;
        listURI = listURI_;
    }

    function isClaimed(uint256 index) public view returns (bool) {
        return (claimedBitMap[index >> 8] >> (index & 0xff)) & 1 == 1;
    }

    function leafOf(uint256 index, address account, uint256 amount) public pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(index, account, amount))));
    }

    function verifyProof(uint256 index, address account, uint256 amount, bytes32[] calldata proof) public view returns (bool) {
        bytes32 h = leafOf(index, account, amount);
        for (uint256 i; i < proof.length; ++i) {
            bytes32 p = proof[i];
            assembly ("memory-safe") {
                switch lt(h, p)
                case 1 { mstore(0x00, h) mstore(0x20, p) }
                default { mstore(0x00, p) mstore(0x20, h) }
                h := keccak256(0x00, 0x40)
            }
        }
        return h == merkleRoot;
    }

    /// What this campaign holds now (native coin or token).
    function balance() public view returns (uint256) {
        if (token == address(0)) return address(this).balance;
        (bool ok, bytes memory ret) = token.staticcall(abi.encodeWithSelector(0x70a08231, address(this)));
        return ok && ret.length >= 32 ? abi.decode(ret, (uint256)) : 0;
    }

    /// Everything a claim page needs in one call.
    function info()
        external
        view
        returns (address token_, address creator_, bytes32 root_, uint256 total_, uint256 leaves_, uint64 start_, uint64 deadline_,
            uint256 claimed_, uint64 count_, bool aborted_, uint256 balance_, string memory listURI_)
    {
        return (token, creator, merkleRoot, totalAllocated, leafCount, claimStart, claimDeadline, totalClaimed, claimCount, aborted,
            balance(), listURI);
    }

    function claim(uint256 index, address account, uint256 amount, bytes32[] calldata proof) external {
        _open();
        if (!_claim(index, account, amount, proof)) revert AlreadyClaimed();
    }

    /// Several claims in one transaction; already-claimed indices are skipped, a bad proof reverts all.
    function claimMany(Claim[] calldata claims) external returns (uint256 paid) {
        _open();
        for (uint256 i; i < claims.length; ++i) {
            Claim calldata c = claims[i];
            if (_claim(c.index, c.account, c.amount, c.proof)) ++paid;
        }
    }

    /// After the deadline (or once aborted): everything left goes back to `creator`. Anyone may call it.
    function sweep() external {
        if (!aborted && block.timestamp < claimDeadline) revert StillOpen();
        uint256 bal = balance();
        emit Swept(creator, bal);
        _pay(creator, bal);
    }

    /// The creator ends the campaign before any claim has been paid; it can then be swept back at once.
    function abort() external {
        if (msg.sender != creator) revert NotCreator();
        if (claimCount != 0) revert ClaimsStarted();
        if (aborted) revert Closed();
        aborted = true;
        emit Aborted();
    }

    function _open() private view {
        if (aborted || block.timestamp >= claimDeadline) revert Closed();
        if (block.timestamp < claimStart) revert NotOpen();
    }

    function _claim(uint256 index, address account, uint256 amount, bytes32[] calldata proof) private returns (bool) {
        if (index >= leafCount) revert BadProof();
        uint256 word = index >> 8;
        uint256 bit = 1 << (index & 0xff);
        uint256 w = claimedBitMap[word];
        if (w & bit != 0) return false;
        if (!verifyProof(index, account, amount, proof)) revert BadProof();
        uint256 total = uint256(totalClaimed) + amount;
        if (total > totalAllocated) revert OverAllocated();
        if (balance() < amount) revert NotFunded();
        claimedBitMap[word] = w | bit;
        totalClaimed = uint128(total);
        ++claimCount;
        emit Claimed(index, account, amount, msg.sender);
        _pay(account, amount);
        return true;
    }

    /// Native coin by call; ERC-20 by transfer, accepting tokens that return nothing (but not a non-contract).
    function _pay(address to, uint256 amount) private {
        if (amount == 0) return;
        if (token == address(0)) {
            (bool ok, ) = to.call{value: amount}("");
            if (!ok) revert PayFailed();
        } else {
            (bool ok, bytes memory ret) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
            if (!ok || (ret.length == 0 ? token.code.length == 0 : !abi.decode(ret, (bool)))) revert PayFailed();
        }
    }
}
