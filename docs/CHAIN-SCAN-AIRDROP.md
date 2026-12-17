# Neuro Chain Scanner and ZETAPHY Airdrop Studio

*Thai: [CHAIN-SCAN-AIRDROP.th.md](CHAIN-SCAN-AIRDROP.th.md)*

Two connected upgrades, owner request of 2026-12-16:

1. **Neuro Chain Scanner:** scan every blockchain, old and new, for what it can do and what data it has.
2. **ZETAPHY Airdrop Studio:** find wallets on every chain (balances, wallet counts) and send an airdrop to them.

Both are free (GitHub Actions, Cloudflare Pages, public endpoints, BigQuery's free tier) and read-only until the
owner runs a send step.

| Step | What | Status |
|---|---|---|
| 1 | Scanner: registries, pulse, EVM and Cosmos capabilities, Chains page in Neuro | **built** |
| 2 | Airdrop service: anyone airdrops any coin on any EVM chain, free (gas only): [AIRDROP-SERVICE.md](AIRDROP-SERVICE.md) | **built**, live on ZETAPHY, BNB Chain, Base and Arbitrum (2026-12-17) |
| 1b | Security: published advisories of each chain's node software, visible risks, ZETAPHY daily self-check: [NEURO-CHAIN-SECURITY.md](NEURO-CHAIN-SECURITY.md) | **built** |
| 2b | Wallet lookup: one address, balances on every chain | planned |
| 3 | Wallet finder: count and filter wallets by rules, Neuro bot / sybil filter | planned |
| 4 | Airdrop Studio: preview → list → Merkle claim or push | planned (reuses the existing airdrop contracts and tools) |
| 5 | Scanner phase 2: bridges, economy (stablecoins, DEXes), longer history | planned |

## Honest limits

- **"Every chain" means every chain in the public registries.** No one can list every chain that exists: there are
  thousands, and many have no public endpoint or have shut down. The scanner reads the two registries new chains
  add themselves to: [ethereum-lists/chains](https://github.com/ethereum-lists/chains) (about 3,000 EVM chains,
  mainnets and testnets) and [cosmos/chain-registry](https://github.com/cosmos/chain-registry) (about 460 Cosmos
  chains). It reads them again every day, so a chain registered yesterday is scanned today. A chain in neither
  registry can still be scanned by pasting its RPC URL.
- A chain whose endpoints do not answer shows "No answer" with the reason. Nothing is guessed.
- **"Not seen" is not "no".** A capability is read through one public endpoint. If that endpoint does not show it,
  the page says "not seen", which is not proof that the chain lacks it. "Archive RPC" describes the endpoint, not
  the chain.
- **Wallet counts on every chain (steps 3-4):** no free source covers all chains. Numbers will be shown only where a
  source exists, each with its source and time. Every other chain shows "no data".

## 1. Neuro Chain Scanner (built)

```
ethereum-lists/chains ─┐
                       ├─ daily (neuro-chains.yml) ─▶ build-chains.js ─▶ chains.json ─▶ neuro-chains branch
cosmos/chain-registry ─┘                                  │                                  │
                                each chain's public RPC / REST (read-only)         cf-pages.yml ─▶ /chains/chains.json
                                                                                                 ─▶ /web/chains.html
```

### What each chain card shows

| Group | EVM chains | Cosmos chains |
|---|---|---|
| Identity | chain id, name, coin, L2 parent, explorer, website, first seen | chain id, name, staking denom, explorer, website, first seen |
| Pulse | block height, block time (average of the last 100 blocks), transactions in the last block, gas price, producing blocks or stalled (no block for an hour) | block height, block time, transactions in the last block, producing blocks or stalled |
| Capabilities | EIP-1559, Shanghai, Cancun (blobs), Pectra (EIP-7702), PUSH0, `finalized` tag, archive RPC | SDK version, app version, every module (CosmWasm, EVM, IBC, ICA, Token Factory, Authz…), bonded validators, IBC channels |
| Standard contracts | Multicall3, Permit2, CREATE2 deployer, Safe 1.4.1, ERC-4337 EntryPoint 0.7 | — |
| Changes | new chain, stopped / resumed producing blocks, an upgrade turned on, a standard contract deployed, a module added | |

How the EVM capabilities are read: the latest block header's fields (`baseFeePerGas`, `withdrawalsRoot`,
`excessBlobGas`/`blobGasUsed`, `requestsHash`), one `eth_call` of the creation code `5f5ff3` (PUSH0 PUSH0 RETURN), the
`finalized` block tag, a balance at block 1 (archive), and `eth_getCode` at the standard addresses. Cosmos chains
are read through their REST (LCD) endpoints: latest block, node info, `module_versions`, bonded validators, IBC
channels. An endpoint that reports another chain id is skipped.

### Using it

- Page: `https://neuro.sawasdeecoin.com/web/chains.html` (linked from Neuro's footer), in 9 languages. Tiles
  (chains, producing blocks, stalled, no answer, last scan), search, filters (EVM / Cosmos, mainnet / testnet,
  status, capability), a card per chain, recent changes.
- **Scan a chain now:** type a chain name or id, or paste an https RPC / REST URL. Your browser reads the chain
  directly; nothing goes through ZETAPHY.
- Data: `https://neuro.sawasdeecoin.com/chains/chains.json` (also on the `neuro-chains` branch).
- Locally: `node scripts/build-chains.js run --evm <ethereum-lists checkout> --cosmos <chain-registry checkout> --out out --limit 50`.

### Files

| File | What |
|---|---|
| `zetaphy-neuro/src/chainscan.js` | registry parsing, EVM and Cosmos scans, capabilities, changes, file check (Node and browser) |
| `zetaphy-neuro/scripts/build-chains.js` | the daily job (`run`, `check`) |
| `.github/workflows/neuro-chains.yml` | daily at 03:23 UTC; publishes to `neuro-chains`; starts the Neuro deploy |
| `.github/workflows/cf-pages.yml` | serves `chains.json` after `check` |
| `zetaphy-neuro/web/chains.html`, `chains.js`, `chains.css`, `chains-i18n.js` | the page |
| `zetaphy-neuro/test/chainscan.test.js`, `test/chains.e2e.js` | tests (fake nodes, no network) |

## 2. Airdrop service (built)

The owner redefined step 2 on 2026-12-16 as a public service that other projects use to airdrop their own coin: free
(gas only), the creator hosts the list file, every EVM chain. Everything is in [AIRDROP-SERVICE.md](AIRDROP-SERVICE.md).
Steps 3-4 below can feed it: a wallet list from the finder becomes the service's list.

## 2b. Wallet lookup (planned)

Type one address and see it on every chain the scanner reaches:
- **EVM:** one address is the same on every EVM chain. The native balance and the main tokens are read in one
  Multicall3 call per chain, but only on chains where the scanner found Multicall3. The lookup also says whether
  the address has sent transactions (nonce) and whether it is a contract.
- **Cosmos, Solana, Bitcoin:** the same lookup, using each chain's own address format.

It runs in the browser like Neuro's checker: no server, no key.

## 3. Wallet finder (built)

The "Find wallets" mode of the airdrop tab: [WALLET-FINDER.md](WALLET-FINDER.md).

| Source | Covers | Cost |
|---|---|---|
| A. `Transfer` logs read through the chain's public RPC, in the browser | any token on any EVM chain the page knows (tokens only) | free; long windows are slow |
| B. Google BigQuery's public Ethereum dataset, in your own Google Cloud project (the page writes the SQL) | Ethereum | free up to 1 TB of queries a month |
| C. Cosmos `denom_owners` through REST | every holder of a coin on a Cosmos chain (ZETAPHY by default) | free |

**Bot / sybil filter (Neuro):** removes contracts, busy addresses (exchanges, bots), dust, module accounts and groups
of wallets first funded by the same address within a short time (`clusterByFunder`, one hop; busy funders never link
anyone). Each removal comes with a reason. It is a heuristic: it misses some farms and can catch real people.
"Use this list" fills the campaign list with equal or balance-weighted amounts.

## 4. Airdrop Studio (planned)

```
rules ─▶ preview (wallets, ZTPHY total, how many were removed and why)
      ─▶ list ─▶ zetaphy-network/airdrop/cli.js merkle ─▶ ZtphyMerkleDistributor (people claim)
                                                  or ─▶ zetaphy-chain/gov.sh airdrop (push)
```

- No new contract is needed. Both routes already exist with tests (`docs/AIRDROP.md`): the Merkle distributor (no
  owner, review window, unclaimed coins go back to `returnTo`) and the push airdrop.
- The coins come from the Community pool, through the existing steps that the owner runs.
- Only public on-chain addresses are used. No names, e-mails or other personal data.
- Decisions for the owner before step 4: which wallets round 2 targets, claim or push, and the amount.

## Honest status

ZETAPHY runs with one validator. Its contracts are not externally audited. The scanner reads public data; it is
not an audit of any chain.
