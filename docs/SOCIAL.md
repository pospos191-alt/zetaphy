# Social posts: one page for every ZETAPHY system

*Thai: [SOCIAL.th.md](SOCIAL.th.md)*

**Where:** the hub tab **Social** (`app.sawasdeecoin.com/?tab=social`, or `social.html` on its own). It is free and has no server. Nothing is posted for you: you copy the text, download the picture, or open a network's own share page.

## The 3 steps

| Step | What you do |
|---|---|
| **1. What** | Pick one feature, a whole system, every system, or the live chain. Pick the post language (8 languages, or Thai + English) and the network (general, X, Telegram, Facebook, LINE, Threads). |
| **2. Edit** | The headline and text are written for you. Change anything. A picture is drawn next to it in 16:9, 1:1 or 4:5 and 4 colours. The counter shows the length the network counts (X counts links as 23 and emoji/CJK as 2). |
| **3. Share** | Copy the text, download the PNG, use the phone's share sheet, or open X / Telegram / Facebook / LINE / Threads with the text filled in. |

## Where the facts come from

The page does not keep its own list. It reads:
- **Features:** the hub tabs and their modes (`tabs.js`), grouped into systems (security, trade, cross-chain, offline, AI, governance, earn, NFT, data, build). Its words come from the hub's own 8-language texts.
- **Status:** `hub-config.json` → `mainnet.features`. A feature that is not on mainnet is marked "coming" and is left out unless you tick "include what is not on mainnet yet".
- **Live numbers (optional):** the block height and block time (last 100 blocks) from the mainnet RPC, the validator count from CometBFT, and whether Saphan is open (`paused()` on the vault on ZETAPHY and on the synthetic on BNB Chain and Base).

So when a new system ships or a number changes, the post changes with it. Press **Write again from the latest data** to redo it.

## Honesty line

By default every post ends with: ZETAPHY has one validator and the contracts are not externally audited. You can untick it, but please keep it while it is true. The page has no price or investment words.

## Files

| File | What |
|---|---|
| `zetaphy-hub/social.html`, `social.js`, `social.css` | the page |
| `zetaphy-hub/social-core.js` | catalog, post text, length counting, trimming, share links |
| `zetaphy-hub/social-i18n.js` | systems, extra items and post words in 8 languages |
| `zetaphy-hub/tabs.js` | hub tabs and modes, shared by the hub and this page |
| `zetaphy-hub/test/social.test.mjs`, `social.e2e.mjs` | tests |
