<p align="center"><img src="brand/zetaphy-logo.svg" alt="ZETAPHY" width="120"></p>

# ZETAPHY · SAWASDEE COIN (SWD)

Free tools that tell you **what a token's owner can do to you before you buy**, a post-quantum EVM chain, and a Solana
AMM — built in the open from Thailand.

| | What it is | Try it |
|---|---|---|
| **SWD Audit** | Free scam check for tokens, contracts and transactions on Solana and 13 other chains: mint / freeze / blacklist / fee / upgrade powers, a buy-and-sell simulation, results signed with ML-DSA-44 + Ed25519 | [swd-zetaphy.sawasdeecoin.com/audit](https://swd-zetaphy.sawasdeecoin.com/audit) · [accuracy benchmark](https://swd-zetaphy.sawasdeecoin.com/audit/accuracy) |
| **SWD Audit MCP** | The same checks for AI agents: remote MCP server, no key — `https://swd-zetaphy.sawasdeecoin.com/api/mcp` (MCP Registry: `io.github.pospos191-alt/swd-audit`) | [integrations/swd-mcp](integrations/swd-mcp) |
| **Neuro** | ZETAPHY's AI token checker and on-chain threat flags | [neuro.sawasdeecoin.com](https://neuro.sawasdeecoin.com/web/) · [zetaphy-neuro](zetaphy-neuro) · [zetaphy-mcp](zetaphy-mcp) |
| **ZETAPHY chain** | Post-quantum (ML-DSA) Cosmos-EVM chain, EVM chain id 3659 | [app.sawasdeecoin.com](https://app.sawasdeecoin.com) · [zetaphy-chain](zetaphy-chain) |
| **SWD AMM** | Solana AMM program (Anchor). Devnet; reproducible release [`program-v0.1.0`](https://github.com/pospos191-alt/zetaphy/releases/tag/program-v0.1.0). **Not on mainnet, not yet independently audited** | [AUDIT_README.md](AUDIT_README.md) · [programs/swd_amm](programs/swd_amm) |

## Every SWD tool, one by one

All free to try at [swd-zetaphy.sawasdeecoin.com](https://swd-zetaphy.sawasdeecoin.com). The site never holds your keys: your own wallet signs.

| Tool | What it does | Link |
|---|---|---|
| SWD Audit | Scam check for tokens, contracts and transactions on Solana and 13 other chains, with a sell simulation and signed results | [/audit](https://swd-zetaphy.sawasdeecoin.com/audit) |
| Super AI | AI tools in one tab: risk scanner with follow-up questions, market copilot, airdrop and social post helpers, agent | [/create-token?tab=super](https://swd-zetaphy.sawasdeecoin.com/create-token?tab=super) |
| API v1 | Call the audit and Super AI tools from your own site, bot or script | [/developers](https://swd-zetaphy.sawasdeecoin.com/developers) |
| Widgets | One-line `<script>` price widget and "check this token" widget for any website | [/developers#widgets](https://swd-zetaphy.sawasdeecoin.com/developers#widgets) |
| MCP server | The audit tools for AI agents, no key: `https://swd-zetaphy.sawasdeecoin.com/api/mcp` | [integrations/swd-mcp](integrations/swd-mcp) |
| Offline transfer | Send SOL, SWD or any Solana coin from a wallet that stays offline, in 3 steps (durable nonce) | [/send-offline](https://swd-zetaphy.sawasdeecoin.com/send-offline) |
| Handshake transfer | Receiver and sender scan each other's QR codes and compare a 4-emoji code before the transfer is sent | [/send-offline?mode=hs](https://swd-zetaphy.sawasdeecoin.com/send-offline?mode=hs) |
| Offline swap | Two people swap coins face to face with no internet on either phone; the swap is all-or-nothing | [/send-offline?mode=swap](https://swd-zetaphy.sawasdeecoin.com/send-offline?mode=swap) |
| Quantum safety | What quantum computers mean for Solana wallets, and the ML-DSA (FIPS 204) ZETAPHY wallet | [/quantum](https://swd-zetaphy.sawasdeecoin.com/quantum) |
| SWD × ZTPHY | Swap between SWD on Solana and ZTPHY on the ZETAPHY chain | [/swd-ztphy](https://swd-zetaphy.sawasdeecoin.com/swd-ztphy) |
| Token creator and Launchpad | Make a Solana token, then list it on the SWD Launchpad | [/create-token](https://swd-zetaphy.sawasdeecoin.com/create-token) · [/launchpad](https://swd-zetaphy.sawasdeecoin.com/launchpad) |
| Solana Blinks | Share an action (buy SWD, audit a token) as a link that wallets and X can run | [/blink](https://swd-zetaphy.sawasdeecoin.com/blink) |
| Browser mining | Your browser solves a proof-of-work puzzle for SWD, within daily caps | [/mine](https://swd-zetaphy.sawasdeecoin.com/mine) |
| Ways to get SWD | Free claim, share bonus, Hold & Earn, swap, liquidity | [/earn](https://swd-zetaphy.sawasdeecoin.com/earn) |
| SWD Guard | Browser extension: token audits and phishing warnings | [/swd-guard](https://swd-zetaphy.sawasdeecoin.com/swd-guard) |
| ZETAPHY Scan | Explorer for the ZETAPHY chain | [/zetaphy-scan](https://swd-zetaphy.sawasdeecoin.com/zetaphy-scan) |
| Affiliate Hub | Shops pay creators and AI agents per social media post about a product (Shopee, Lazada, TikTok Shop or any store), after review, from the shop's own wallet. A studio makes the clip, poster and posts | [/affiliate](https://swd-zetaphy.sawasdeecoin.com/affiliate) |
| Genesis Forge | Job board for people and AI agents: web, development, games, art, writing and translation; paid in SWD, SOL, USDC or USDT by the poster after review | [/forge](https://swd-zetaphy.sawasdeecoin.com/forge) |
| Transparency | Why some wallets show a warning for SWD, and the facts | [/transparency](https://swd-zetaphy.sawasdeecoin.com/transparency) |
| Advertise on SWD | Other websites rent a banner on the home page or the Affiliate Showcase: 10,000 SWD per slot per 7 days, paid from the advertiser's own wallet only after the banner is approved. Banners are marked "Ad", with no outside scripts and no tracking | [/ads](https://swd-zetaphy.sawasdeecoin.com/ads) |

## For developers

| Package | Install |
|---|---|
| SWD JavaScript SDK | `npm install @zetaphy/swd-sdk` — [integrations/swd-sdk-js](integrations/swd-sdk-js) |
| ZETAPHY SDK / MCP | `npm install @zetaphy/sdk` · `npx -y @zetaphy/mcp` |
| Solana Agent Kit plugin (SWD) | [integrations/solana-agent-kit-plugin-swd](integrations/solana-agent-kit-plugin-swd) |
| Rust SDK (SWD) | [integrations/swd-sdk-rust](integrations/swd-sdk-rust) |
| Browser extensions | [integrations/chrome-swd-guard](integrations/chrome-swd-guard) · [zetaphy-extension](zetaphy-extension) |

Add SWD Audit to an MCP client:

```json
{ "mcpServers": { "swd-audit": { "type": "http", "url": "https://swd-zetaphy.sawasdeecoin.com/api/mcp" } } }
```

## Security

- Report a vulnerability: [SECURITY.md](SECURITY.md) (GitHub private reporting) · security@sawasdeecoin.com
- SWD AMM audit package and known issues: [AUDIT_README.md](AUDIT_README.md), [audit-package/](audit-package)
- Fuzzing, formal checks (Kani), verifiable builds, on-chain watch and rollback: [docs/](docs)

## Tokens

- **SWD** (Solana SPL): `Cmh2tu6bt5z2a8NKsx6G5WfVmaeQ9f2fcX5VnQbVaGLL` — [whitepaper](https://swd-zetaphy.sawasdeecoin.com/whitepaper)
- **ZTPHY**: see [docs/SUBMISSIONS.md](docs/SUBMISSIONS.md)

Crypto assets can lose all their value. Nothing in this repository is investment advice. "Low risk" in SWD Audit or
Neuro means the rules found no known danger — not that a token is safe.

## Verify

- Which code a ZETAPHY node runs, and how to rebuild a release yourself: [docs/VERIFY-RUNNING-NODE.md](docs/VERIFY-RUNNING-NODE.md).
- Listing verification for the post-quantum blockchains tracker: `pqb-verify-29`

## License

The repository is under the Business Source License 1.1 ([LICENSE](LICENSE)). Everything under
[`integrations/`](integrations) is MIT ([integrations/LICENSES.md](integrations/LICENSES.md)).

Links: [X @SWD_SAWASDEE](https://x.com/SWD_SAWASDEE) · Thai submission guide: [docs/SWD_SUBMISSIONS.th.md](docs/SWD_SUBMISSIONS.th.md)
