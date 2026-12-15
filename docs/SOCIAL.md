# Social Post Studio: posts about every ZETAPHY system

*Thai: [SOCIAL.th.md](SOCIAL.th.md)*

**Where:** the hub tab **Social** (`app.sawasdeecoin.com/?tab=social`, or `social.html` on its own). It follows the SWD Social Post Studio: the same five views, the same look. It is free and has **no server**: everything runs and is kept in your browser.

## The five views

| View | What it does |
|---|---|
| **Create post** | **1 · What to post:** one capability, a whole system, every system, the chain live, or a news item; post language (8, or Thai + English); your own photo. **Create post.** **2 · Edit:** picture + text or text only, 16:9 / 1:1 / 4:5, 5 colours, the network (X counts like X does), hashtags, live numbers, the honest line; headline, sub-line, badge and text; emoji, hashtags, live values `{{height}}` `{{validators}}` `{{blockTime}}` `{{systems}}` `{{link}}`. If you change a choice afterwards it says "choices changed" and **Rewrite as chosen** writes it again. Save, read the chain again, download or copy the picture, copy the text. **3 · Where & when:** channels, **Post now**, or **Schedule** (optionally reading the latest numbers when it goes out). |
| **News & events** | On the chain: governance proposals (new, voting, passed), Saphan open, every 100,000 blocks, validators, systems live. ZETAPHY updates (what shipped). Every system. **Write about** opens Create post on it. |
| **Automations** | Every 1/3/6/12/24 h, every day at set times, or when something happens (new proposal, Saphan opens, a new ZETAPHY update, every 100,000 blocks). The Create post choices or a different capability each time. Keep as a draft to review, or post by itself to Telegram / Discord. |
| **Channels** | Your own **Telegram** bot (token + chat) and **Discord** webhook. X, Facebook, LINE and Threads need no key: they open the network's share page with the text filled in. |
| **My posts** | Every post with its state: draft, to review, scheduled, ready (a share page not opened yet), posted, failed. Open one to edit it again. |

## Honest limits

- **No server:** schedules and automations run **only while a hub tab is open in that browser** (one tab does it, so nothing goes out twice). Close the browser and they wait.
- **Keys stay in that browser** (localStorage) and go only to `api.telegram.org` or your Discord webhook. Anyone who uses that browser can post with them. Disconnect removes them.
- **X, Facebook, LINE, Threads:** this page cannot post for you there (that needs their paid or server-side APIs); it opens their share page and you press Post.
- **No AI rewrite** (SWD's uses a server). Posts are written from the hub's own words in 8 languages.
- The Telegram and Discord sending is tested against stand-ins of their APIs, not the live services.

## Where the facts come from

- **Capabilities:** the hub's tabs and modes (`tabs.js`) and their 8-language words (`i18n.js`), grouped into systems.
- **On mainnet:** `hub-config.json` → `mainnet.features`. What is not on mainnet is marked "coming" and left out unless you tick it.
- **Live numbers:** block height and block time from the mainnet RPC, validators from CometBFT, Saphan `paused()` on the vault and both synthetics, proposals from the gov REST. A number the chain did not give is never written.
- **ZETAPHY updates:** `zetaphy-hub/social-updates.js`. Add a line when something ships (date, system, link, 8 languages).

Every post ends with the honest line by default: ZETAPHY has one validator and the contracts are not externally audited. No price or investment words.

## Files

| File | What |
|---|---|
| `zetaphy-hub/social.html`, `social.js`, `social.css` | the page |
| `zetaphy-hub/social-core.js` | catalog, post text, live values, length counting, trimming, share links |
| `zetaphy-hub/social-store.js` | posts, automations and channels in the browser; schedule times; events seen |
| `zetaphy-hub/social-send.js` | Telegram Bot API and Discord webhook calls |
| `zetaphy-hub/social-i18n.js`, `social-ui.js` | post words and page words, 8 languages |
| `zetaphy-hub/social-updates.js` | the ZETAPHY updates list |
| `zetaphy-hub/test/social.test.mjs`, `social.e2e.mjs` | tests |
