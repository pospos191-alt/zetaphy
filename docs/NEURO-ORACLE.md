# Neuro Oracle: ZETAPHY's scam verdicts inside BNB Chain and Base contracts

*English · [ไทย](NEURO-ORACLE.th.md)*

**What it is.** A contract on BNB Chain and on Base that any DEX, launchpad, vault, router or wallet can ask: "has ZETAPHY's
Neuro network flagged this token?" The answer comes from ZETAPHY's ThreatRegistry, carried by Hyperlane and checked by
ZETAPHY's validators. Users never have to move to ZETAPHY: their chain asks ZETAPHY.

**How it differs from a token-check API.** GoPlus, Token Sniffer and similar services answer from one company's
server: you cannot re-check the answer, and a contract cannot read it. Here:
- a flag exists only when Neuro's runners agree on a reproducible code fact (anyone can re-run the check and get the
  same result);
- the flag and its reason are on-chain, so a contract can refuse a token in the same transaction;
- a mistaken flag has a hold window before it is enforced, and can be cleared on appeal.

## Status (2026-12-11)

| Part | Where | State |
|---|---|---|
| NeuroOracleSender | ZETAPHY `0xbf783121F375a27bB724f7D69CA2e58b14204f7A` | deployed 2026-11-29, governance: the ZETAPHY timelock; receivers set by proposal #13 (**voting**, then a 48 h delay) |
| NeuroOracle (receiver) | BNB Chain, Base | **deployed 2026-12-11** at `0x8BFDe682B89e8BD085A896Eeb8E1bdA7341a74ea` on both chains (BNB tx `0x863e6af8…62b4`, Base tx `0xa282ac90…efcef`); `verify` ok on both. Receives nothing until #13 is executed |
| Mainnet deploy tool | `zetaphy-network/scripts/neuro-oracle-mainnet.js` | used for the 2026-12-11 deploy; record in `zetaphy-chain/hyperlane/mainnet/saphan-mainnet-state.json` |
| Integrator kit | `zetaphy-sdk/contracts/INeuroOracle.sol`, `NeuroGuarded.sol` | new, tested |

Honest limits:
- ZETAPHY has **one validator** and **no external audit** yet. A serious integrator will wait for more validators and
  an audit.
- Neuro's real-world accuracy is first measured on 14 Dec 2026 (`docs/NEURO-NEXT.md`). Until then, all numbers are
  synthetic.
- The mirror holds only what someone pushed: anyone may call `push(domain, keys)` on the sender, paying the Hyperlane
  fee.

## How each receiver is protected

`handle()` accepts a message only:
- from its chain's official Hyperlane Mailbox;
- from origin ZETAPHY (domain 3659) and from the sender above;
- after the ISM of ZETAPHY's validators has verified it. This is the same ISM that already guards the Saphan ZTPHY route
  on that chain.

Further protections:
- **The sender adds nothing of its own.** It sends exactly what the ThreatRegistry holds at the moment of the call.
- **Stale messages cannot roll a flag back.** Each key keeps its newest round, so an old or replayed message changes
  nothing.
- **Governance:** the route's timelock.
- **Guardian:** the route's multisig. It can only pause the mirror. While paused, every view answers "not flagged", and
  integrators choose whether to fail open or fail closed.

## For integrators (Solidity)

```solidity
import "zetaphy-sdk/contracts/NeuroGuarded.sol";

contract MyLaunchpad is NeuroGuarded {
    constructor(INeuroOracle oracle) NeuroGuarded(oracle, false) {} // false: allow while the mirror is paused
    function list(address token) external neuroSafe(token) { /* ... */ }
}
```

- `neuroSafe(token)` reverts with `NeuroFlagged(token, reason)` only for an **enforced** flag.
- A fresh flag inside its hold window does not revert. Show it in your UI with `neuroStatus(token)`.
- Reasons: 1 cannot sell in simulation, 2 unlimited mint, 3 owner can block transfers, 4 owner can move holder funds,
  5 same name as a known token, 6 sweeps approved tokens, 7 other.
- The oracle also answers `isAddressFlagged(chainId, who)`, `isCodeFlagged(codeHash)` and `isCertified(chainId, target)`
  (ZETAPHY audit certificates).

## Going live (owner steps, in order)

Run these from `zetaphy-network/` with the deployer key file (as for the Saphan routes). Every chain step is a dry run
without `--send yes`.

1. [อ่าน] Check the plan: `node scripts/neuro-oracle-mainnet.js plan`
2. [อ่าน] Dry runs: `node scripts/neuro-oracle-mainnet.js deploy --route bsc`, then the same with `--route base`.
3. [เปลี่ยนเชน] Deploy the receivers (about 2 M gas each; at 0.1 gwei on BSC that is 0.0002 BNB):
   `KEYFILE=… node scripts/neuro-oracle-mainnet.js deploy --route bsc --send yes`, then the same with `--route base`.
   Then commit `zetaphy-chain/hyperlane/mainnet/saphan-mainnet-state.json`.
4. [อ่าน] Read back: `node scripts/neuro-oracle-mainnet.js verify --route bsc` (and `base`). Each must print `ok: true`.
5. [เปลี่ยนไฟล์] Write the proposal:
   `node scripts/neuro-oracle-mainnet.js proposal > ../zetaphy-chain/proposals/neuro-oracle.json`
   This adds no new signer and moves no funds: the ZETAPHY timelock schedules `setReceiver`, one per chain.
6. [เปลี่ยนเชน] The validator submits the proposal and votes. Its account is quantum-locked, so from the ML-DSA controller:
   `node cli.js pq native propose <file> --as <operator>` and `pq native vote <id> yes --as <operator>`. After it passes
   and the 48 h delay, anyone executes the printed calldata.
7. [เปลี่ยนการตั้งค่า] The relayer: `node scripts/saphan-mainnet.js relayer-env` now whitelists sender → chain. Restart
   the relayer with the new `HYP_WHITELIST`.
8. First push: `push(56, keys)` / `push(8453, keys)` on the sender with the current flags (`snapshot(0, n)` lists them).

---
Nothing here touches `ml/onchain/zk/**`, `ml/onchain/model*.json` or `contracts/NeuroScoreVerifier.sol`.
