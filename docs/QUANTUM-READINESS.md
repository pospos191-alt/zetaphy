# Quantum readiness: from 55 to 100

ZETAPHY measures how ready it is for a quantum computer with one number: the readiness score of the exposure
inventory (`zetaphy-network/src/qsafe/inventory.js`, `zetaphy qsafe inventory`). Today it is **55 / 100**.

The score is honest on purpose. Each of the 27 rows has a status that a test checks against the code
(`pq` 1, `hybrid` 0.8, `partial` 0.4, `classical` 0), weighted by what an attacker would gain on Q-day
(critical 5, high 3, medium 2, low 1). A row only moves when the thing it describes has really changed.
Nobody can reach 100 today: several rows depend on other chains, browsers, MetaMask or CometBFT.

## What is already post-quantum

- Native ML-DSA-44 accounts (`zetaphy pq native`), the web wallet, the Snap, PQ settlement, keys at rest, attestations
- Every block vote carries an ML-DSA-44 signature, and every block is certified (`hybrid`)
- Release integrity: setup scripts are pinned by SHA-256 (`hybrid`)
- The mainnet validator's operator account is quantum-locked to an ML-DSA-44 account (2026-12-03, `hybrid`: a validator that joins later must lock its own)
- Offline trading: ZetaphyPQCheques and ZetaphyPQOfflineOrders are on mainnet and the hub's Offline tab uses them, ML-DSA-44 checked by the precompile, no ecrecover (2026-12-03, `hybrid`: EIP-2612 permits still use ecrecover)

## What moves the score, and who does it

Points are what the row costs today (out of 100).

### The operator and the team (no new code needed)

| Row | Points | What to do |
|---|---|---|
| governance-signers | 3.8 | Replace every EOA owner of the timelock and multisigs with a native PQ account or a QuantumWallet |
| oracles | 2.3 | Make every ZetaphyPythRelay relayer a PQ account (`setRelayer`), then remove the EOAs (`zetaphy oracle … --pq`) |
| hyperlane-ism | 3.8 | Put the vaults on ZETAPHY behind `PQAndIsm` (ECDSA **and** a native ML-DSA approver): [SAPHAN-PQ-INBOUND.md](SAPHAN-PQ-INBOUND.md) |
| p2p-transport | 1.5 | Run `zetaphy-chain/wireguard/pq-link.sh` on every validator–sentry pair |
| double-sign-evidence | 2.3 | Vote `gov.sh pq-evidence on` together with the Q-day proposal |
| frost-cosign | 1.5 | Committees register ML-DSA keys; wallets set `pqOnly` |

Done together, these take the score to about **70**.

### Code still to write

| Row | Points | Work |
|---|---|---|
| ibc-relayer | 2.5 | Build MsgUpdateClient / MsgRecvPacket for a native PQ account (`pqsubmit.js` already signs, sequences and retries), then test it on chain |
| hyperlane-relayer | 0.8 | Feed the agent's messages into `zetaphy bridge deliver` (ML-DSA delivery) and retire its ZETAPHY EOA |
| mempool-privacy | 1.3 | The ML-KEM encrypted mempool |
| zk-groth16 | 2.5 | STARK (hash-based) proofs in place of Groth16 |

### Outside ZETAPHY (we can only wait or ask)

| Row | Points | Waiting on |
|---|---|---|
| ibc-light-clients | 3.8 | Other chains running a light client that checks ZETAPHY's ML-DSA certificates |
| remote-chain-custody | 3.8 | Ethereum / BNB / Base themselves |
| evm-accounts | 3.8 | Every holder locking or pre-committing their account, then the Q-day vote |
| injected-wallets | 2.3 | MetaMask allowlisting the ZETAPHY Snap |
| passkeys-p256 | 2.5 | Post-quantum WebAuthn (FIDO) |
| tls | 1.5 | Wallets and browsers shipping ML-KEM, and PQ certificates in the Web PKI |
| consensus-votes, validator-remote-signer | 2.8 | Native ML-DSA consensus keys in CometBFT |
| release-integrity | 0.8 | SLH-DSA signing tools for releases |

## Quantum-locking the validator operator

Run on the machine that will hold the controller (Oracle Cloud Shell, not your own computer). The passphrase
is typed only into `read -rs`; nothing is pasted anywhere.

1. Create the controller (an ML-DSA-44 account), sealed with a passphrase:
   ```
   read -rs ZETAPHY_PASSPHRASE; export ZETAPHY_PASSPHRASE
   export ZETAPHY_RPC=https://129-221-199-191.sslip.io ZETAPHY_CHAIN_ID=zetaphy_3659-1
   node cli.js pq native
   ```
2. Back up `~/.zetaphy/pq.seed.json` and the passphrase on paper, in two places. Lose them and the operator account is lost.
3. Send the controller a little ZTPHY, then let it send one tx (the chain only accepts a controller that has sent a tx).
4. On the validator: `gov.sh quantum-lock <controller zetaphy1…>`. This is permanent.

After the lock, vote from the controller's machine:

```
zetaphy pq native vote <proposal id> yes --as <operator 0x… or zetaphy1…>
```

The vote goes through the gov precompile `0x…0805` with `as_owner` = the operator, so it counts as the
operator's vote (and its stake). `gov.sh vote` with the old key is refused from then on. Proposals and unjail work the same way:

```
zetaphy pq native propose <proposal.json | https URL> --as <operator>   # gov precompile submitProposal; deposit from the file or --deposit
zetaphy pq native unjail --as <operator>                                # slashing precompile 0x…0806
```
