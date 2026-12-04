**English** | [ภาษาไทย](KEY-WATCH.th.md)

# Key watch: notice a stolen key while there is still time to veto

> **Testnet shut down 2026-11-14.** ZETAPHY mainnet (`zetaphy_3659-1`, chain 3659) is the only network; where this page says testnet, it describes the retired testnet (or a devnet). See the [mainnet notice](ZETAPHY-MAINNET-NOTICE.md).

Every admin action on ZETAPHY waits in a timelock (48 h), and every bridge release waits a delay a guardian can veto.
That only protects us if someone **notices** in time. Key watch is a free, read-only watcher that turns the first sign of a
stolen key into a GitHub issue, so GitHub emails and app-notifies the owner within about 15 minutes.

- Workflow: [`.github/workflows/key-watch.yml`](../.github/workflows/key-watch.yml), every 15 minutes (and by hand: Actions → key-watch → Run workflow)
- Script: [`zetaphy-network/scripts/key-watch.js`](../zetaphy-network/scripts/key-watch.js)
- Watch list (mainnet): [`zetaphy-network/key-watch-mainnet.json`](../zetaphy-network/key-watch-mainnet.json): ZETAPHY mainnet, BNB Smart Chain and Base
- Saphan bridge checks: [`zetaphy-network/src/saphanwatch.js`](../zetaphy-network/src/saphanwatch.js); the guardians' emergency tool: [`zetaphy-network/scripts/saphan-guard.js`](../zetaphy-network/scripts/saphan-guard.js)
- The retired testnet's list: [`zetaphy-network/key-watch.json`](../zetaphy-network/key-watch.json) (no longer run)
- Tests: `cd zetaphy-network && node --test test/keywatch.test.js test/keywatch-mainnet.test.js`

Free: public RPCs only, no secrets, no paid service. The only token is the workflow's built-in `GITHUB_TOKEN` with
`issues: write`.

## Mainnet (since 2026-11-19)

The workflow runs `key-watch.js --config zetaphy-network/key-watch-mainnet.json`. It watches:

| chain | watched |
|---|---|
| ZETAPHY mainnet | the ZetaphyTimelock, the guardian multisig, both Saphan vaults (BSC, Base), the Hyperlane Mailbox, the bridge validator key, every contract in `zetaphy-launch/state/3659.contracts.json`; new gov proposals (Cosmos REST) |
| BNB Smart Chain, Base | ZTPHY (the synthetic), the route's multisig and timelock, our ISM, the liquidity Safe |
| every chain | the deployer, guardians A, B and C, the Safe owner: any transaction they sign |

On top of the events, every run checks each Saphan route (`saphan` in the config, `src/saphanwatch.js`):

| check | severity | what it means |
|---|---|---|
| backing | CRITICAL | ZTPHY's supply on BSC/Base is above what its vault on ZETAPHY holds locked: unbacked coins exist |
| forged mint / forged release | CRITICAL | a payout is queued with no matching `Sent` on the other chain: a forged message is waiting out its delay (1 h for mints, 6 h for releases) |
| stalled | CRITICAL | ZETAPHY's newest block is older than 15 minutes |
| Neuro-flagged | CRITICAL | the sender or receiver of a queued payout is held in Neuro's ThreatRegistry (a drainer, phishing contract, stolen-funds wallet): veto it before it is ready |
| large | warning | one queued transfer of 25 % of the daily limit or more (it does match its source) |
| near limit | warning | 80 % of a side's daily limit is used today |
| relayer gas | warning | the relayer is under its floor on a chain: messages stop being delivered |
| unusual size | warning | **learned**: a transfer 10 x the median of the last 20+ on that side (and at least 1 % of the daily limit) |
| unusual rate | warning | **learned**: a run with far more transfers than usual (mean + 4 σ over 20+ runs, at least 5) |

Every CRITICAL Saphan alert ends with the exact guardian commands to paste (veto on the right chain, then pause both
ends): no one has to compose a command during an incident.

**New gov proposals are explained** (`src/govexplain.js`): the alert lists every call the proposal schedules in the
timelock, by function name, arguments and contract (its watch-list label), with why it matters (a new ISM, a role, an
owner or a guardian = CRITICAL; an unpause, a limit, a coin transfer, a reporter = HIGH; a function no contract in this
repository has = HIGH). A CRITICAL one makes the whole alert critical, titled "CHANGES WHO CONTROLS FUNDS OR RULES",
while the vote is still open.

`test/keywatch-mainnet.test.js` fails if a committed address (launch file, Saphan state) is missing from the watch list.

## What is watched

Chains: **ZETAPHY testnet** (77390, `https://rpc.sawasdeecoin.com`), **Sepolia**, **Base Sepolia**, **Arbitrum Sepolia**.
RPCs and explorers come from [`zetaphy-chain/hyperlane/saphan-chains.json`](../zetaphy-chain/hyperlane/saphan-chains.json)
(several RPCs per chain: the next one is tried when one fails).

| Who | Where | What raises an alert |
|---|---|---|
| Deployer `0x6af57fC3…2A245` | every chain | any new transaction (nonce goes up), a balance drop |
| ZETAPHY Hyperlane validator `0x80b654fd…5019Bc` | every chain | any new transaction, a balance drop |
| Guardian multisig owners `0xeBc7EAcf…99d1b`, `0x6138233a…3b5ec` | every chain | any new transaction, a balance drop |
| ZetaphyTimelock `0x731db924…90340` | ZETAPHY | `CallScheduled`, `CallExecuted`, `Cancelled`, `MinDelayChange`, `RoleGranted`, `RoleRevoked`, `RoleAdminChanged` |
| Guardian multisig `0x5bcC8290…17Eb5` | ZETAPHY | `Proposed`, `Confirmed`, `Executed` |
| BridgeGuard, BridgeAirlock, HyperlaneLane, NeuroLane | ZETAPHY | `Paused`/`Unpaused`, `Vetoed`, `Tripped`/`Untripped`, `GovernanceSet`, `GuardianSet`, `VetoerSet`, `MarkerSet`, `LaneSet`, `IsmSet`, `ThresholdSet`, `RouteSet`, limit and delay changes, balance drop |
| NeuroControl, ThreatRegistry, RewardVault, StableGateway, NeuroIdentity, ZetaphyOracle, PythRelay, DEX / DLMM factories, NFT marketplace | ZETAPHY | the same governance / guardian / pause events, `FeedPaused`, `CircuitBreakerTripped`, `OwnershipTransferred`, `Upgraded` |
| HyperlaneLockBox v1 `0xc0081832…b23c6` (closed route) | Sepolia | `Paused`/`Unpaused`, `ReleaseVetoed`, `VetoLifted`, `IsmSet`, `GuardianSet`, `DailyLimitSet`, …, balance drop |
| Saphan v2 routes (lockbox, its multisig and timelock; token vaults and synthetics) | each chain | added **automatically** from [`saphan-routes.json`](../zetaphy-chain/hyperlane/saphan-routes.json) once the saphan-route workflow deploys them; nothing is watched there before that |

Event names are exactly those in `zetaphy-network/contracts/*.sol` and OpenZeppelin 5.4 (TimelockController,
AccessControl, Ownable, Pausable). Ordinary traffic (bridge transfers, `Transfer`, `Poked`, …) is not alerted.

Severity: **CRITICAL** = a watched key signed a transaction, a timelock call was scheduled, a role, owner, governance,
guardian, lane or ISM changed, a veto was lifted. **HIGH** = pause/unpause, veto, executed/cancelled calls, limit changes,
balance drops, multisig proposals. **WARNING** = the watcher fell far behind and skipped blocks.

**Validators (optional).** With `"rest"` (the node's Cosmos REST, e.g. `https://rpc.sawasdeecoin.com/rest`) and
`"validators"` (`zetaphyvaloper1…`) set under `chains.zetaphy`, it also alerts when a validator is jailed or its bonded
status changes, and on every new gov proposal. That matters: on ZETAPHY the timelock's proposer is the **gov module**, and
a gov proposal's `MsgEVMCall` logs are not visible through `eth_getLogs`, so a new proposal is the earliest sign.

**ZETAPHY is paused until 1 Nov 2026.** `quietUntil` keeps the watcher silent about it until then; after that, an
unreachable chain gives one notice a day at most (see below).

## How alerts reach you

- All alerts of a run go into **one open issue labelled `security-alert`**: a comment on it, or a new issue if none is
  open. GitHub notifies the owner (email / app; check *Settings → Notifications → Participating and @mentions /
  Watching* and that you watch this repository).
- Each alert carries a hidden marker (`<!-- key-watch:… -->`), so the same event is never posted twice, even if the
  saved state is lost. Close the issue once handled; the next alert opens a new one.
- Each alert has explorer links (address, tx, block), who sent the transaction, the decoded arguments and, for
  `CallScheduled`, **the time it becomes executable**: your deadline.
- A chain no RPC answers for over an hour gets **at most one comment a day** in a separate issue labelled
  `key-watch-health` ("key-watch can't reach X").
- First run (or after the cache is evicted): a baseline is taken, nothing is alerted. Start with a look back:
  *Run workflow* with `lookback` = blocks to rescan.

The state (last block, nonces, balances, what was reported) lives in the Actions cache (`key-watch-state-*`). It is
saved only after a successful run: if posting the alert failed, the next run finds the same alerts again.

> Note: if this repository is public, these issues are public. They only contain public chain data about addresses
> that are already committed here.

## Adding or changing what is watched

Edit [`zetaphy-network/key-watch.json`](../zetaphy-network/key-watch.json) in a pull request:

```json
{ "address": "0x…", "label": "what it is", "kind": "eoa" }
```

- `everyChain`: keys watched on every chain (deployer, validator, multisig owners).
- `chains.<name>.watch`: one chain only. `kind`: `eoa` (nonce + balance), `timelock`, `multisig`, `bridge`, `contract`
  (events + balance).
- **Planned transactions** from a watched key (a deploy, a multisig confirmation): set `"expectNonceUpTo": N` on that
  entry first (the nonce the key will reach), or `"allowOutgoing": true` for a key that sends routinely (then only balance
  drops alert). Better: keep them alerting and just acknowledge the alert in the issue.
- A new chain: add it to `saphan-chains.json` (RPC, explorer) and an entry under `chains` here.
- Thresholds in `defaults`: `balanceDropPct` (10), `balanceDropMin` (0.05 native coin), `confirmations`, `logChunk`,
  `maxBlocksPerRun`, `rpcDownNoticeHours` (24), `rpcDownGraceMinutes` (60).
- Check locally (read-only, prints instead of posting): `cd zetaphy-network && node scripts/key-watch.js --dry-run`.

## On the sentry (every 5 minutes)

GitHub runs the scheduled workflow only every few hours (seen on mainnet: 6–8 h between runs), too slow for the
bridge's 1-hour mint delay. [`zetaphy-network/scripts/key-watch-host.sh`](../zetaphy-network/scripts/key-watch-host.sh)
runs the same watch on the sentry every 5 minutes, in Docker (`node:20-bookworm-slim`), with its own state; the GitHub
workflow stays as the backup, and the markers in the issue keep the two from posting anything twice. Its only secret
is a fine-grained GitHub token limited to **Issues: Read and write** on this repository, typed into a hidden prompt
and kept root-only in `/etc/zetaphy-watch/env`.

```bash
sudo bash key-watch-host.sh install     # asks for the token, takes the baseline, starts the 5-minute timer
sudo bash key-watch-host.sh status      # the timer, the last run
sudo bash key-watch-host.sh uninstall   # removes it all (then delete the token on GitHub)
```

## Saphan: unbacked or forged

The alert names the route (`bsc` or `base`), the chain and, for a forged message, its id. Two guardians (papers A, B, C,
any two) act at once; no timelock applies to a pause or a veto. On Oracle Cloud Shell, in `~/zetaphy/zetaphy-network`
(`git pull` first), each guardian types their 24 words into `read -rs` (never on the command line):

```bash
# 1. veto the forged payout before its "ready at" (first guardian proposes, second confirms and it runs)
read -rs M; export M; node scripts/saphan-guard.js veto <id> --route bsc --chain dest; unset M      # forged mint (on BSC/Base)
read -rs M; export M; node scripts/saphan-guard.js confirm <n> --route bsc --chain dest; unset M
#    (a forged release: the same with --chain zetaphy)
# 2. pause both ends
read -rs M; export M; node scripts/saphan-guard.js pause --route bsc --chain dest; unset M
read -rs M; export M; node scripts/saphan-guard.js confirm <n> --route bsc --chain dest; unset M
read -rs M; export M; node scripts/saphan-guard.js pause --route bsc --chain zetaphy; unset M
read -rs M; export M; node scripts/saphan-guard.js confirm <n> --route bsc --chain zetaphy; unset M
node scripts/saphan-guard.js status --route bsc                                                      # both paused=true
```

Each guardian needs a little gas on that chain (BNB on BSC, ETH on Base, ZTPHY on ZETAPHY). The tool refuses words that
are not a guardian's, and refuses to confirm anything that is not exactly a pause or veto of that route's own contract.
Then stop the relayer (`sudo bash setup-agents-mainnet.sh stop` on the sentry), rotate the bridge validator key, and
find the message. Reopening is a 48 h timelock call on both ends, as at the opening.

**A guardian quantum-locked on ZETAPHY** (its account handed to an ML-DSA wallet) can no longer sign there with its
words. On `--chain zetaphy` it passes `--owner 0x<guardian>` instead of `M`: the tool runs the same checks, signs
nothing, and prints the multisig calls (propose, or confirm and execute) to send with that ML-DSA wallet, as
`node cli.js pq native call <multisig> <calldata> --gas 300000 --as 0x<guardian>` (with `ZETAPHY_HOME` set to that
wallet's seed folder), or on the wallet page: act as the guardian, then "Call a contract". `proposed --route bsc
--chain zetaphy` lists the open proposals and their numbers. On BSC and Base the same words still sign as above.

## When an alert fires

First: **was it you?** Planned deploys, a multisig confirmation you made, a timelock call the team proposed: reply in
the issue and close it. If not, assume the key is stolen and act in this order. Do not paste keys or seed phrases
anywhere (chat, issues, commits).

1. **Stop the money first (guardian, no delay).** Guardian actions only reduce risk, so they never wait:
   - pause the bridge: `zetaphy bridge pause` (BridgeGuard; airlock and lanes follow), the lockbox / token vault:
     `pause()` from its guardian multisig;
   - veto a queued release: `BridgeAirlock.veto(id, reason)`, `HyperlaneLockBoxV2.veto(id)`, `SaphanTokens.veto(id)` —
     the id is in the alert (`ReleaseQueued` / `Queued`) or on the explorer;
   - pause NeuroControl (`zetaphy neuro send pause`), a price feed (`zetaphy oracle pause <asset>`).
   On ZETAPHY the guardian is the multisig `0x5bcC8290…`: one owner proposes, the second confirms.
2. **Cancel the scheduled call before its ready time.** `zetaphy timelock status <id>` shows it;
   `zetaphy timelock cancel <id>` prints the call for whoever holds `CANCELLER_ROLE`: on ZETAPHY the gov module (a gov
   proposal: start it **at once**, voting takes time), on a source chain its SimpleMultisig. If cancelling cannot finish
   before the ready time, the pauses of step 1 still hold: only governance unpauses.
3. **Rotate the key.**
   - Deployer / any repository-secret key (`ZETAPHY_DEPLOYER_KEY`, `ZETAPHY_VALIDATOR_KEY`, monitor keys): make a new
     key offline, replace the repository secret, move what is left out of the old address. It should hold no roles (the
     launch handed everything to the timelock); check with `zetaphy timelock status`.
   - Hyperlane validator: new key → add it to `zetaphyValidators` in `saphan-chains.json`, then governance sets the new
     ISM on every lockbox / lane (the old key can sign false releases until then: keep the routes paused).
   - A multisig owner: the other owners pause; replace the owner through a new multisig + governance (SimpleMultisig
     owners are fixed); `GuardianSet` / timelock role changes then wait the delay.
4. **Write it down**: what happened, which keys, what was paused; then unpause through governance once safe.

## Limits

- Polling every 15 minutes (GitHub may delay scheduled runs by several minutes): a fast thief can move a hot key's
  balance before you read the email. The protection is the delays: timelock 48 h, bridge release delays. The watcher
  only makes sure you hear about it in time.
- A schedule runs on the default branch only; it starts once this workflow is merged there.
- Public RPCs limit `eth_getLogs`; ranges are scanned in chunks (`logChunk`). A failed chunk is retried next run.
- More than `maxLagBlocks` behind (e.g. after a long outage): it jumps ahead and posts a WARNING with the skipped range.
