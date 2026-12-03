# Swap ZTPHY for any coin, with no pool of ours

Thai: [SWAP-ANY-COIN.th.md](SWAP-ANY-COIN.th.md)

ZETAPHY makes no liquidity pool for these swaps. There are two ways, both free apart from gas, both with no fee to
ZETAPHY:

| | Where | How the price is found | Page |
|---|---|---|---|
| **A. Any coin, any chain** | ZTPHY on BNB Chain or Base (bridged by Saphan) | LI.FI picks a route through exchanges and bridges that already exist | [swap-any.html](https://app.sawasdeecoin.com/swap-any.html) |
| **B. Person to person** | Any two tokens on ZETAPHY mainnet (ZTPHY itself too) | The person making the offer sets it | [p2p.html](https://app.sawasdeecoin.com/p2p.html) |

## A. Through LI.FI (`zetaphy-hub/swap-any.html`)

- The page asks LI.FI's public API (`li.quest`, no key) for a quote, then checks every field of the answer against
  the form before the wallet is asked (`swap-any-core.js checkQuote`): the transaction goes to LI.FI's own contract
  (`0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE`) on the chain you picked, with your coins, your amount, and your own
  address as the receiver. An answer that differs in anything is refused and nothing is sent.
- An ERC-20 is approved for **exactly** the amount, to LI.FI's contract only (never "unlimited").
- Buying ZTPHY, or selling it for a coin on another chain (Ethereum, Arbitrum, Optimism, Polygon), works the same way.
- If LI.FI finds no route (ZTPHY's liquidity on BNB Chain is small today), the page says so. Nothing is sent.
- The swap runs through contracts that are not ZETAPHY's. The page links the other coin to Neuro for a check first.

## B. Person to person (`zetaphy-dex/contracts/ZetaphyOrderBook.sol`, `zetaphy-hub/p2p.html`)

- A maker escrows `sellAmount` of one token and asks `buyAmount` of another: a fixed price. Anyone (or only one
  address, if the maker names it) pays the asked token and gets the escrow. Partial fills keep the maker's price
  (rounded so the maker never gets less). The maker cancels the rest at any time.
- **No owner, no admin, no fee, no upgrade.** Nothing about an order can be changed by anyone but its maker.
- ZTPHY trades through its ERC-20 precompile `0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE` (the balance is the
  native balance itself), so nothing is wrapped.
- Tokens that do not move exactly the amount asked (fee-on-transfer, rebasing) are refused, into the escrow and to
  the maker: the book only holds what it can give back in full.
- **Neuro:** the book reads the chain's ThreatRegistry. A token with an enforced flag can no longer be offered or
  filled (and if the registry does not answer, the book refuses rather than guessing). Cancelling never asks the
  registry, so a maker can always take the escrow back.
- The page simulates every transaction with `eth_call` before the wallet is asked, switches the wallet to chain 3659,
  and approves exactly the amount, to the book only.

Tests: `zetaphy-dex/test/orderbook.test.js` (fills, partial fills, expiry, private offers, cancel, fee-on-transfer,
flagged tokens and a dead registry, re-entry), `zetaphy-hub/test/p2p.test.mjs`, `test/p2p.e2e.mjs`,
`test/swap-any.test.mjs`, `test/swap-any.e2e.mjs`.

### Deploying the order book on mainnet

The `orderbook` step of `zetaphy-launch --network mainnet` deploys `ZetaphyOrderBook(ThreatRegistry)` with the deployer
key; it runs on every resume and does nothing when the book is already there. Then the addresses file
(`zetaphy-launch/state/3659.contracts.json`, key `orderBook`) is committed and the hub's build puts it in
`hub-config.json`. Until then p2p.html says the book is not deployed yet and asks nothing.

**Deployed on 2026-12-03:** `0xC936bad71Caf0C9949ed98DDbdf82322F32a92dA`, reading ThreatRegistry `0xaACfc7Cf7148b7AE530c2Ab891D4220E648A2139`.

## What this is not

- Not a promise of a price or of a buyer. A person-to-person offer waits until someone takes it.
- Not a check that a token is worth anything. Neuro stops tokens it has flagged; an unknown token can still be
  worthless. Check before you take an offer.
