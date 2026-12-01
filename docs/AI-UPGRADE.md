# Upgrading ZETAPHY's 35 AI features

Thai: [AI-UPGRADE.th.md](AI-UPGRADE.th.md)

Status on mainnet, from the addresses in `zetaphy-launch/state/3659.contracts.json`:

| Status | Count | Items |
|---|---|---|
| Works now | 28 | 1–3, 5–10, 14–30, 34, 35 |
| Chain level, switched on by a vote (2026-11-30) | 3 | 11 (proposal #7), 12 (#8), 31 (#9, #10) |
| Chain level, each account opts in | 2 | 13, 33 |
| Practice | 1 | 4 |
| Not deployed | 1 | 32 |

Every step below runs on Oracle Cloud Shell or on the validator, not on your own computer. Each proposal needs the
deposit (returned when it passes), the vote, and the timelock's 48 h.

## 1. Items 18 and 28: NeuroOracleSender (done)

Deployed on 2026-11-29 at `0xbf783121F375a27bB724f7D69CA2e58b14204f7A` (governance the timelock, no receiver yet).
The steps below are how it was done.

ZETAPHY mainnet's Hyperlane Mailbox is `0x9FC59F469454FD27813Da94DF5803D603340E91c`
(`zetaphy-chain/hyperlane/mainnet/registry/chains/zetaphy/addresses.yaml`). The new launch step `aioracle` adds
NeuroOracleSender to a mainnet that is already launched. Its governance is the timelock in the constructor, and it
has no receiver until a vote calls `setReceiver`.

1. [change a file] In `~/mainnet-deploy.json`, section `ai`: `"mailbox": "0x9FC59F469454FD27813Da94DF5803D603340E91c"`
2. [read] The dry run must show `deploy NeuroOracleSender(` and nothing else:
   ```bash
   node zetaphy-launch/launch.js --network mainnet --rpc "$RPC" --chain chain.json \
     --deploy-config ~/mainnet-deploy.json --keystore ~/zetaphy-deployer/<keystore file> --resume --dry-run
   ```
3. [change the chain] Send it (it asks the keystore passphrase):
   ```bash
   node zetaphy-launch/launch.js --network mainnet --rpc "$RPC" --chain chain.json \
     --deploy-config ~/mainnet-deploy.json --keystore ~/zetaphy-deployer/<keystore file> --resume --confirm-chain 3659
   ```
4. Commit the rewritten `zetaphy-launch/state/3659.contracts.json`. The AI map then shows items 18 and 28 as working.

The receivers on Base and BSC (the NeuroOracle mirror) are testnet tooling for now. Item 28 counts 0 chains until a
mainnet mirror exists.

## 2. Item 32, hack insurance: not on mainnet

HackInsurance says itself that it is an unaudited pool into which no real money may be put. The launch always skips
it, whatever the config says. An external audit (paid) comes first.

## 3. Item 4, zkML: stays practice

`zetaphy-neuro/ml/onchain/zk/**`, `ml/onchain/model*.json` and `contracts/NeuroScoreVerifier.sol` are frozen.
Item 3's scores (NeuroScore) work without the proof. The ceremony page (`ceremony.html`) stays open to contributors.

## 4. Items 11, 12, 31: switched on by a vote (done)

Proposals #7 (AI precompile model), #8 (immune settings), #9 and #10 (breaker on both Saphan vaults) passed on
2026-11-30, 100% yes. The breaker can pause a vault only as one of its guardians: proposal #11
(`zetaphy-chain/proposals/breaker-guardian.json`, the timelock schedules `setGuardian(BreakerAddress, true)` on both
vaults) is in its vote; after it passes and the 48 h delay, anyone executes the two operations
(`node zetaphy-network/scripts/breaker-guardian-proposal.js` prints the execute calldata;
`zetaphy timelock execute <id> --timelock 0x9fC29E85005e37b3C2e1CA31B3D89521A5C4f9cA …` sends it). The commands below
are how they were proposed.

On the validator (`sudo -iu zetaphy`). See the settings in force first: [read] `bash gov.sh security`

```bash
# item 11, AI precompile 0x…0902: Neuro's model in integer form (158 features, 160 trees)
node ~/zetaphy/zetaphy-chain/tools/gbdt-export.mjs > ~/model.hex     # [read] reads the model, changes nothing
bash gov.sh ai-model ~/model.hex

# item 12, chain immune system (the values docs/future/chain-protocol.md gives)
bash gov.sh immune '{"enabled":true,"enforce_bps":9000,"hold_bps":8000,"protect_bps":7000}'

# item 31, bridge breaker: watch Saphan's ZetaphyTokenVault (Base route), event Paid (coins leaving the vault)
bash gov.sh breaker '{"bridge":"0x022Ea911906e325caDe7cAA53DCFd5402738410d","topic":"0x606160394df2742a67735645b7e783304d61d2dbc5b550e8c6acfaf27b6291d7","recipient_topic":2,"amount_word":0,"min_volume":"1000000000000000000000","vol_mult_bps":50000,"new_ratio_bps":5000,"baseline_shift":7,"enabled":true}'
#   BSC route: again with "bridge":"0xFA8F7a89A1f870bDFC03740FbF687e931B0b384A" (up to 4 watched)
bash gov.sh vote <id> yes                                              # after each proposal
```

Items 13 (protected accounts) and 33 (anomaly hold) need no vote. Each account turns them on itself at precompile
`0x…0904` (the hub's "Security" tab).

## 5. Next steps for the 26 that work

- **Real use:** the contracts closed at launch (FederatedRounds, UsefulWork, BugBounty) open by a vote through the timelock:
  `node zetaphy-network/cli.js timelock schedule --to <contract> --sig "setPaused(bool)" --args false --proposal-out p.json`,
  then `bash gov.sh propose-file p.json`. UsefulIssuance gets coins only once a vote gives it a RewardVault share (`setBuckets`).
- **Quantum-safe:** every AI role is already the timelock's. When a vote appoints a feeder, poster or committee, make it a
  PQ account (`zetaphy pq native`), not an EOA. A quantum-locked operator votes with `zetaphy pq native vote <id> yes --as <operator>`.
- **New models:** through ModelEpochs (item 35, `0x76D40c327d6F13387feF29bf5fF754Ba9110079C`) after proposal #6 is executed;
  the chain reads it after `bash gov.sh model-epochs 0x76D40c327d6F13387feF29bf5fF754Ba9110079C`.
