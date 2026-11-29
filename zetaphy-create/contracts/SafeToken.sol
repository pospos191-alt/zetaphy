// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title SafeToken: an ERC-20 made by SafeTokenFactory on ZETAPHY.
/// @notice Nobody can hurt its holders, because nobody has any power over it:
///         - the whole supply is minted once, to the creator, in the constructor; there is no mint function
///         - no owner, no admin, no roles (owner() is the zero address: "ownership renounced" from block one)
///         - no fee or tax on transfers, no blacklist, no pause, no maximum wallet or transaction size
///         - not upgradeable (no proxy, no delegatecall, no selfdestruct)
///         Holders can burn their own tokens. Everything else is a plain ERC-20 (EIP-20) with EIP-2612 permit.
contract SafeToken {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    /// @notice The factory that made it (lets anyone check a token is one of these: SafeTokenFactory.isSafeToken).
    address public immutable factory;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => uint256) public nonces;

    bytes32 private immutable domainSeparator;
    uint256 private immutable deployChainId;
    bytes32 private constant PERMIT_TYPEHASH =
        keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)");

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    error InsufficientBalance();
    error InsufficientAllowance();
    error InvalidReceiver();
    error PermitExpired();
    error InvalidSignature();

    constructor(string memory name_, string memory symbol_, uint256 supply, address creator) {
        name = name_;
        symbol = symbol_;
        factory = msg.sender;
        totalSupply = supply;
        balanceOf[creator] = supply;
        deployChainId = block.chainid;
        domainSeparator = _domain();
        emit Transfer(address(0), creator, supply);
    }

    /// @notice Always the zero address: there is no owner (Neuro and explorers read this as "renounced").
    function owner() external pure returns (address) {
        return address(0);
    }

    function transfer(address to, uint256 value) external returns (bool) {
        _move(msg.sender, to, value);
        return true;
    }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed != type(uint256).max) {
            if (allowed < value) revert InsufficientAllowance();
            unchecked { allowance[from][msg.sender] = allowed - value; }
        }
        _move(from, to, value);
        return true;
    }

    /// @notice Destroys your own tokens (lowers totalSupply). Only the holder can burn, only their own.
    function burn(uint256 value) external {
        uint256 bal = balanceOf[msg.sender];
        if (bal < value) revert InsufficientBalance();
        unchecked {
            balanceOf[msg.sender] = bal - value;
            totalSupply -= value;
        }
        emit Transfer(msg.sender, address(0), value);
    }

    /// @notice EIP-2612: approve by signature.
    function permit(address owner_, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external {
        if (block.timestamp > deadline) revert PermitExpired();
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR(),
            keccak256(abi.encode(PERMIT_TYPEHASH, owner_, spender, value, nonces[owner_]++, deadline))));
        // s in the lower half order (EIP-2): no second valid signature for the same message
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) revert InvalidSignature();
        address signer = ecrecover(digest, v, r, s);
        if (signer == address(0) || signer != owner_) revert InvalidSignature();
        allowance[owner_][spender] = value;
        emit Approval(owner_, spender, value);
    }

    function DOMAIN_SEPARATOR() public view returns (bytes32) {
        return block.chainid == deployChainId ? domainSeparator : _domain();
    }

    function _domain() private view returns (bytes32) {
        return keccak256(abi.encode(
            keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
            keccak256(bytes(name)), keccak256("1"), block.chainid, address(this)));
    }

    function _move(address from, address to, uint256 value) private {
        if (to == address(0)) revert InvalidReceiver();
        uint256 bal = balanceOf[from];
        if (bal < value) revert InsufficientBalance();
        unchecked {
            balanceOf[from] = bal - value;
            balanceOf[to] += value;
        }
        emit Transfer(from, to, value);
    }
}
