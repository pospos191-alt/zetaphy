# Where to submit ZETAPHY (and what to paste)

Free listings that bring people to ZETAPHY without posting. **G** = done through GitHub / npm from this repository.
**F** = a web form the owner fills in with their own account, using the text below. Thai: [SUBMISSIONS.th.md](SUBMISSIONS.th.md).

## Shared facts (paste these)

| Field | Value |
| --- | --- |
| Project | ZETAPHY (coin: ZTPHY) |
| One line | A post-quantum EVM blockchain, and Neuro: a free checker that says what a token's contract allows. |
| Short (≤ 160) | ZETAPHY is a post-quantum EVM chain (mainnet 3659). Its free Neuro checker explains what any token's contract allows before you buy. |
| Site | https://app.sawasdeecoin.com · What is it: https://app.sawasdeecoin.com/about/ |
| Neuro | https://neuro.sawasdeecoin.com/web/ · Reports: https://neuro.sawasdeecoin.com/reports/ · Feed: https://neuro.sawasdeecoin.com/reports/feed.xml |
| Code | https://github.com/pospos191-alt/zetaphy (BUSL-1.1, GPL-2.0-or-later from 2030-10-24) |
| Contact | zetaphy.chain@sawasdeecoin.com · X: https://x.com/SWD_SAWASDEE |
| Logo | https://app.sawasdeecoin.com/zetaphy-256.png (256×256 PNG) · https://app.sawasdeecoin.com/zetaphy-32.png |
| Chain | ZETAPHY mainnet, EVM chain id 3659, RPC https://rpc.sawasdeecoin.com, explorer https://explorer.sawasdeecoin.com |
| ZTPHY on BNB Chain | 0x68aa0f0144605024eCe1aDccFCC1626352779569 (PancakeSwap v3 pool 0xB4D4eE5f2C173B483D494EE481496754cE230f88) |
| ZTPHY on Base | 0x68aa0f0144605024eCe1aDccFCC1626352779569 (Uniswap v3 ZTPHY/USDC 1%) |
| Category | Security / Infrastructure (Neuro), Blockchain / L1 (ZETAPHY) |
| Price talk | none: never describe ZTPHY as an investment |

## Developers and AI agents

| Where | How | What |
| --- | --- | --- |
| **npm** `@zetaphy/sdk`, `@zetaphy/mcp` | **G** (owner's npm token, once) | `cd zetaphy-sdk && npm publish --access public`, then `cd zetaphy-mcp && npm publish --access public`. The scope needs the free npm organization `zetaphy`. |
| **MCP Registry** (registry.modelcontextprotocol.io) | **G** after npm | `mcp-publisher login github` (owner, once), then `cd zetaphy-mcp && mcp-publisher publish` (reads `server.json`; the name `io.github.pospos191-alt/zetaphy-neuro` is proved by the GitHub login). |
| **awesome-mcp-servers** (punkpeye, appcypher) | **G** pull request | One line in the security / finance section: `[ZETAPHY Neuro](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp) - Is this token safe? Neuro's reports and ZETAPHY's on-chain threat flags for Ethereum, BNB Chain, Base and Arbitrum tokens.` |
| **Smithery** (smithery.ai), **Glama** (glama.ai/mcp), **mcp.so** | **F** | Sign in with GitHub, "Add server", point at `pospos191-alt/zetaphy`, folder `zetaphy-mcp`, command `npx -y @zetaphy/mcp`. Description: the one line above. |

## Browser extension (Neuro Guard)

The upload file: `cd zetaphy-extension && npm run zip` → `dist/neuro-guard-0.1.0.zip`.

| Store | Cost | Fields |
| --- | --- | --- |
| **Firefox Add-ons** (addons.mozilla.org/developers) | free | Upload the zip. Summary: the manifest description. Category: Privacy & Security. Homepage: https://neuro.sawasdeecoin.com/web/. Support e-mail: the contact. Source code: "not minified; same as the zip". Privacy policy: the text of `zetaphy-extension/PRIVACY.md`. |
| **Edge Add-ons** (partner.microsoft.com) | free | Same zip and texts. |
| **Chrome Web Store** | $5 once | Same zip. Single purpose: "Shows Neuro's token check on token pages." Permission justification (host permissions): "reads Neuro's public result for the token on the open page, and which token a pool trades". Data use: none collected. Privacy policy URL: https://github.com/pospos191-alt/zetaphy/blob/main/zetaphy-extension/PRIVACY.md |

## dApp and chain directories

| Where | How | What to fill |
| --- | --- | --- |
| **DappRadar** (dappradar.com/dashboard/submit-dapp) | **F** | Name: Neuro by ZETAPHY. Category: Other / Security. Chains: BNB Chain, Base. Website: Neuro. Contracts: ZTPHY on BNB Chain and Base. Description: the short text. |
| **Base Ecosystem** (base.org/ecosystem, "Submit") | **F** | Name: ZETAPHY Swap / Neuro. Category: DeFi (Swap) or Infra (Neuro). URL: https://swap.sawasdeecoin.com/#base, https://neuro.sawasdeecoin.com/web/. |
| **BNB Chain DappBay** (dappbay.bnbchain.org, "Submit dApp") | **F** | Category: Bridge / Infrastructure (honest). Contract: ZTPHY on BNB Chain. |
| **GeckoTerminal** token page → "Update token info" | **F** (needs the BscScan / BaseScan ownership signature, `scripts/token-listing.js 3`) | Logo, site, X, description (short text), both chains. |
| **CoinGecko**, **CoinMarketCap** | **F**, weeks after the pools trade | Contracts on both chains, site, explorer, contact, team profiles (zetaphy-hub/seo.mjs TEAM). Applying before real trading activity usually fails. |
| **BscScan / BaseScan token info** | **F** | `docs/TOKEN-LISTING.md`, steps 3–5. |

## Search engines

- **Google Search Console** (search.google.com/search-console): add `https://neuro.sawasdeecoin.com` (DNS TXT record in Cloudflare), then Sitemaps → `reports/sitemap.xml` and `sitemap.xml`. Repeat for `https://app.sawasdeecoin.com`.
- **Bing Webmaster Tools**: "Import from Google Search Console" (one click). IndexNow already pings Bing, Yandex, Seznam and Naver after every deploy.
