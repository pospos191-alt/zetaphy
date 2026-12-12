# Saphan guard: four new safety tools (items 8–11)

**Status: testnet code only. Not deployed. Not audited. One validator.** Nothing here is live on mainnet.

We searched for bridges that already do these things (December 2026) and found none in production. That does not
prove nobody has built them. Treat "new" as "we did not find it", not as a guarantee.

| # | Contract | What it does in one line |
|---|---|---|
| 8 | `SaphanPanic` | One panic message, signed ahead of time with a quantum-safe key, stops your accounts on every chain at once |
| 9 | `SaphanPreflight` | A cross-chain call runs only after independent simulators agree what it will do |
| 10 | `SaphanImmune` | A "fingerprint" of a hack on another bridge holds matching transfers here |
| 11 | `SaphanPassportToken` | Your safety rules (daily limit, delay, recall) travel with the token to other chains |

Code: `zetaphy-network/contracts/Saphan{Panic,Preflight,Immune,Passport}.sol`, JS helpers in
`zetaphy-network/src/saphanguard.js`, tests in `zetaphy-network/test/saphanguard.test.js`.

---

## 8. Panic message: one message, every chain

**The problem.** You use one wallet key to control your Saphan accounts on many chains. If the key is stolen, you
must race the thief on every chain.

**How it works.**
1. Make one `SaphanPanic` on ZETAPHY. It owns your SaphanAccounts. Your SaphanAccount on every chain only obeys
   its owner's calls from ZETAPHY (see `SaphanAccounts.sol`), so it obeys only this contract.
2. Two keys:
   - an everyday **operator** wallet (normal ECDSA), and
   - an **ML-DSA-44** key (FIPS 204, quantum-safe), kept offline.
3. Sign the panic message once with the ML-DSA key. It has no time and no number in it, so you can print it as text
   or a QR code and keep it (`encodePanic` gives `ZPANIC1:…`).
4. If the operator key is stolen, **anyone** can send the panic message (a friend, a watcher, you from any wallet).
   The operator is removed. No new call can reach any of your accounts on any chain.
5. After that, only the ML-DSA key can move anything:
   - `recover`: for example, sweep each remote account to your safe address.
   - `rescue` (anyone): sends what the contract itself holds to the safe address.
   - `rearm`: gives control to a new operator wallet.

**Limits (honest).**
- Calls the operator sent **before** the panic are already on their way. They still arrive after the route's delay.
- It protects only accounts this contract owns.
- The operator key is ECDSA. That is why it is the one you can cut off.

## 9. Pre-flight: simulate before it lands

**The problem.** Bridges check that a message is real. They do not check what it will **do** when it lands. Many
hacks were "real" messages that did harmful things.

**How it works.**
1. The Saphan Gateway delivers the call to `SaphanPreflight`. The call and its ETH wait.
2. Each simulator (Neuro runners with separate keys) dry-runs it with `simulate()`. This is an `eth_call` that
   always reverts with the outcome, so nothing changes.
3. Each simulator judges the outcome with its policy (`judge` in `saphanguard.js`): did every call succeed, does it
   spend more ETH than it brought, does it call only allowed targets. Then it signs a verdict on the exact calls.
4. The result:
   - **k "safe" verdicts** → `execute`. The same calls run. The contract enforces on-chain the ETH cap the
     simulators saw. All or nothing. The rest goes back.
   - **k "unsafe" verdicts** → `reject`. Nothing runs. The ETH goes back.
   - **No quorum before the timeout** → `refund` (anyone). Nothing runs. The ETH goes back.
5. "Goes back" means the ETH is owed to the refund address, which takes it with `withdraw`. So a refund address
   that refuses ETH cannot block an item.

**Limits (honest).**
- The chain state can change between the dry run and the real run. The on-chain ETH cap still holds.
- Simulators are a k-of-n trust assumption, not a proof.
- Calls run from the contract. It must hold nothing between items.

## 10. Immune bridge: learn from other bridges' hacks

**The problem.** When one bridge is hacked, copycats often hit others with the same contract or the same address
within hours.

**How it works.**
- `ThreatRegistry` / `ImmuneRegistry` already say **who** is bad. `SaphanImmune` says what a hack **looks like**.
- A fingerprint is an AND of transfer features:
  - the source chain or contract
  - the sender
  - the receiver
  - the receiver's **code hash** (attack contracts are often redeployed unchanged)
  - an amount floor
- `fingerprintFromExploit` builds one from a hack seen elsewhere.
- When k of n reporters sign it, it is active at once, for at most 3 days.
- Anyone can then `screen` a transfer waiting in the airlock's quarantine. If it matches, the transfer is **held**.
  This contract is the airlock's challenger, so it can only delay. It cannot release, veto, mint or move funds.
- The hold ends when no active fingerprint matches any more (it expired, or governance revoked it). Then anyone can
  `clear` it. Meanwhile the airlock's vetoers decide.

**Limits (honest).**
- It catches repeats and copycats, not a brand-new attack.
- Reporters are a trust assumption. MAX_TTL and governance revoke bound the damage.
- The airlock has **one** challenger slot: this contract, SaphanChallenges, or a router in front of both.

## 11. Safety passport: your rules travel with the token

**The problem.** Wallet limits and recall rules (where they exist) stay on one chain. Bridge the token, and the
protection is gone.

**How it works.**
- A holder sets a policy:
  - a **daily limit**
  - a **delay**
  - a **recaller**
- Sends within the day's limit go at once. A send over the limit waits for the delay, and the recaller can pull it
  back meanwhile. After that, anyone completes it.
- Tightening a policy is immediate. Loosening waits for the delay, and the recaller can cancel it. So a thief with
  your key cannot just switch the policy off.
- **The new part:** the policy goes **in the bridge message**.
  - `bridgeBurn` counts against today's limit, so bridging is not a way around it.
  - When you bridge to your own address, `bridgeBurn` returns your policy.
  - `bridgeMint` on the other chain applies it there. It only ever tightens a policy already set.
- The recaller can be your SaphanAccount, which has the same address on every chain. It can be controlled from
  ZETAPHY by `SaphanPanic` (item 8).

**Limits (honest).**
- A thief can still move up to the daily limit per day.
- A plain ERC-20 on the other side carries no policy.
- DEXes and vaults see a pending send as a transfer to this contract.

---

## Tests

```
cd zetaphy-network && node --test test/saphanguard.test.js
```

The tests cover:
- **Panic:** across a real Saphan route (ZETAPHY → Sepolia), including recover through the Gateway.
- **Pre-flight:** safe, unsafe, cap and timeout.
- **Immune:** a copycat held in a real airlock, an honest transfer released, revoke and expiry.
- **Passport:** two token instances standing in for two chains.

## Before any mainnet use

- An external audit.
- Owner triage of the static-analysis findings (`audit/triage.yml`, owner only).
- A governance vote.
- More than one independent simulator or reporter operator.
