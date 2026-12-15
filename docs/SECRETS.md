# Secrets: what never goes into this repository

*Thai: [SECRETS.th.md](SECRETS.th.md)*

This repository is public. The code is meant to be read and verified. **Keys, seeds, passwords and tokens never go in.**

## What protects it

| Layer | What it does |
|---|---|
| `.gitignore` | Ignores `.env*`, `*.key`, `*.seed`, `keystore*.json`, private `*.pem`, `id_rsa*` / `id_ed25519*`, `*.p12` / `*.pfx`. |
| **CI secret scan** | The job `secret scan (keys, seeds, tokens)` in `.github/workflows/security.yml` runs on every push and pull request. It fails on anything that looks like a secret. Code: `.github/scripts/secret-scan.mjs`. It is free and needs no network. |
| Check before you commit | `node .github/scripts/secret-scan.mjs --staged` |

The scan looks for:
- PEM private keys and encrypted keystores
- 12- or 24-word BIP-39 seed phrases
- 32-byte hex keys assigned to names like `PRIVATE_KEY`, `secret` or `seed`
- passwords and API keys in code
- passwords inside URLs
- GitHub, AWS, Google, Slack, Discord, Telegram, OpenAI, Anthropic and Stripe tokens
- key-like file names

Public development keys (Hardhat / Anvil) and the `test … junk` mnemonic are allowed. Reviewed public test vectors are listed in `.github/secret-scan-allow.txt`, by hash only.

## If the scan finds a real secret

1. **Rotate it first**: make a new key, move the funds or revoke the token. It is already in git history and may already be copied. Deleting the line does not undo that.
2. Then remove it from the file.
3. Never add a real secret to the allow list.

## Where secrets live instead

| Secret | Where it lives |
|---|---|
| Deployer keystore | `~/ztphy-deployer/keystore.json` in Cloud Shell. The passphrase is typed with `read -rs M`. |
| Validator keys | On the validator machine only, with the file keyring. |
| Offline vault seed (ML-DSA) | `~/.zetaphy/offline-vault.seed`, sealed when `ZETAPHY_PASSPHRASE` is set. |
| CI tokens | GitHub repository secrets, never in workflow files. |

Checked on 2026-12-10:
- all 6,221 tracked files are clean
- the full git history is clean for PEM keys and GitHub, AWS, Google, Slack, Anthropic and Telegram tokens; the only matches were obviously fake test strings
