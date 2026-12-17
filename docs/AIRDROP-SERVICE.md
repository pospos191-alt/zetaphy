# Airdrop service: anyone airdrops any coin on any EVM chain

*Thai: [AIRDROP-SERVICE.th.md](AIRDROP-SERVICE.th.md)*

Step 2 of [CHAIN-SCAN-AIRDROP.md](CHAIN-SCAN-AIRDROP.md), as the owner set it on 2026-12-16. This is a public
service: any project can airdrop its own coin to many wallets. The owner's decisions:

1. **Free.** There is no fee and no sign-up. Users pay only the gas of their own transactions.
2. **The creator hosts the list.** The creator publishes the list file. The page checks the file against the contract
   before it uses it.
3. **Every chain.** The same contracts are at the same address on every EVM chain, and anyone can put them on a new one.

Page: `app.sawasdeecoin.com/airdrop-service.html`. In the hub it is the **Airdrop** tab (แจกเหรียญ), in 8
languages. Its **Find wallets** mode builds the list from public chain data with Neuro's bot filter:
[WALLET-FINDER.md](WALLET-FINDER.md).

## Two ways to airdrop

| | Claim campaign (default) | Send now |
|---|---|---|
| Contract | `AirdropFactory` → one `AirdropCampaign` per airdrop | `Multisend` |
| Who pays gas | the creator once; each recipient pays for their own claim | the creator pays for everything |
| Size | up to 50,000 wallets per list file (the contract has no limit) | 500 wallets per transaction |
| Leftovers | after the end date, they go back to the creator only | nothing is left over |
| Good for | large lists, recipients who must act | small lists, people who should just receive coins |

```
creator: coin ─▶ Neuro check ─▶ list (address, amount) ─▶ list file published (https:// or ipfs://)
         ─▶ link checked here ─▶ approve the exact total (tokens) ─▶ create: the campaign is funded in the same tx
recipient: campaign link ─▶ chain read (isCampaign, info) ─▶ list downloaded, tree rebuilt, root/total/count compared
         ─▶ proof made in the browser ─▶ claim (gas only, never an approval)
```

## The contracts (`zetaphy-create/contracts/portable/`)

- **`AirdropCampaign`.** It holds one coin: the chain's native coin or an ERC-20. It also holds the Merkle root of
  the list. The leaf and the tree are the same as `ZtphyMerkleDistributor`'s:
  - leaf = `keccak256(bytes.concat(keccak256(abi.encode(index, account, amount))))`
  - each inner node is the keccak256 of the sorted pair of its children
  - an index is a wallet's position after the list is sorted by lower-case address

  The rules:
  - Each index can be paid once.
  - Anyone can send a claim, but the coins go only to the account in the leaf.
  - Claims are open from `claimStart` to `claimDeadline`.
  - After the deadline, anyone can call `sweep`. What is left goes to `creator` and nowhere else.
  - The creator can `abort` only while nobody has claimed yet, for example after a mistake in the list. Everything can
    then be swept back at once.
  - Nobody can change the list, the dates or who receives the leftovers.
  - There is no admin and no upgrade.
- **`AirdropFactory`.** It checks the settings and creates the campaign. It funds the campaign in the same transaction:
  - With the native coin, `msg.value` must equal the total.
  - With an ERC-20, the factory pulls the total from the creator. It then requires the campaign's balance to equal the
    total. This rejects tokens that charge a fee on transfer.

  Limits:
  - The claim window is 1 to 730 days long.
  - The window starts within 90 days.
  - The list link is `https://` or `ipfs://`, printable ASCII without quotes or spaces, at most 256 bytes.

  The factory records every campaign (`isCampaign`, `campaignsOf`). It has no owner and takes no fee.
- **`Multisend`.** `sendNative` splits exactly the value sent. `sendToken` moves each amount straight from the caller
  to the recipient. The contract never holds anything, and a call either fully succeeds or does nothing.

ERC-20 calls accept tokens that return nothing, such as USDT, but never an address without code.

### Same address on every chain

The contracts are compiled for the `paris` EVM, which has no `PUSH0`, so they also run on older chains. They have no
constructor arguments. They are deployed through the standard deterministic deployer
`0x4e59b44847b379578588920cA78FbF26c0B4956C` with salt 0, so the addresses depend only on the code:

| Contract | Address | Runtime code hash |
|---|---|---|
| AirdropFactory | `0x627d17CF5c98A9cfa445E4A927fA2Dd6758Ec296` | `0xce2fc0f5…3fac4b` |
| Multisend | `0xf5Eb6438ef610C0f929574f935e2fd24AADa81a7` | `0x312beb8f…84ae25` |

The full values are in `zetaphy-create/deployments/airdrop-service.json`. On every chain, the page reads the code at
these addresses and compares its hash with these values. "On this chain" therefore means the code was checked, not
only that a list says so. A chain without the deterministic deployer cannot have these addresses, and the deploy
script says so.

### Where it is live

Deployed and checked (code on chain = the committed artifact), 2026-12-17:

| Chain | AirdropFactory tx | Multisend tx |
|---|---|---|
| ZETAPHY (3659) | `0x27dabf01…86da` (block 579890) | `0x78239083…bf3b` (block 579891) |
| BNB Chain (56) | `0x5b9f6f91…129a` (block 139839190) | `0x1fee1205…b9e9` (block 139839202) |
| Base (8453) | `0x821e8489…fc82` (block 71524332) | `0xf1275a2c…53fd` (block 71524345) |
| Arbitrum One (42161) | `0x2eacdb07…c6c3` (block 534104431) | `0x885749ba…e208` (block 534104446) |

Ethereum, Optimism, Polygon and Avalanche: not yet (the deployer needs gas there). Full transaction hashes
are in `zetaphy-create/deployments/airdrop-service.json`.

## Safety in the page

- **Neuro checks the token** before a campaign or a send is made:
  - A **high** risk blocks it. Examples: cannot be sold in a simulation, a seize or blacklist trap, a name that
    imitates a known token, a link in the name, self-destruct.
  - A **medium** risk must be read and acknowledged first.
  - An address without code is refused.

  Neuro reads with its own endpoints on the chains it knows, and otherwise with the chain's RPC. The recipient's page
  shows Neuro's reading of the token too.
- **Nothing from the creator is shown.** The claim page shows only numbers from the chain, the token's symbol (control
  and direction characters removed) and Neuro's reading. The creator's link is used only to download the list. It is
  never shown as a link.
- **The list is checked.** The downloaded list must have exactly the canonical format. The page rebuilds the tree from
  it, and the root, total and count must equal the campaign's on chain. Otherwise nothing can be claimed.
- **A claim never asks for an approval.** The page says so to the recipient. A token is approved only when the
  creator creates a campaign or sends now, and only for the exact total.
- Every transaction is simulated with `eth_call` before the wallet is asked. Nothing is sent from the wrong chain.

## Tests

- `zetaphy-create/test/airdrop-service.test.js` runs the real contracts in an in-memory EVM, together with the hub's
  own list code. It covers:
  - native and ERC-20 campaigns, including a token that returns nothing
  - fee-on-transfer tokens refused, and a missing approval
  - the claim window, double claims and wrong proofs
  - abort rules, and sweep only to the creator
  - a contract recipient that tries to claim again while being paid (re-entry)
  - every factory limit and list-URL rule
  - multisend: native and tokens, all or nothing, its limits
  - a 777-wallet list whose proofs pass on chain
  - the CREATE2 addresses, and that there is no `PUSH0` opcode
- `zetaphy-hub/test/airdrop-service.test.mjs` checks the list rules, the tree, the list file, the ABI encodings
  against ethers, the receipt parsing, links, the URL rule, Neuro's gate and the 8 languages.
- `zetaphy-hub/test/airdrop-service.e2e.mjs` runs the page in Chromium with the site's CSP, against the real
  contracts placed at their common addresses through the deterministic deployer. It covers:
  - create a token campaign: approve and create
  - claim from the link
  - a changed list file is refused
  - something that is not a campaign is refused
  - send now
  - my campaigns: no cancel once claims started; return the rest after the end
  - Thai, and a phone screen

## Deploying to a chain (the owner, or anyone)

Run these on the Oracle Cloud Shell, with the deployer keystore. One chain at a time, for example BNB Chain:

```
node scripts/deploy-airdrop.js plan --rpc https://bsc-dataseed.bnbchain.org     # [อ่าน] what is there, gas
read -rs PW; export PW                                                           # its own step
node scripts/deploy-airdrop.js send --rpc https://bsc-dataseed.bnbchain.org; unset PW   # [เปลี่ยนเชน]
```

`send` deploys only what is missing. It checks that the code on chain is the committed artifact's, and records the
chain in `deployments/airdrop-service.json`. Gas is paid on each chain by whoever deploys.

## Honest status

- The contracts are open source and tested. They are **not audited by an outside firm**.
- ZETAPHY runs with one validator.
- Until the contracts are deployed on a chain, the page says the service is not there yet.
- A list file must stay online for recipients to claim. If the creator takes it down, claims cannot be made from the
  page until it is back. The coins stay in the campaign and go back to the creator after the end date.
