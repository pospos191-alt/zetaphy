# Wallet finder ("Find wallets" in the airdrop tab)

The fifth mode of `airdrop-service.html` (hub: the Airdrop tab). It finds wallets that hold or use a coin, removes what
is plainly not one person's wallet (each removal with its reason), and turns the rest into an airdrop list for the
Claim campaign or Send now modes. Free: it reads only public chain data; nothing is sent and no server of ours is
involved. Thai: [WALLET-FINDER.th.md](WALLET-FINDER.th.md).

```
source A / B / C ─▶ wallets + today's balance ─▶ Neuro's filter (reasons) ─▶ amounts ─▶ "Use this list" ─▶ campaign list
```

## Three sources

| | A. Token transfers on this chain | B. Google BigQuery (Ethereum) | C. Cosmos holders |
|---|---|---|---|
| What | every address that sent or received the token in the last N blocks | addresses that moved the token (or sent ETH transactions) in the last N months | every holder of a denom |
| Where it runs | your browser, through the chain's public RPC (or your wallet) | your own Google Cloud project; the page writes the SQL, you paste back the CSV | your browser, through the chain's REST API |
| Chains | any EVM chain the page knows, or the wallet's chain | Ethereum (`bigquery-public-data.crypto_ethereum`) | ZETAPHY (default), any Cosmos SDK chain with a public REST API |
| Cost | free | free up to 1 TB of queries a month | free |
| Limits | tokens only (a chain's own coin has no transfer log); public RPCs limit replies, so long windows are slow; stops at 200,000 transfers | Ethereum only; set "Maximum bytes billed" first | needs a REST endpoint that allows browser requests (CORS) |

Details:

- **A** asks `eth_getLogs` for the token's `Transfer` events in block ranges that start at 5,000 blocks, halve each time
  the node refuses (down to one block) and grow back after a success. ERC-721 transfers (4 topics) are skipped. For each
  address it keeps how many transfers it made in the window and the first address that sent it the token there (its
  "funder"; a mint is not a funder). Then it reads `balanceOf` for each address (20 at a time) and `eth_getCode` for
  those that hold something. An EIP-7702-delegated account (code `0xef0100…`) is a person's key, not a contract.
- **B**: `bigQuerySql()` writes a query over `token_transfers` (or `transactions`), pruned by time so BigQuery reads only
  the window's partitions, with contracts left out (`crypto_ethereum.contracts`). Columns: `address, txs, funder,
  funded_at, funder_txs` (the first ETH sender in the window and how busy it was). Only checked literals go into the SQL.
  After the CSV is loaded, the page reads today's balances on Ethereum itself.
- **C** pages through `/cosmos/bank/v1beta1/denom_owners/{denom}` with `next_key` (up to 200 pages of 1,000), removes
  module accounts (`/cosmos/auth/v1beta1/module_accounts`: staking pools, fee collector, bridges) and turns each
  account into its 0x form (the same 20 bytes; on ZETAPHY that is the same key on the EVM side).

## Neuro's filter

| Reason | Rule |
|---|---|
| A contract | code on chain (A); B's SQL already leaves contracts out |
| Busy (exchange or bot) | more transfers in the window than the limit (default 5,000) |
| Balance below the minimum / zero | below the minimum you set (whole coins) |
| Same funder as another wallet | a group of at least N wallets (default 3) first funded by the same address within H hours of each other (default 24): one person, many wallets. The first-funded wallet stays, the rest go |
| A module account of the chain | C only |
| On your never-include list | any 0x… addresses you paste |

The grouping is `clusterByFunder` from `zetaphy-neuro/graph/cluster.js` (the same code as Neuro's holder graph), with
one hop. A funder that is busy (its own transfers over the limit) or a contract never links anyone: an exchange pays
out to thousands of unrelated people.

This is a heuristic. It misses farms that fund each wallet from a different address or spread funding over days, and
it can remove real people (a family funded by one person on the same day). Every removal is listed with its reason
and can be downloaded as a CSV report; change the numbers and the result updates at once.

## Amounts and the list

- The same amount to each wallet, or a total shared by each wallet's balance (rounded down) with an optional cap per
  wallet (what a cap cuts off is not given to others).
- Amounts are in whole coins of the airdrop coin (the one chosen under Claim campaign / Send now; 18 decimals until one
  is chosen).
- **Use this list** writes `address,amount` lines (checksummed) into the campaign list and opens Claim campaign; Send
  now uses the same list. The usual checks run there (addresses, checksums, duplicates, 50,000 lines, the balance).

## Files and tests

- `zetaphy-hub/wallet-finder-core.js`: the three sources, the filter and the amounts, without the page (the calls are
  passed in).
- `zetaphy-hub/airdrop-service.js` / `.html` / `-i18n.js`: the mode, in 8 languages.
- `zetaphy-hub/test/wallet-finder.test.mjs`: ranges halving and the log cap, balances and contracts, the SQL (no
  injection, time pruning, contracts out) and the CSV, Cosmos pages and module accounts, every filter reason, busy
  funders linking no one, amounts and the list text read back by the campaign's own parser.
- `zetaphy-hub/test/wallet-finder.e2e.mjs`: the page with the site's CSP against stand-in endpoints: A with a refusing
  node, a same-funder group, an exchange, a contract and dust; the list filled into the campaign; B's SQL and CSV;
  C's pages and a module account; only read methods ever asked; Thai; a phone with no sideways scroll.

## Honest status

Built and tested against stand-in nodes, not yet used on a real airdrop. The filter is a heuristic, not proof of who is
a person. ZETAPHY runs with one validator and its contracts are not externally audited.
