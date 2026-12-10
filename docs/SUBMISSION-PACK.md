# ZETAPHY submission pack: every directory, list, registry and store

**English** | [ภาษาไทย](SUBMISSION-PACK.th.md)

Prepared 2026-12-08. This pack covers listings only: awesome-lists, registries, directories, app stores and
ecosystem pages. It has no social posts, no forum posts and no price talk. Never describe ZTPHY as an investment.
The basic facts and logo are in [SUBMISSIONS.md](SUBMISSIONS.md). The wallet registry files are in
[zetaphy-chain/listings/](../zetaphy-chain/listings/README.md).

**How this was checked.** Every GitHub list below was read from its own README and CONTRIBUTING file on
2026-12-08. "Last commit" is the newest entry in the repository's commit feed on that day. Sites outside GitHub
(Glama, Smithery, mcp.so, PulseMCP, mcpservers.org, DappRadar and the stores) could not be opened from the build
machine. Their rows come from search results or from their own GitHub repositories, and they say **not verified**
where the form itself was not seen.

**Two facts that decide many rows**

- The repository has **0 GitHub stars** (2026-12-08). Lists with a star bar (50, 100 or 220 stars) are marked
  "not eligible yet".
- The licence is **BUSL-1.1**, which is source-available. It becomes GPL-2.0-or-later on 2030-10-24, so it is not
  OSI open source today. Lists that require "open source" are marked "not eligible" until then.

**Risk sentence.** Every long description and PR body must carry it. Copy it exactly:

> ZETAPHY mainnet currently runs on a single validator operated by the ZETAPHY project, and its code has not yet
> completed an independent external audit. Until more independent validators join and the audit is published, the
> project can halt or change the chain. Use it only with amounts you can afford to lose.

One-line entries have no room for that paragraph. They stay honest in other ways: they never say "secure",
"audited" or "decentralized", and each line that names the chain says "single project-run validator, not audited".

**Status words:** **done** · **open** (submitted, waiting) · **to do** (eligible now) · **not eligible yet** (reason
given) · **inactive** (last commit more than about 12 months ago) · **archived** · **refused** (the target does not
take this kind of entry) · **not verified** (submit page not seen).

Contact for every form: `zetaphy.chain@sawasdeecoin.com`. Logo: https://app.sawasdeecoin.com/zetaphy-256.png.

---

## 1. Capabilities (what can be listed, and its honest status)

| # | Capability | What it does | Honest status (2026-12-08) | Link |
|---|---|---|---|---|
| K1 | ZETAPHY mainnet (L1) | EVM chain on Cosmos SDK + cosmos/evm + CometBFT. EVM id 3659, Cosmos id `zetaphy_3659-1`, coin ZTPHY | Live since 2026-11-13. **One validator, run by the project; not externally audited** | https://explorer.sawasdeecoin.com/?network=mainnet |
| K2 | Post-quantum accounts | Accounts controlled by ML-DSA-44 (FIPS 204) keys; quantum-locked accounts | Live. Quantum-readiness score is **55/100** by the project's own inventory | [QUANTUM-READINESS.md](QUANTUM-READINESS.md) |
| K3 | PQ validator votes | Every block vote carries an ML-DSA-44 signature alongside ed25519; the validator operator is quantum-locked | Live (hybrid). CometBFT consensus keys are still classical | [QUANTUM-READINESS.md](QUANTUM-READINESS.md) |
| K4 | PQ bridge approver | Bridge vaults behind ECDSA **and** an ML-DSA approver (`PQAndIsm`) | Design and code in the repo. Whether it is switched on for the live vaults was **not verified**: do not claim it in listings yet | [SAPHAN-PQ-INBOUND.md](SAPHAN-PQ-INBOUND.md) |
| K5 | Saphan bridge (ZTPHY on BNB Smart Chain and Base) | ZTPHY locked in one vault per chain on ZETAPHY, 1:1; daily caps, delays, 48 h timelock, 2-of-3 guardian pause | Governance proposals #2 and #3 opened the vaults; contracts read `paused=false`. **Live on chain; web page coming.** Bridge contracts are not externally audited | https://app.sawasdeecoin.com/about/ |
| K6 | Neuro token checker | Says what a token contract allows (mint, blacklist, fees, pause...) before you buy. Covers Ethereum, BNB Chain, Base and Arbitrum | Live, free. Real-world accuracy **is being measured**: a real-contract test split exists, and its numbers appear after the weekly run. Rules warn on 22.8% of safe test contracts | https://neuro.sawasdeecoin.com/web/ · https://app.sawasdeecoin.com/neuro-accuracy.html |
| K7 | Neuro public reports and feed | Static JSON reports, refreshed every 6 h, plus an RSS feed | Live | https://neuro.sawasdeecoin.com/reports/ · https://neuro.sawasdeecoin.com/reports/feed.xml |
| K8 | ThreatRegistry (on chain) | Flags and reasons on ZETAPHY mainnet that wallets and contracts can read; the ZETAPHY wallet checks it before signing | Live, `0xaACfc7Cf7148b7AE530c2Ab891D4220E648A2139` | [DIRECTORIES.md](../zetaphy-chain/listings/DIRECTORIES.md#contract-addresses) |
| K9 | NeuroJobs (on-chain checks) | Paid fresh check (ZTPHY fee), done by independent runners, settled when 2 of 3 agree | Live, `0x5044309622064d21c5D7Ac681f7a4489ca4Ce4fB` | https://app.sawasdeecoin.com/ai.html |
| K10 | MCP server `@zetaphy/mcp` | 6 read-only tools for AI agents (token report, threat flag, request check, job, latest checks, SWD info). stdio, no key | **Published** on npm and the official MCP Registry (`io.github.pospos191-alt/zetaphy-neuro` v0.2.0) | https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp |
| K11 | SDK `@zetaphy/sdk` | `isFlagged`, `badge`, `fee`, `requestCheck` for apps; no dependencies; browser and Node 18+ | **Published** on npm | https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-sdk |
| K12 | Neuro Guard (browser extension) | A card with Neuro's result on DEX Screener, GeckoTerminal, PancakeSwap, Uniswap, Etherscan, BscScan, BaseScan and Arbiscan. No API permissions, no data collected | Built (MV3, Chrome and Firefox). **Not in any store yet** | https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-extension |
| K13 | Bug bounty | Scope, severity and safe harbor documented; on-chain ZetaphyBounty holds 1,000 ZTPHY, paid by a 2-of-3 committee after 48 h | Live. The target USD amounts are **not funded**. Proposal #5 opened bug bounties on chain. Intake: GitHub private vulnerability reporting | [BUG_BOUNTY.md](BUG_BOUNTY.md) · [SECURITY.md](../SECURITY.md) |
| K14 | Useful work and federated training | On-chain useful-work and federated-learning rounds (`usefulWork`, `federatedRounds` contracts) | Opened by governance proposal #5. **Live on chain; web page coming** | contracts.json |
| K15 | Build on ZETAPHY | Deploy with Remix, Hardhat, Foundry or ethers; Multicall3 preinstalled at `0xcA11bde05977b3631167028862bE2a173976CA11` | Live | https://app.sawasdeecoin.com/build.html |
| K16 | Create a token | One-transaction ERC-20: fixed supply, no owner, mint, tax, blacklist or pause | Live | https://app.sawasdeecoin.com/create-token.html |
| K17 | P2P swap | Order-book contract: offer any token for any other at your own price; no pool, no fee except gas | Live | https://app.sawasdeecoin.com/p2p.html |
| K18 | Swap ZTPHY for any coin | ZTPHY on BNB Chain and Base to any coin, through LI.FI routes; ZETAPHY takes no fee | Live. ZTPHY pool liquidity is tiny (about $103) | https://app.sawasdeecoin.com/swap-any.html |
| K19 | Run a validator | One-command node install from the signed release, with a genesis sha256 check | Live. The project wants independent validators | https://app.sawasdeecoin.com/validators.html |
| K20 | Audit certificate check | Reads an audit certificate (VALID / EXPIRED / REVOKED / CODE CHANGED) | Page exists. Its mainnet wiring was **not verified**, so do not list it yet | https://app.sawasdeecoin.com/audit.html |
| K21 | Block explorer | Reads the node directly: EVM and Cosmos transactions, validators with PQ vote keys | Live | https://explorer.sawasdeecoin.com/?network=mainnet |

---

## 2. AI agents and MCP directories

| ID | Target | Showcases | Method and URL | Cost | Activity / rules checked | Status |
|---|---|---|---|---|---|---|
| A1 | Official MCP Registry | K10 | `mcp-publisher publish` | free | — | **done** (v0.2.0) |
| A2 | npm `@zetaphy/mcp`, `@zetaphy/sdk` | K10, K11 | `npm publish` | free | — | **done** |
| A3 | Glama (glama.ai/mcp/servers) | K10 | Form: sign in with GitHub, then "Add Server", repo `pospos191-alt/zetaphy`, folder `zetaphy-mcp`. `glama.json` (maintainer `pospos191-alt`) is already in the repo root to claim it | free | Not verified (site unreachable); search results say Glama also auto-indexes GitHub | **to do** (first: A4 needs its link) |
| A4 | punkpeye/awesome-mcp-servers | K10 | PR to `README.md`, section **🔒 Security**, alphabetical | free | Active (last commit 2026-12-08). CONTRIBUTING: **the PR must include a backlink to your Glama listing** (a badge in your README or site) and mention it in the PR description | **to do after A3** and after a Glama badge is added to `zetaphy-mcp/README.md` |
| A5 | mcpservers.org (the wong2 list) | K10 | Form https://mcpservers.org/submit | free (a paid option may exist; not verified) | wong2/awesome-mcp-servers README: "We do not accept PRs. Please submit your MCP on the website" | **to do** (form not verified) |
| A6 | wong2/awesome-mcp-servers (PR) | — | — | — | Takes no PRs | **refused** (use A5) |
| A7 | appcypher/awesome-mcp-servers | — | — | — | "This repository was archived by the owner on Aug 1, 2026" | **archived** |
| A8 | Smithery (smithery.ai) | K10 | Sign in with GitHub and publish. Current docs: local stdio servers are published as an **MCPB bundle** (`smithery mcp publish ./server.mcpb -n <org>/<name>`). `zetaphy-mcp/smithery.yaml` exists but may be the older format | free | Not verified (site unreachable) | **to do** (check the docs first) |
| A9 | mcp.so | K10 | Comment on the open issue https://github.com/chatmcp/mcpso/issues/1 ("Submit Your MCP Servers here"), or the site's Submit button | free | Issue open, comments as recent as 2026-12-08 | **to do** |
| A10 | PulseMCP | K10 | Submit page says submissions are **paused** and that it picks up servers from the Official MCP Registry | free | From search results; not verified | **probably automatic** (via A1); check pulsemcp.com later |
| A11 | MobinX/awesome-mcp-list | K10 | PR to `README.md`, section **💰 Finance & Fintech**, exactly one bullet in their template | free | Active (2026-12-04). Requires a public GitHub repo | **open** (PR opened 2026-12-08) |
| A12 | toolsdk-ai/awesome-mcp-registry | K10 | PR adding one file `packages/security/zetaphy-neuro.json` (do not edit README) | free, but CONTRIBUTING asks the submitter to **star their repo** first | Active (2026-12-07) | **listed** (PR #1911 merged 2026-12-09) |
| A13 | royyannick/awesome-blockchain-mcps | K10 | PR to `README.md`, section **🔍 Blockchain Analytics & Security MCPs** | free | Active (2026-03-17) | **open** (PR opened 2026-12-08) |
| A14 | ahmet/awesome-web3, section AI & LLM & MCP | K10 | PR to `README.md`, section **AI & LLM & MCP**, alphabetical; **one link per PR**; title `Add ZETAPHY Neuro MCP` | free | Active (2026-11-30) | **open** (PR #981 opened 2026-12-08) |
| A15 | thejaypee/awesome-onchain-agents | K10 | PR to `README.md`, section **MCP Servers** (a `###` block); one PR per item; Ethereum-ecosystem tools only | free | Last commit 2026-02-28 | **open** (PR opened 2026-12-08) |
| A16 | Cline MCP Marketplace (cline/mcp-marketplace) | K10 | New issue, template `mcp-server-submission.yml`: repo URL, **400×400 PNG** logo, reason for addition | free | README: "require additional verification for cryptocurrency-related tools". Repo commits stop at 2025-06-24; whether issues are still reviewed was not verified | **to do** (low chance) |
| A17 | docker/mcp-registry | K10 | PR with `servers/<name>/server.yaml` | free | Local servers need a **Dockerfile**. Its CONTRIBUTING also says the licence must let people consume the server ("MIT or Apache 2 are great, GPL is not") | **not eligible yet** (no Dockerfile; BUSL-1.1) |
| A18 | demcp/awesome-web3-mcp-servers | — | — | — | Last commit 2025-05-22 | **inactive** |
| A19 | badkk/awesome-crypto-mcp-servers | — | — | — | Last commit 2025-03-27 | **inactive** |
| A20 | Puliczek/awesome-mcp-security | — | — | — | Tools need **≥ 50 stars**, ≥ 3 months old, and must be about MCP/agent security | **not eligible yet** (0 stars; topic is token security, not MCP security) |
| A21 | MCP Market (mcpmarket.com), LobeHub MCP, cursor.directory | K10 | Their own submit pages | not verified | Sites unreachable | **not verified** (check by hand; skip anything that asks for payment) |

**A4: punkpeye/awesome-mcp-servers** (replace both Glama URLs with the exact URL Glama gives after A3; the slug
below is a guess):

```markdown
- [pospos191-alt/zetaphy](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp) [![pospos191-alt/zetaphy MCP server](https://glama.ai/mcp/servers/pospos191-alt/zetaphy/badges/score.svg)](https://glama.ai/mcp/servers/pospos191-alt/zetaphy) 📇 ☁️ - Is this token safe? Neuro's published token reports and ZETAPHY mainnet's on-chain threat flags for Ethereum, BNB Chain, Base and Arbitrum tokens. Read-only, no API key.
```

PR title `Add ZETAPHY Neuro MCP server`. PR body: "Glama listing: <URL>. The backlink is the Glama badge in
zetaphy-mcp/README.md." Add the risk sentence after it.

**A9: mcp.so** (issue comment):

```text
ZETAPHY Neuro: https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp
Is this token safe? Neuro's token reports and ZETAPHY's on-chain threat flags for AI agents (Ethereum, BNB Chain, Base, Arbitrum). Read-only, no key. Install: npx -y @zetaphy/mcp
```

**A11: MobinX/awesome-mcp-list** (three spaces after `-`, as their template requires):

```markdown
-   **[pospos191-alt/zetaphy](https://github.com/pospos191-alt/zetaphy)** [![GitHub stars](https://img.shields.io/github/stars/pospos191-alt/zetaphy?style=social)](https://github.com/pospos191-alt/zetaphy): Read-only token risk checks for AI agents: Neuro's reports and ZETAPHY's on-chain threat flags for Ethereum, BNB Chain, Base and Arbitrum tokens (`npx -y @zetaphy/mcp`).
```

**A12: toolsdk-ai/awesome-mcp-registry**, file `packages/security/zetaphy-neuro.json`:

```json
{
  "type": "mcp-server",
  "name": "ZETAPHY Neuro",
  "packageName": "@zetaphy/mcp",
  "description": "Is this token safe? Neuro's token reports and ZETAPHY's on-chain threat flags for AI agents (Ethereum, BNB Chain, Base, Arbitrum). Read-only, no key.",
  "url": "https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp",
  "readme": "https://github.com/pospos191-alt/zetaphy/blob/main/zetaphy-mcp/README.md",
  "runtime": "node",
  "license": "BUSL-1.1",
  "env": {
    "ZETAPHY_RPC": { "description": "ZETAPHY mainnet RPC (default https://rpc.sawasdeecoin.com)", "required": false },
    "NEURO_ORIGIN": { "description": "Neuro reports origin (default https://neuro.sawasdeecoin.com)", "required": false }
  }
}
```

**A13: royyannick/awesome-blockchain-mcps:**

```markdown
- **[ZETAPHY Neuro MCP](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp)** – **Token risk checks** for AI agents: what a token contract allows (Neuro's reports) and ZETAPHY mainnet's on-chain threat flags, for Ethereum, BNB Chain, Base and Arbitrum. Read-only, no key.
```

**A14: ahmet/awesome-web3**, AI & LLM & MCP:

```markdown
- [ZETAPHY Neuro MCP](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp) - Read-only MCP server: Neuro's token contract reports and ZETAPHY's on-chain threat flags for Ethereum, BNB Chain, Base and Arbitrum tokens. No key.
```

**A15: thejaypee/awesome-onchain-agents**, MCP Servers:

```markdown
### ZETAPHY Neuro MCP

Ask "is this token safe?": Neuro's reports on what a token contract allows, and on-chain threat flags, for Ethereum, BNB Chain, Base and Arbitrum. Read-only, no key.

**[GitHub](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp)**
**[npm](https://www.npmjs.com/package/@zetaphy/mcp)**
```

**A16: Cline issue**, "Reason for addition":

```text
Lets Cline answer "is this token safe?" before a user buys or approves a token: Neuro's published report (what the contract allows: mint, blacklist, fees, pause) and ZETAPHY mainnet's on-chain threat flag, for Ethereum, BNB Chain, Base and Arbitrum. Every tool is read-only; the server holds no key and never sends a transaction (neuro_request_check only returns an unsigned transaction for the user's own wallet). Install: npx -y @zetaphy/mcp. Licence: BUSL-1.1. Neuro's results are automated code analysis, not advice. Note on the chain behind the on-chain flags: ZETAPHY mainnet currently runs on a single validator operated by the ZETAPHY project, and its code has not yet completed an independent external audit. Until more independent validators join and the audit is published, the project can halt or change the chain. Use it only with amounts you can afford to lose.
```

---

## 3. AI security, AI agents and Web3 × AI lists

| ID | Target | Showcases | Method and URL | Cost | Activity / rules checked | Status |
|---|---|---|---|---|---|---|
| B1 | ottosulin/awesome-ai-security | K6 | PR to `README.md`, section **Defense & Security Controls → AI-Assisted Defensive Security** | free | Active (2026-12-06). README: "create a PR" | **open** (PR opened 2026-12-08) |
| B2 | TalEliyahu/Awesome-AI-Security | — | — | — | Open-source tools need **220+ stars** and ≥ 3 contributors | **not eligible yet** |
| B3 | corca-ai/awesome-llm-security | — | — | — | Last commit 2025-08-20; about LLM attacks, not this use | **inactive** (not a fit) |
| B4 | edwardtay/awesome-web3-ai | — | — | — | Open source needs **≥ 100 stars**; "self-submitted listings for new or small commercial services are closed" | **not eligible yet** |
| B5 | taiyangc/awesome-web3-ai-agents | — | — | — | Last commit 2025-01-09 | **inactive** |
| B6 | kyrolabs/awesome-agents | — | — | — | Must be open source; "brand new repo without demonstrated traction" is closed automatically | **not eligible** (BUSL-1.1, 0 stars) |
| B7 | steven2358/awesome-blockchain-ai | K6, K9 | PR to `README.md`, section **Blockchains for AI algorithms → Blockchain projects for AI algorithms**, at the bottom | free | Last commit 2026-02-06. Bar: "Generally used and useful to the community" | **to do** (low chance) |
| B8 | e2b-dev/awesome-ai-agents | K10 | Form https://forms.gle/UXQFCogLYrPFvfoUA or PR (alphabetical) | free | Active (2026-12-05). It lists agents; Neuro is a tool for agents | **optional** (weak fit) |
| B9 | slavakurilyak/awesome-ai-agents | K10 | Issue form `project-submission.yml` | free | Active (2026-12-04) | **optional** (weak fit) |

**B1: ottosulin/awesome-ai-security:**

```markdown
* [Neuro](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-neuro) - _Rules plus an ML model that report what a token's smart contract allows (mint, blacklist, fees, pause) on Ethereum, BNB Chain, Base and Arbitrum. The accuracy page is public, including where the model is weaker._
```

**B7: steven2358/awesome-blockchain-ai:**

```markdown
- [ZETAPHY Neuro](https://neuro.sawasdeecoin.com/web/) - Token contract risk checks whose results are published on chain (ThreatRegistry) and settled by independent runners (2 of 3) on ZETAPHY, an EVM chain run by a single project validator and not yet audited.
```

**B8: e2b-dev form**, description:

```text
Neuro (ZETAPHY): a tool for agents, not an agent. It answers "is this token safe?" through an MCP server (npx -y @zetaphy/mcp) and an SDK: Neuro's report on what a token contract allows, plus on-chain threat flags. Ethereum, BNB Chain, Base, Arbitrum. Read-only, free, no key. Source-available (BUSL-1.1).
```

---

## 4. Post-quantum and quantum-security lists

| ID | Target | Showcases | Method and URL | Cost | Activity / rules checked | Status |
|---|---|---|---|---|---|---|
| C1 | veorq/awesome-post-quantum | K2, K3 | PR to `README.md`, section **Blockchains** ("Official documentation, plan, proposals, and specifications"). Chains are alphabetical, so add a `ZETAPHY:` group after `Zcash:` | free | Active (2026-11-01). README: "To contribute, please file a PR. Please list items alphabetically" | **open** (PR opened 2026-12-08) |
| C2 | bro256/Post-Quantum-Cryptography-Resources | K2, K3 | PR, section **Implementations and Deployments → Platforms, Services and Applications** (newest first), or an issue | free | Active (2026-12-07). Rules: "No commercial products or services"; "prefer established resources ... track record, community recognition" | **skipped** (their rule asks for established resources with a track record; ZETAPHY mainnet is 3 weeks old) |
| C3 | qosf/awesome-quantum-software | — | — | — | CONTRIBUTING: "Make sure the software project is developed open-source" | **not eligible** (BUSL-1.1) |
| C4 | sobolevn/awesome-cryptography | — | — | — | Libraries, theory and tools; a chain is out of scope | **refused** (not a fit) |
| C5 | Open Quantum Safe (liboqs users) | — | — | — | ZETAPHY uses Cloudflare CIRCL (Go) and `@noble/post-quantum` (JS), not liboqs | **not applicable** |
| C6 | CryptoSlate "Post-Quantum Cryptos" | K2 | Their coin pages | — | Tracks listed coins | **not eligible yet** (ZTPHY is not on a price tracker) |
| C7 | CoinGecko category "Quantum-resistant" | K2 | Comes with a CoinGecko listing | — | — | **not eligible yet** (see F16) |
| C8 | RootData (rootdata.com) project database | K2, K6 | Their "submit project" page | not verified | Site not opened; it lists many quantum-resistant L1s | **not verified** |
| C9 | Balance0014/post-quantum-blockchains (map of chains using post-quantum signatures) | K2, K3 | Issue form `new-project.yml`, no fork | free | Maintainer replies within 2 days; every claim needs a primary source. Status given: opt-in on mainnet | **open** (form sent 2026-12-08) |
| C10 | QuantumAllianceFoundation/quantumalliance.foundation (chain registry) | K2, K3 | PR adding one entry to `registry/data/blockchains.toml` | free | Entry says transactions = `post-quantum-ready`, consensus = `quantum-aware` (the less ready value, as their rules ask when unsure) | **open** (PR opened 2026-12-08) |

**C1: veorq/awesome-post-quantum**, the block to add after the `Zcash:` group:

```markdown
ZETAPHY:

* [ZETAPHY quantum readiness: from 55 to 100](https://github.com/pospos191-alt/zetaphy/blob/main/docs/QUANTUM-READINESS.md) - Cosmos SDK + EVM chain where accounts can be controlled by **ML-DSA-44** keys and every block vote carries an ML-DSA-44 signature next to ed25519; a scored inventory of what is still classical
```

PR title `Add ZETAPHY to Blockchains`. PR body: one sentence on what the page is, then the risk sentence.

**C2: bro256**, their format `- [Title](URL) - Short description. Organization/Author. Month Day, Year.`:

```markdown
- [ZETAPHY quantum readiness: from 55 to 100](https://github.com/pospos191-alt/zetaphy/blob/main/docs/QUANTUM-READINESS.md) - Scored inventory of a Cosmos SDK + EVM chain's quantum exposure: ML-DSA-44 accounts, hybrid ML-DSA-44 + ed25519 block votes, and what still depends on CometBFT, wallets and other chains. ZETAPHY. Dec 8, 2026.
```

---

## 5. Blockchain security and scam-detection lists

| ID | Target | Showcases | Method and URL | Cost | Activity / rules checked | Status |
|---|---|---|---|---|---|---|
| D1 | saeidshirazi/Awesome-Smart-Contract-Security | K6, K8 | PR to `README.md`, section **Tools → Runtime Monitoring & Scam Detection** | free | Active (2026-11-29). The section takes free token checkers | **closed without a comment** by the maintainer (2026-12-08); do not resubmit |
| D2 | ahmet/awesome-web3, section Risk Management | K6 (or K12 once in a store) | PR, section **Risk Management**; one link per PR | free | Active (2026-11-30) | **open** (PR #982 opened 2026-12-08) |
| D3 | Quillhash/Web3-Security-Tools, Rug Checker Tools | K6 | PR to `README.md`, section **Rug Checker Tools** | free | Active (2026-08-25). README: "you can create a pull request" | **open** (PR opened 2026-12-08) |
| D4 | Quillhash/Web3-Security-Tools, Browser Extensions | K12 | Same repo, section **Browser Extensions** (separate PR) | free | Same | **not eligible yet** (needs a store link: G1–G3) |
| D5 | fabionoth/awesome-web3-security | K6 | PR to `README.md`, section **Tools → Other tools** | free | Active (2026-08-27) | **open** (PR opened 2026-12-08) |
| D6 | Cyfrin/awesome-web3-security | K6 | Same line, section **Other tools** | free | Fork of D5; last commit 2026-05-18 | **to do** (optional; D5 is upstream) |
| D7 | disclose/diodb (disclose.io directory) | K13 | PR editing `program-list.json`, then run their `jq` format command; CI validates | free | Active (2026-11-09). Needs a public policy and a public intake channel named in it. SECURITY.md has both | **to do** |
| D8 | LSRFinance/awesome-web3-rug-check | — | — | — | Last commit 2023-10-19 | **inactive** |
| D9 | crytic/awesome-ethereum-security | — | — | — | Last commit 2020-05-17 | **inactive** |
| D10 | Anugrahsr/Awesome-web3-Security | — | — | — | Its tools section only points to Quillhash (D3) | **refused** (no tool list; use D3) |
| D11 | Immunefi / HackenProof bug-bounty platforms | K13 | Platform onboarding | platform fees / funded rewards | Rewards are not funded yet | **not eligible yet** |
| D12 | Revoke.cash network support | K1 | PR to RevokeCash/revoke.cash (`packages/core/lib/chains/…`, a logo, a Cypress test wallet with approvals) | free | Active (2026-12-07). README needs: chain on ethereum-lists (done) **and** an RPC that serves `eth_getLogs` over the full history, or an Etherscan-compatible explorer API | **to do after checking** that `eth_getLogs` over the full history works on the public RPC |
| D13 | immunefi-team/Web3-Security-Library | K6 | PR to `Tools/README.md` | free | Activity not checked | **not verified** |

**D1: saeidshirazi/Awesome-Smart-Contract-Security:**

```markdown
* [Neuro](https://neuro.sawasdeecoin.com/web/) - Free token contract checker for Ethereum, BNB Chain, Base and Arbitrum: reports what the owner can do (mint, blacklist, fees, pause), with public reports, an RSS feed, an MCP server and an on-chain ThreatRegistry; accuracy published, including weak spots.
```

**D2: ahmet/awesome-web3**, Risk Management (title `Add Neuro`):

```markdown
- [Neuro](https://neuro.sawasdeecoin.com/web/) - Free token contract checker for Ethereum, BNB Chain, Base and Arbitrum that reports mint, blacklist, fee and pause powers before you buy, with public reports and an MCP server.
```

**D3: Quillhash**, Rug Checker Tools:

```markdown
- [Neuro token checker](https://neuro.sawasdeecoin.com/web/)
```

**D4: Quillhash**, Browser Extensions (only once a store link exists):

```markdown
- [Neuro Guard](<store link>)
```

**D5/D6: fabionoth or Cyfrin**, Other tools:

```markdown
* [Neuro](https://neuro.sawasdeecoin.com/web/) - Free checker that reports what a token contract allows (mint, blacklist, fees, pause) on Ethereum, BNB Chain, Base and Arbitrum, with public reports and an MCP server.
```

**D7: disclose/diodb**: add this object to `program-list.json`, then run
`jq --indent 3 -s '.[] | unique_by(.program_name)' < program-list.json > _ && mv _ program-list.json`:

```json
{
   "program_name": "ZETAPHY",
   "policy_url": "https://github.com/pospos191-alt/zetaphy/blob/main/SECURITY.md",
   "contact_url": "https://github.com/pospos191-alt/zetaphy/security/advisories/new",
   "launch_date": "",
   "offers_bounty": "partial",
   "offers_swag": false,
   "hall_of_fame": "https://github.com/pospos191-alt/zetaphy/blob/main/docs/BUG_BOUNTY.md",
   "safe_harbor": "partial",
   "public_disclosure": "",
   "pgp_key": "",
   "hiring": "",
   "securitytxt_url": "",
   "preferred_languages": "en, th",
   "policy_url_status": "alive"
}
```

`offers_bounty: partial` is honest: the on-chain bounty holds 1,000 ZTPHY, and the USD targets are not funded.
`safe_harbor: partial` is honest too: BUG_BOUNTY.md says it binds only the maintainers. Before sending, check that
GitHub private vulnerability reporting is switched on, or the `contact_url` gives a 404. Leave `securitytxt_url`
empty while the security.txt mailbox is not monitored (SECURITY.md says so).

---

## 6. EVM and Cosmos chain and developer directories

| ID | Target | Showcases | Method and URL | Cost | Activity / rules checked | Status |
|---|---|---|---|---|---|---|
| E1 | ethereum-lists/chains (chainlist.org, chainid.network and the apps that read it) | K1 | PR | free | — | **done** (mainnet 3659, RPC, icon) |
| E2 | cosmos/chain-registry (cosmos.directory, Leap and other Cosmos apps that read it) | K1 | PR | free | — | **done**. Apps pick it up on their own schedule (not verified per app) |
| E3 | chainapsis/keplr-chain-registry | K1 | PR | free | — | **done** |
| E4 | cosmos/awesome-cosmos (block explorer) | K21 | PR #188 | free | Last commit 2024-11-19, so review may not come | **open** |
| E5 | wevm/viem `viem/chains` (also used by wagmi) | K1, K15 | PR: new file `src/chains/definitions/zetaphy.ts`, an export line in `src/chains/index.ts` (alphabetical, after `zetachain`), and a changeset | free | Active (2026-12-08). Must-haves: chain merged in ethereum-lists (**done**), unique id, name, native currency, credible public RPC. Multicall3 is nice-to-have and "must be verified" on an explorer; ZETAPHY's explorer has no contract verification, so leave it out if they ask | **to do** |
| E6 | alloy-rs/chains (Foundry / Alloy named chains) | K1, K15 | PR: add to `registry/manual.json`, then run `uv run python scripts/update-registry.py` and commit the generated files | free | Active (2026-12-05); chains were added 2026-11-24 and 2026-11-26 | **to do** (needs a local run of their script) |
| E7 | sourcifyeth/sourcify-chains (Sourcify contract verification) | K15 | PR: add `"3659": { "sourcifyName": "ZETAPHY" }` to `additional-chains.json`, branch name `add-chain-3659`, so their "Test New Chain" workflow runs | free | Active (2026-12-08; chains added the same week). Their docs also mention test contracts; read https://docs.sourcify.dev/docs/chain-support/ first | **to do** |
| E8 | Cosmostation (CosmosLabsKR/chainlist) | K1 | PR; files ready in `zetaphy-chain/listings/cosmostation/` | free | Their README: assets of unverified networks may not be merged | **to do** (may wait) |
| E9 | ping.pub explorer | K1 | PR | free | Needs "10+ independent validators" | **not eligible yet** (1 validator) |
| E10 | Mintscan | K1 | Through Cosmostation (E8) | not verified | — | **not verified** |
| E11 | ahmet/awesome-web3, section SDK | K11 | PR, section **SDK**; one link per PR | free | Active | **open** (PR #983 opened 2026-12-08) |
| E12 | ConsenSys/ethereum-developer-tools-list | — | — | — | Last commit 2025-03-09 | **inactive** |
| E13 | GitHub topics on the repository | all | Owner: repo page, gear icon next to "About", add topics | free | GitHub topic pages list repos by topic | **to do** (owner, 1 minute) |

**E5: viem**, file `src/chains/definitions/zetaphy.ts`:

```ts
import { defineChain } from '../../utils/chain/defineChain.js'

export const zetaphy = /*#__PURE__*/ defineChain({
  id: 3659,
  name: 'ZETAPHY',
  nativeCurrency: { decimals: 18, name: 'ZETAPHY', symbol: 'ZTPHY' },
  rpcUrls: {
    default: { http: ['https://rpc.sawasdeecoin.com'] },
  },
  blockExplorers: {
    default: {
      name: 'ZETAPHY Explorer',
      url: 'https://explorer.sawasdeecoin.com/?network=mainnet',
    },
  },
})
```

In `src/chains/index.ts`: `export { zetaphy } from './definitions/zetaphy.js'`. Changeset (`pnpm changeset`,
patch): `Added ZETAPHY chain.` PR title `Add ZETAPHY chain`. Put the risk sentence in the PR body.

**E6: alloy-rs/chains**, the entry for `registry/manual.json` (block time and Etherscan fields left out: ZETAPHY
has no Etherscan-compatible API, and the block time was not measured for this pack):

```json
{
  "chainId": 3659,
  "internalId": "Zetaphy",
  "name": "zetaphy",
  "nativeCurrencySymbol": "ZTPHY"
}
```

**E7: Sourcify**, `additional-chains.json`:

```json
"3659": { "sourcifyName": "ZETAPHY" }
```

**E11: ahmet/awesome-web3**, SDK (title `Add ZETAPHY SDK`):

```markdown
- [ZETAPHY SDK](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-sdk) - Zero-dependency JS SDK to read Neuro's on-chain threat flags and badges for a contract and request a fresh token check, for browsers and Node 18+.
```

**E13: GitHub topics:** `mcp-server`, `model-context-protocol`, `post-quantum`, `ml-dsa`, `cosmos-sdk`, `evm`,
`web3-security`, `scam-detection`, `browser-extension`, `blockchain`.

---

## 7. Wallets, token registries and dApp directories

| ID | Target | Showcases | Method and URL | Cost | Rules / notes | Status |
|---|---|---|---|---|---|---|
| F1 | TokenPocket (TP-Lab/networklist-org) | K1 | PR, file ready in `zetaphy-chain/listings/tokenpocket/` | **donation required** (amount on help.tokenpocket.pro; not refunded) | See listings/README.md | **to do** (paid; owner decides) |
| F2 | Trust Wallet assets | K1 | Their paid process | **paid** | — | **not yet** (fee) |
| F3 | Rabby / DeBank | K1 | Form not found | — | FORMS.md | **not verified** |
| F4 | OKX Wallet | K1 | Form not found | — | FORMS.md | **not verified** |
| F5 | Bitget Wallet | K1 | Form not found; Bitget's exchange listing page is a different thing | — | FORMS.md | **not verified** |
| F6 | SafePal dApp browser | hub | Form https://forms.gle/Tqxy6dHhhhR6CvS9A (from SafePal's GitHub docs) | free | Lists the hub, not the chain; may be refused if SafePal does not support the chain | **to do** |
| F7 | DappRadar | K6, K18 | Free: developer dashboard (dappradar.com/developers), then "Submit project". Needs name, 250×250 logo, category, website, short text ≤ 160 characters, full description, contracts | free (fast-track is paid: do not buy) | ZETAPHY chain is likely not tracked. Use only the real ZTPHY contracts on BNB Chain and Base | **to do** |
| F8 | Base Ecosystem (base.org/ecosystem) | K6, K18 | Form https://forms.gle/hJhc2PqfAsQp86YL8 (base/web is archived and says PRs are no longer accepted) | free | Their data uses `category: infra`, `subcategory: security` | **to do** |
| F9 | BNB Chain DappBay | K6, K18 | dappbay.bnbchain.org: connect a wallet, then "Submit-Dapps" | not stated | Supports BSC, opBNB and Greenfield | **to do** (form not verified) |
| F10 | Alchemy Dapp Store | K6 | https://www.alchemy.com/dapps/submit | free | Guidelines exclude "new and untested" projects | **to do** (low chance) |
| F11 | Binance Web3 Wallet dApp listing | K18 | developers.binance.com "self-listing" | not verified | — | **not verified** |
| F12 | GeckoTerminal token info | ZTPHY info | "Update token info" on the pool page; needs the BscScan/BaseScan ownership signature | not verified | SUBMISSIONS.md | **to do** (cost not verified) |
| F13 | BscScan / BaseScan token info | ZTPHY info | Explorer token-update form | free | docs/TOKEN-LISTING.md steps 3–5 | **to do** |
| F14 | DEX Screener "Enhanced Token Info" | — | — | **paid** | — | **not recommended** |
| F15 | DefiLlama | — | PR to DefiLlama-Adapters | free | Needs TVL to show | **not eligible yet** |
| F16 | CoinGecko | — | Form | free | Needs real trading. Pool liquidity is about $103 | **not eligible yet: do not apply** |
| F17 | CoinMarketCap | — | Form | free | Same as F16 | **not eligible yet: do not apply** |

**F7: DappRadar** (name `Neuro by ZETAPHY`, category Other / Security, chains BNB Chain and Base, contract
`0x68aa0f0144605024eCe1aDccFCC1626352779569` on both):

- Short (≤ 160): `Free checker that says what a token's contract allows (mint, blacklist, fees, pause) before you buy. Ethereum, BNB Chain, Base and Arbitrum.`
- Full: `Neuro checks a token's smart contract and reports what its owner can do: mint more, block holders, change fees or pause trading. Reports are public, refreshed every 6 hours, and also reachable from AI assistants (MCP), an SDK and an RSS feed. Results are automated code analysis, not advice. Neuro is part of ZETAPHY, a post-quantum EVM chain.` Then the risk sentence.

**F8: Base Ecosystem form**: name `Neuro by ZETAPHY`; URL https://neuro.sawasdeecoin.com/web/; category Infra,
subcategory Security; description:
`Free checker that says what a Base token's contract allows (mint, blacklist, fees, pause) before you buy, with public reports and an MCP server for AI agents.`
Then the risk sentence if the form has a notes field.

**F6 / F9 / F10:** use the hub long description in
[DIRECTORIES.md](../zetaphy-chain/listings/DIRECTORIES.md#main-entry-the-hub). It already ends with the risk sentence.
Add one line: "ZTPHY can cross to BNB Smart Chain and Base through the Saphan bridge vaults (live on chain; web page
coming)."

---

## 8. Browser-extension stores (Neuro Guard, K12)

Upload file: `cd zetaphy-extension && npm run zip` makes `dist/neuro-guard-0.1.0.zip`. The texts are in
[SUBMISSIONS.md](SUBMISSIONS.md#browser-extension-neuro-guard).

| ID | Store | Method | Cost | Notes | Status |
|---|---|---|---|---|---|
| G1 | Firefox Add-ons (addons.mozilla.org/developers) | Upload the zip; category Privacy & Security | free | Source: not minified, same as the zip | **disabled by Mozilla** (submitted 2026-11-29; v0.1.0 Restricted; reason in Review History, not yet read) |
| G2 | Microsoft Edge Add-ons (Partner Center) | Register (free; a GitHub-linked Microsoft account works), upload the same zip | free | — | **to do** |
| G3 | Chrome Web Store | Developer registration, then upload | **$5 once** | Single purpose and permission texts are in SUBMISSIONS.md | **to do** (owner pays) |
| G4 | Opera add-ons (addons.opera.com) | Upload form; no "Opera" in the title | fee not verified | Reviews can take weeks | **to do** (optional) |

Store summary, ≤ 132 characters (Chrome's limit): `See what a token's contract allows before you buy: Neuro's check on DEX Screener, PancakeSwap, Uniswap and explorers.`

After G1–G3 are live: send D4 (Quillhash Browser Extensions) and change D2 to the Neuro Guard store link if wanted.

---

## 9. Search engines (owner steps only)

| ID | Where | What to do | Cost | Status |
|---|---|---|---|---|
| H1 | Google Search Console | Add `https://neuro.sawasdeecoin.com` and `https://app.sawasdeecoin.com` (DNS TXT in Cloudflare); submit `reports/sitemap.xml` and `sitemap.xml` | free | **to do** |
| H2 | Bing Webmaster Tools | "Import from Google Search Console" | free | **to do** |
| H3 | IndexNow (Bing, Yandex, Seznam, Naver) | Already pinged after every deploy | free | **done** |

---

## 10. Order of work

1. G1, G2 (free stores), then H1, H2 and E13 (minutes each).
2. A3 Glama, add the Glama badge to `zetaphy-mcp/README.md`, then A4. Also A9, A11, A12, A13, A14, A15.
3. D1, D2, D3, D5, D7, B1, C1, E11. These are one PR each, all with one-line entries.
4. E5 viem, E7 Sourcify, E6 alloy (these need a local check or test run).
5. F7, F8, F9, F6 forms; A5, A8 forms.
6. Later: D4 (after a store link), E9 (10+ validators), F15 (TVL), F16 and F17 (real trading), A17 (Dockerfile and licence), A20/B2/B4 (stars).

Every PR body ends with the risk sentence. If a reviewer asks for an audit, independent validators or traction,
answer honestly and do not argue.
