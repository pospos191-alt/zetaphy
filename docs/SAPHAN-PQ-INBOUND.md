**English** | [ภาษาไทย](SAPHAN-PQ-INBOUND.th.md)

# Saphan PQ inbound: ECDSA AND ML-DSA for ZTPHY coming back into ZETAPHY

## Status (2026-12-12)

**On for both vaults on mainnet.** Proposal #12 passed and was executed on 2026-12-12:

| Route | Vault ISM now | Execute tx (ZETAPHY) |
|---|---|---|
| BNB Chain | `PQAndIsm` `0x942B4Ec193834fE387fB763956eD884b5702a8aD` | `0x17dbd85ec4217454174b8a85cea9cf910674f9cc52cd737414e82f0638a04f03` |
| Base | `PQAndIsm` `0xCE667720f198dBEE3d36C29609BE1EBF27A39f18` | `0xa34a748d669a1fd43217815fc673d876f97671449816064df68427a0150946cf` |

`node scripts/pq-inbound-ism.js status` reads both back as `PQAndIsm: ECDSA AND ML-DSA`, operation Done. From now on a
transfer into ZETAPHY waits until the PQ approver (one ML-DSA account, threshold 1) has approved it. Not audited
externally; ZETAPHY has one validator.

When ZTPHY comes back from BSC or Base, the ZetaphyTokenVault on ZETAPHY releases it if Hyperlane's validators signed
the message. Those signatures are **ECDSA (secp256k1)**, which a quantum computer could forge, and a forged
checkpoint would release real ZTPHY from the vault.

This change puts each vault behind **`PQAndIsm`**, a 2-of-2 check. A message is released only if **both** pass:

1. **Classical:** the vault's current ISM, unchanged. That is Hyperlane's ECDSA validators, 3 of 5.
2. **Post-quantum:** `PQApprovalIsm`, which holds approvals from a **native ML-DSA-44 account** (the PQ approver).
   The approver sends `approve(messageId)` as a MsgEVMCall. The chain checks that transaction's ML-DSA signature
   itself, so no ECDSA key can approve anything.

So a forged ECDSA checkpoint alone releases nothing, and neither does a forged approval alone.

| | |
|---|---|
| Contracts | [`PQAndIsm.sol`](../zetaphy-network/contracts/PQAndIsm.sol), [`PQApprovalIsm.sol`](../zetaphy-network/contracts/PQApprovalIsm.sol) |
| The approver | [`scripts/pq-approver.js`](../zetaphy-network/scripts/pq-approver.js) ([`src/pqapprover.js`](../zetaphy-network/src/pqapprover.js)), run by [`neuro-validator-host.sh`](../zetaphy-network/scripts/neuro-validator-host.sh) on the Neuro validator's VM |
| Deploy and proposal | [`scripts/pq-inbound-ism.js`](../zetaphy-network/scripts/pq-inbound-ism.js) |
| Tests | `cd zetaphy-network && node --test test/pqapproval-ism.test.js` |

## What the approver approves

It reads every Mailbox `Dispatch` from our synthetic on BSC and Base to ZETAPHY. It reads only up to the finalized
block (BSC), or up to 10 blocks behind the head (Base). It approves a message id **only if** all of these hold:

1. The message is Hyperlane version 3 and comes from that route's domain and **our synthetic**.
2. It goes to ZETAPHY's domain (3659) and **that route's vault**.
3. The body names the same synthetic, its chain, ZETAPHY, the vault and the vault's origin token (ZTPHY).
4. The synthetic emitted `Sent(nonce, sender, to, amount, messageId)` in the same transaction, and that event agrees
   with the body.
5. The amount is within the route's daily release limit, and is not zero.
6. **Neuro:** the ThreatRegistry holds neither the sender nor the receiver. A held message is not refused for good.
   It waits, is re-checked on every pass, and is approved once the hold is lifted.

Hyperlane's relayer delivers exactly as before. A message that is not approved yet fails `verify`, and the relayer
retries it later.

## Limits (read before relying on it)

- **One approver (threshold 1) means the approver going down stops BSC/Base → ZETAPHY releases.** Nothing is lost:
  messages wait, and the relayer retries. systemd restarts the service. Governance can add approvers (`setApprovers`,
  through the timelock).
- **Its view of ZETAPHY comes from the sentry's RPC.** Its view of BSC and Base comes from public RPCs. This is the
  same limit as the Neuro validator.
- **The PQAndIsm keeps the vault's ISM as it is today.** Changing either half later means deploying a new PQAndIsm and
  a new 48-hour proposal.
- **If inbound ever stalls for a reason the approver cannot fix,** the guardians can pause the vault, and governance
  can point it back at the old ISM. That old ISM is printed by `status` and kept in `~/pq-inbound.json` as
  `classical`.

## Setting it up

Run steps 1 to 3 on the Neuro validator's VM, steps 4 to 6 on Oracle Cloud Shell in `~/zetaphy/zetaphy-network`, and
the vote on the validator.

### 1. The approver's key, on the VM [เปลี่ยนการตั้งค่า]

```bash
curl -fsSL https://raw.githubusercontent.com/pospos191-alt/zetaphy/main/zetaphy-network/scripts/neuro-validator-host.sh -o h.sh && sudo bash h.sh update && sudo bash h.sh approver-key
```

This makes `/etc/pq-approver/pq.seed` once, with mode 0600; the seed never leaves the VM. It prints the approver's
`0x…` and `zetaphy1…` addresses.

### 2. Fund and activate it [เปลี่ยนเชน]

1. Send the approver 1 ZTPHY on ZETAPHY. That covers gas for a few thousand approvals.
2. On the VM, run `sudo bash h.sh approver-activate`. This sends one zero-value transaction to itself, which puts its
   ML-DSA-44 key on chain.

### 3. Deploy the contracts [เปลี่ยนเชน]

On Cloud Shell. The deployer pays the gas.

```bash
node scripts/pq-inbound-ism.js plan --approver 0xAPPROVER
read -rs M; export M; node scripts/pq-inbound-ism.js deploy --approver 0xAPPROVER --send yes; unset M
```

`deploy` refuses if the approver is not a native ML-DSA account. It reads every contract back, and writes the
addresses to `~/pq-inbound.json`.

### 4. Start the approver [เปลี่ยนการตั้งค่า]

On the VM, use the PQApprovalIsm address that `deploy` printed:

```bash
sudo bash h.sh approver-install 0xPQAPPROVALISM
sudo bash h.sh approver-status
```

Let it run until the vote ends. It already approves every message as it comes; the vault ignores those approvals
until the switch.

### 5. The proposal and the vote [เปลี่ยนเชน]

```bash
node scripts/pq-inbound-ism.js proposal --out ../zetaphy-chain/proposals/pq-inbound-ism.json
```

Then, on the validator: `bash ~/gov.sh propose-file <the file or its raw GitHub URL>`, then
`bash ~/gov.sh vote <id> yes`. When the vote passes, the timelock schedules both `setInterchainSecurityModule` calls
with the 48-hour delay. Key watch reports the schedule as CRITICAL ("the ISM … changed"), which is expected.

### 6. Execute, 48 hours later [เปลี่ยนเชน]

**Before the execute**, check that `approver-status` shows approvals of recent transfers, and that
`node scripts/pq-inbound-ism.js status` shows both operations as Ready. Then:

```bash
read -rs M; export M; node scripts/pq-inbound-ism.js execute --send yes; unset M
node scripts/pq-inbound-ism.js status
```

`status` should say `PQAndIsm: ECDSA AND ML-DSA` for both vaults. Then send a small transfer from BSC back to
ZETAPHY and watch it arrive.
