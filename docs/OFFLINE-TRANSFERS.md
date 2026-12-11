# Offline transfers: any coin, fee in ZTPHY, quantum-safe, 3 steps

*Thai: [OFFLINE-TRANSFERS.th.md](OFFLINE-TRANSFERS.th.md)*

**Status (2026-12-11):** the contract is `zetaphy-network/contracts/ZetaphyOfflineTransfers.sol` and has 9 tests (`test/offlinetransfers.test.js`). It is **deployed on mainnet 3659** at `0x3F1b684A7dabA92B2a3Eb58411fD76Ff3B93BF99` (tx `0x27d6…f6c6`, record `zetaphy-network/deployments/offline-transfers-3659.json`; `verify` passed: code, `threats()` = ThreatRegistry, ML-DSA-44 precompile). It is **not externally audited**, and ZETAPHY has one validator. The testnet was shut down on 2026-11-14, so it was never tried there. Start with small amounts.

## The 3 steps

| Step | Where | What happens |
|---|---|---|
| **1. Fill** | online, once | Put ZTPHY into a vault, and any ERC-20 too if you want. The ZTPHY also pays the fees. A vault is named by an ML-DSA-44 public key, not an address. |
| **2. Sign** | **no internet** | Your vault key signs "amount X of coin Y to address Z, fee F ZTPHY". You get a text `ZOTX1:…` (a file). Give it to the receiver. |
| **3. Send** | whoever is online | The receiver, a shop or anyone sends it. The contract checks the signature, pays the receiver and pays the sender of the transaction the fee in ZTPHY. |

```
node scripts/offline-transfers.js 1 --ztphy 5 --token 0x… --amount 100
node scripts/offline-transfers.js 2 --to 0x… --amount 25 --token 0x… --decimals 6 --fee 0.01
node scripts/offline-transfers.js 3 transfer-123.txt
```

- To take money out, use step 2 to yourself, then step 3.
- To cancel a signed transfer, sign another one with the same nonce (for example to yourself) and send it first.
- Native ZTPHY sent by someone else waits for the receiver, who runs `claim`. When the receiver sends the transfer itself, it is paid at once. ZTPHY is only ever sent to whoever calls the contract, so a receiver that refuses ZTPHY cannot block a batch.
- A shop can send everything it collected at once with `sendBatch` (up to 20, all or nothing).

## Any coin, fee in ZTPHY

The amount can be:
- native ZTPHY
- any ERC-20 on ZETAPHY, including tokens that return nothing (USDT-style)

Fee-on-transfer tokens are refused at fill, so the vault never shows more than it holds.

The fee is always native ZTPHY from the vault. Whoever sends the transaction pays only gas and earns the fee. That person cannot change the receiver, the amount or the fee: any change breaks the signature.

## Quantum-safe

- The contract has **no `ecrecover`**. Every transfer is checked with **ML-DSA-44** (FIPS 204) through ZETAPHY's precompile at `0x…0900`. This is the same path as ZetaphyPQCheques, PQSettlement and QuantumWallet.
- A quantum computer that can derive secp256k1 keys still cannot move a vault.
- The wallet that pays gas in steps 1 and 3 can be an ordinary one. Losing that wallet to a quantum attacker loses only its gas money, not the vault.

## Neuro

If the deployment names ZETAPHY's ThreatRegistry, a token Neuro flagged is refused both at fill and at send. This applies on mainnet (`0xaACf…2139`). Native ZTPHY is never checked.

## Honest limits

- **Until step 3, the receiver holds a signed promise, not money.** The vault balance the receiver saw is real, but the sender could sign the same money to someone else, and the first transfer sent wins. Send as soon as anyone is online. For value that must be final while still offline, use the bonded notes of ZetaphyOfflineCash (`docs/future/offline-cash.md`).
- **Size.** An ML-DSA-44 signature is 2420 bytes, so a transfer is about 10 KB of text. That is too big for one QR code: carry it as a file, a message, Bluetooth, NFC or several QR codes.
- **Cost.** On the test EVM, step 3 is about 64k gas of execution plus about 4.1 KB of calldata. The real chain adds the ML-DSA precompile's own gas.
- **The vault key.** It is kept in `~/.zetaphy/offline-vault.seed`, sealed when `ZETAPHY_PASSPHRASE` is set. Only this key can move the vault. Keep a copy.
- Not audited. One validator.

## Owner steps (mainnet, when you decide)

1. Testnet first: `ZETAPHY_RPC=<testnet> node scripts/offline-transfers.js deploy --send yes`
2. Mainnet: `node scripts/offline-transfers.js deploy`. This is a plan only. Then `--send yes` with the deployer keystore (`read -rs M`). There is no owner and no setting afterwards.
3. `node scripts/offline-transfers.js verify`
