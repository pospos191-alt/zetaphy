// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// The part of Neuro's ThreatRegistry (zetaphy-network/contracts/ThreatRegistry.sol) the book reads.
interface IThreatRegistryForBook {
    function isContractEnforced(address who) external view returns (bool enforced, uint8 reason);
}

interface IERC20ForBook {
    function balanceOf(address) external view returns (uint256);
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

/// @title ZetaphyOrderBook: swap any two ERC-20 tokens person to person, with no pool.
/// @notice A maker escrows `sellAmount` of `sellToken` and asks `buyAmount` of `buyToken` for it (a fixed price). Anyone
///         (or only `taker`, when set) fills all or part of it: the taker pays the maker directly and gets the
///         matching share of the escrow. The maker cancels the rest at any time. ZETAPHY's coin trades as WZETAPHY.
///         - No owner, no admin, no fee, no upgrade: nothing about an order can be changed by anyone but its maker.
///         - The price never moves: a fill gives sellRemaining * pay / buyRemaining (rounded down: the maker never gets
///           less than the asked price), so partial fills keep the maker's price.
///         - Tokens that do not move exactly the amount asked (fee-on-transfer, rebasing) are refused, both into the
///           escrow and to the maker: the book only holds what it can give back in full.
///         - Neuro: when the book was deployed with a ThreatRegistry, a token with an enforced flag can no longer be
///           offered or filled (fails closed if the registry does not answer). Cancelling never asks the registry,
///           so a maker can always take the escrow back.
contract ZetaphyOrderBook {
    struct Order {
        address maker;
        address sellToken;
        address buyToken;
        address taker; // zero: anyone
        uint128 sellRemaining;
        uint128 buyRemaining;
        uint64 expiry; // unix seconds; zero: no expiry
    }

    IThreatRegistryForBook public immutable registry;
    uint256 public constant REGISTRY_GAS = 100_000;
    mapping(uint256 => Order) public orders;
    uint256 public orderCount;
    uint256 private entered = 1;

    event OrderCreated(uint256 indexed id, address indexed maker, address indexed sellToken, address buyToken, uint256 sellAmount, uint256 buyAmount, address taker, uint64 expiry);
    event OrderFilled(uint256 indexed id, address indexed taker, uint256 paid, uint256 received, uint256 sellRemaining, uint256 buyRemaining);
    event OrderCancelled(uint256 indexed id, uint256 returned);

    error BadOrder();
    error NotFound();
    error NotYours();
    error Expired();
    error NotTheTaker();
    error ZeroOut();
    error InexactTransfer();
    error Flagged(address token, uint8 reason);
    error RegistryUnavailable();
    error TransferFailed();
    error Reentered();

    modifier nonReentrant() { if (entered != 1) revert Reentered(); entered = 2; _; entered = 1; }

    constructor(address threatRegistry) { registry = IThreatRegistryForBook(threatRegistry); }

    /// Offer `sellAmount` of `sellToken` for `buyAmount` of `buyToken`. Approve the book for `sellAmount` first.
    function createOrder(address sellToken, uint256 sellAmount, address buyToken, uint256 buyAmount, address taker, uint64 expiry)
        external nonReentrant returns (uint256 id)
    {
        // a token must answer balanceOf (an address with no contract does not; the native precompile does, with no code)
        if (sellToken == buyToken) revert BadOrder();
        _balanceOf(buyToken, msg.sender);
        if (sellAmount == 0 || buyAmount == 0 || sellAmount > type(uint128).max || buyAmount > type(uint128).max) revert BadOrder();
        if (expiry != 0 && expiry <= block.timestamp) revert Expired();
        _check(sellToken);
        _check(buyToken);
        uint256 before = _balanceOf(sellToken, address(this));
        _pull(sellToken, msg.sender, address(this), sellAmount);
        if (_balanceOf(sellToken, address(this)) - before != sellAmount) revert InexactTransfer();
        id = ++orderCount;
        orders[id] = Order(msg.sender, sellToken, buyToken, taker, uint128(sellAmount), uint128(buyAmount), expiry);
        emit OrderCreated(id, msg.sender, sellToken, buyToken, sellAmount, buyAmount, taker, expiry);
    }

    /// How much of the escrow paying `pay` of the buy token gives now (0 if the order is gone or `pay` is too much).
    function quoteFill(uint256 id, uint256 pay) public view returns (uint256 out) {
        Order memory o = orders[id];
        if (o.maker == address(0) || pay == 0 || pay > o.buyRemaining) return 0;
        out = pay == o.buyRemaining ? o.sellRemaining : (uint256(o.sellRemaining) * pay) / o.buyRemaining;
    }

    /// Pay `pay` of the order's buy token (approve the book for it first) and get the matching share of the escrow;
    /// `minOut` protects against a changed order. Pay the whole buyRemaining to take all of it.
    function fill(uint256 id, uint256 pay, uint256 minOut) external nonReentrant returns (uint256 out) {
        Order storage o = orders[id];
        if (o.maker == address(0)) revert NotFound();
        if (o.expiry != 0 && block.timestamp >= o.expiry) revert Expired();
        if (o.taker != address(0) && o.taker != msg.sender) revert NotTheTaker();
        if (pay == 0 || pay > o.buyRemaining) revert BadOrder();
        out = quoteFill(id, pay);
        if (out == 0 || out < minOut) revert ZeroOut();
        _check(o.sellToken);
        _check(o.buyToken);
        address maker = o.maker; address sellToken = o.sellToken; address buyToken = o.buyToken;
        o.sellRemaining -= uint128(out);
        o.buyRemaining -= uint128(pay);
        uint256 sellRem = o.sellRemaining; uint256 buyRem = o.buyRemaining;
        if (buyRem == 0 || sellRem == 0) {
            // done: nothing more to buy, or nothing left to give (a dust leftover goes back to the maker)
            delete orders[id];
            if (sellRem != 0) _send(sellToken, maker, sellRem);
        }
        uint256 mBefore = _balanceOf(buyToken, maker);
        _pull(buyToken, msg.sender, maker, pay);
        if (_balanceOf(buyToken, maker) - mBefore != pay) revert InexactTransfer();
        _send(sellToken, msg.sender, out);
        emit OrderFilled(id, msg.sender, pay, out, buyRem == 0 ? 0 : sellRem, buyRem);
    }

    /// The maker takes the rest of the escrow back (never asks the registry).
    function cancel(uint256 id) external nonReentrant {
        Order memory o = orders[id];
        if (o.maker == address(0)) revert NotFound();
        if (o.maker != msg.sender) revert NotYours();
        delete orders[id];
        _send(o.sellToken, o.maker, o.sellRemaining);
        emit OrderCancelled(id, o.sellRemaining);
    }

    function _check(address token) private view {
        if (address(registry) == address(0)) return;
        (bool ok, bytes memory r) = address(registry).staticcall{gas: REGISTRY_GAS}(abi.encodeCall(IThreatRegistryForBook.isContractEnforced, (token)));
        if (!ok || r.length < 64) revert RegistryUnavailable();
        (bool enforced, uint8 reason) = abi.decode(r, (bool, uint8));
        if (enforced) revert Flagged(token, reason);
    }

    function _balanceOf(address token, address who) private view returns (uint256) {
        (bool ok, bytes memory r) = token.staticcall(abi.encodeCall(IERC20ForBook.balanceOf, (who)));
        if (!ok || r.length < 32) revert BadOrder();
        return abi.decode(r, (uint256));
    }

    function _pull(address token, address from, address to, uint256 amount) private {
        (bool ok, bytes memory r) = token.call(abi.encodeCall(IERC20ForBook.transferFrom, (from, to, amount)));
        if (!ok || (r.length != 0 && !abi.decode(r, (bool)))) revert TransferFailed();
    }

    function _send(address token, address to, uint256 amount) private {
        if (amount == 0) return;
        (bool ok, bytes memory r) = token.call(abi.encodeCall(IERC20ForBook.transfer, (to, amount)));
        if (!ok || (r.length != 0 && !abi.decode(r, (bool)))) revert TransferFailed();
    }
}
