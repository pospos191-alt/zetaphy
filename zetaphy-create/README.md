# zetaphy-create: tokens on ZETAPHY that cannot hurt their holders

`SafeTokenFactory` lets anyone create an ERC-20 on ZETAPHY mainnet (chain 3659) in one transaction, paying only gas.
Every token it makes is a `SafeToken`:

- **Fixed supply.** The whole supply is minted once, to the creator. There is no mint function.
- **No owner.** `owner()` is the zero address, from the first block. There are no admin roles.
- **Nothing aimed at holders.** No transfer tax or fee, no blacklist, no pause, no maximum wallet or transaction size.
- **Not upgradeable.** No proxy. The runtime code has no `DELEGATECALL` and no `SELFDESTRUCT`; the tests read the opcodes.
- **Only holders burn.** A holder can burn their own tokens and nobody else's.
- **Permit.** EIP-2612 `permit`, with low-s signatures only.

`SafeTokenFactory.isSafeToken(token)` tells wallets, explorers and Neuro that a token came from the factory. The
factory itself has no owner, no fee and no settings. Names may contain letters, digits, space, `-` and `_` (at most
32 characters); symbols letters and digits only (at most 11). No dots or slashes are allowed, so a name cannot carry
a web address. Supply is 1 to 10^15 whole tokens, with 18 decimals.

Neuro's own reader, run on a token the factory made, finds an ERC-20 with ownership renounced and nothing risky
(`test/factory.test.js`). A name can still copy a famous token's name; Neuro flags those as look-alikes.

ภาษาไทย: [README.th.md](README.th.md)

## Use

```
npm ci && npm test                 # build check, in-memory EVM tests, Neuro's reading of a made token
npm run build                      # artifacts/ (committed, reproducible: test runs build --check)
node scripts/deploy.js plan        # [อ่าน] mainnet: deployer, balance, gas, the factory's future address
read -rs PW; export PW; node scripts/deploy.js send; unset PW   # [เปลี่ยนเชน] once: deploys, checks the code, writes deployments/3659.json
```

The page on app.sawasdeecoin.com (create a token from the wallet) reads `deployments/3659.json` once it exists.

## Airdrop service (`contracts/portable/`)

`AirdropFactory`, `AirdropCampaign` and `Multisend` let anyone airdrop any coin on any EVM chain, for gas only:
claim campaigns with a list file the creator publishes (checked against the chain by the page), or send now in
batches of 500. No owner, no fee. Compiled for the `paris` EVM (no `PUSH0`) and deployed through the standard
CREATE2 deployer, so they have the same address on every chain. Page: `airdrop-service.html` in the hub. Details:
[docs/AIRDROP-SERVICE.md](../docs/AIRDROP-SERVICE.md).

```
node scripts/deploy-airdrop.js record                       # [เปลี่ยนไฟล์] deployments/airdrop-service.json from the artifacts
node scripts/deploy-airdrop.js plan --rpc https://…         # [อ่าน] one chain: what is there, gas
read -rs PW; export PW                                      # its own step
node scripts/deploy-airdrop.js send --rpc https://…; unset PW   # [เปลี่ยนเชน] deploys what is missing, checks the code
```
