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
