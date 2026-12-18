# Neuro Chain Security: published vulnerabilities and visible risks of every chain

*Thai: [NEURO-CHAIN-SECURITY.th.md](NEURO-CHAIN-SECURITY.th.md)*

Owner request of 2026-12-16: Neuro should also scan chains for bugs and vulnerabilities. This adds a security part
to the [Chain Scanner](CHAIN-SCAN-AIRDROP.md) (page: <https://neuro.sawasdeecoin.com/web/chains.html>) and a daily
self-check of ZETAPHY.

| Part | What | Where | Status |
|---|---|---|---|
| 1 | Node software versions matched with published advisories (OSV.dev), every chain | `src/chainsec.js`, daily scan + live scan | **built** |
| 2 | Risks visible from outside: risky RPC namespaces, node-held accounts, Nakamoto coefficient, stalled chain | `src/chainsec.js`, `src/chainscan.js` | **built** |
| 3 | ZETAPHY only: every lockfile + the running node's whole Go dependency list + public node settings, daily, with an issue | `scripts/zetaphy-selfscan.js`, `.github/workflows/zetaphy-security-daily.yml` | **built** |
| 4 | ZETAPHY only: finding **new** bugs in our own code (invariants, fuzzing) and checking our contracts' invariants on the live chains every day | see Part 4 | **built** (2026-12-17) |
| — | Bridge and core contracts of other chains through Neuro's contract checker | — | not built: the registries do not list bridge addresses, and a hand-made list would be guesswork |

## Scope: what Neuro does and does not do

- **Only answers that the endpoints give to anyone.** No attack, no port scan, no fuzzing, nothing signed or sent.
  The EVM side calls only the read methods in `EVM_READ` (`src/chainscan.js`); the Cosmos side only GETs.
- Active testing (fuzzing, attack simulation) is for ZETAPHY itself, or a chain whose owners ask for it in writing.
  It is not part of this scan.

## Part 1: versions against published advisories

What each chain's node says about its software:

- **EVM:** `web3_clientVersion` (for example `Geth/v1.14.11-stable/...`, `bor/v1.5.3/...`, `erigon/2.60.10/...`).
- **Cosmos:** `node_info` → `application_version.build_deps`, the Go modules the binary was built with: Cosmos SDK,
  CometBFT / Tendermint, ibc-go, wasmd / wasmvm, iavl, Evmos / Cosmos EVM, go-ethereum, packet-forward middleware.
  Without `build_deps`, the reported Cosmos SDK version is used.

These are looked up in [OSV.dev](https://osv.dev), the free open vulnerability database that collects GitHub
Security Advisories and the Go vulnerability database. Each match shows the advisory id (and CVE), its severity,
a one-line summary, the version that fixes it on that release line, and a link to the advisory.

Details that keep it honest:
- **Severity** is the database's own rating (critical/high → high, moderate → medium, low → low), else the CVSS v3
  base score (7+ high, 4+ medium). Without either it shows "not rated"; nothing is rated up.
- The same problem often has two ids (GO-… and GHSA-…). They are merged into one line.
- **Modified copies are not matched.** Go records no checksum for a module that a `replace` swapped for a fork, and a
  version with a custom suffix (`v0.50.10-lsm`) or a commit pseudo-version is a custom build. Those are listed as
  "modified copy: advisories cannot be matched", because matching them would be guessing either way.
- **The name "Geth" is reused** by many modified clients (BNB Chain, op-geth, Avalanche, Celo...). A `Geth/` answer is
  matched to go-ethereum only on the chains that run go-ethereum itself (Ethereum, Sepolia, Holesky, Hoodi); on BNB
  Chain it is matched to bnb-chain/bsc; elsewhere it is shown as a modified copy.
- Clients OSV has no package for (Nethermind, Besu, Reth...) show their version with "no advisory database for this client".
- The daily job asks OSV once for every chain together (one batch, each advisory fetched once). A new high-severity
  advisory on a chain appears in "Recent changes". If OSV cannot be reached, the record says "the lookup did not run";
  it never says "nothing found" then.

## Part 2: risks visible from outside

| Finding | Rating | Why |
|---|---|---|
| Public RPC serves `engine_`, `admin_`, `personal_`, `miner_` | high | the consensus-client port, node control, or the node's keys |
| Public RPC serves `debug_`, `clique_` | medium | heavy calls, signer control |
| Public RPC serves `txpool_` | low | shows pending transactions |
| Public RPC holds accounts (`eth_accounts` not empty) | high | the node keeps keys |
| 1 validator holds over 1/3 of the vote | high | one party can halt the chain |
| 2–3 validators hold over 1/3 | medium | a few parties can halt the chain |
| No new block for over an hour | medium | the chain or the endpoint stopped |

The Nakamoto coefficient is counted only when the endpoint returned the whole bonded set (up to 500 validators), so
it is never computed from part of the list. It is Cosmos only: EVM chains do not publish one standard validator list.

### Disclosure

A misconfigured public endpoint of someone else's chain is an operator problem that a public list would make worse.
So:
- **The public daily file does not keep other chains' endpoint findings** (RPC namespaces, node accounts). It keeps
  versions, published advisories and chain-wide facts (validator concentration, stalled blocks), which are already
  public.
- A live scan from the browser shows everything the endpoint answered (anyone can make the same calls), with the note
  "Found on a chain that is not yours? Tell its team privately before saying it in public."
- ZETAPHY's own records (`eip155:3659`, `cosmos:zetaphy_3659-1`) keep everything.

## Part 3: ZETAPHY daily self-check

`.github/workflows/zetaphy-security-daily.yml` runs `zetaphy-neuro/scripts/zetaphy-selfscan.js` once a day
(05:13 UTC, and Actions → zetaphy-security-daily → Run workflow):

1. **Dependencies:** every `package-lock.json` and `Cargo.lock` in the repository (node_modules, target, dist and test
   fixtures skipped), looked up in OSV.dev. Development-only packages are listed separately and never alert.
2. **The running node:** on the sentry (`129-221-199-191.sslip.io`) and `rpc.sawasdeecoin.com`:
   - EVM RPC: `web3_clientVersion`, `rpc_modules` (no risky namespace should be served), `eth_accounts` (should be empty);
   - Cosmos REST `node_info`: the binary's **whole** Go dependency list, looked up in OSV.dev (modules replaced by
     our patched fork are listed as such);
   - CometBFT RPC: its route list must show no `unsafe_*` route; whether `/net_info` (peer addresses) is public.
3. **The issue:** when something rated high needs action (an advisory in the node's binary or in a runtime
   dependency, an exposed namespace, node-held accounts, an unsafe route), it opens one issue titled "ZETAPHY daily
   security check", or updates it. A later clean day comments and closes it. The full report is in the run summary
   and a 30-day artifact.

It complements, and does not replace, the weekly deep tier of `audit.yml` (npm audit, OSV-Scanner, govulncheck,
Slither and more) and Dependabot.

## Part 4: finding new bugs in ZETAPHY's own code

Parts 1 to 3 only find problems someone has already published. Owner request of 2026-12-17: also find new ones.
Four additions, all on ZETAPHY's own code (never another chain's):

| # | What | Where | When |
|---|---|---|---|
| 1 | The airdrop service, safe-token factory and Multisend (`zetaphy-create`) join the audit pipeline (Slither, Aderyn, Semgrep, SMTChecker, mutation) and get Foundry invariant suites: no list entry paid twice or wrongly, never more than the list, solvent until swept, every coin accounted for, supply equals the books, Multisend holds nothing, allowances spent exactly, a re-entering token cannot corrupt the factory | `audit/scope.json`, `zetaphy-create/audit/invariants/*.t.sol` | every PR that touches them; deep tier (1000 runs x depth 100) on Sundays |
| 2 | Long Go fuzzing of the patched chain: every `Fuzz*` target in the fork (ML-DSA verify and its precompile, the EVM-call decoder, the RPC guard's CometBFT and WebSocket parsers), found automatically, 10 minutes each | `audit/tools/go-fuzz.js`, `.github/workflows/chain-fuzz.yml` | Wednesdays 03:41 UTC, and Run workflow |
| 3 | Seeded fuzzing of the JavaScript parsers that read untrusted input: Neuro's bytecode scanner, ABI and log decoders, bech32; the hub's airdrop list, list file, Merkle proofs, amounts, checksums, wallet-finder CSV/SQL/bech32, contract return data, campaign links. Several are checked against ethers or against a second implementation | `zetaphy-neuro/test/fuzz.test.js`, `zetaphy-hub/test/fuzz.test.mjs` | every test run; longer with `FUZZ_ITERS=20000` |
| 4 | On-chain invariants of our deployed contracts on every chain they are on: recorded code hash, every campaign is the factory's own, pays at most its list, an aborted one paid no one, an open one holds what it still owes; Multisend holds no coin; every safe token is the factory's, has no owner and a supply within the cap | `zetaphy-neuro/scripts/onchain-invariants.js` (inside Part 3) | daily, with the Part 3 issue |

**What a finding does.** Item 1: a new High or Critical fails the PR's audit gate until fixed or triaged by the owner.
Item 2: a crash opens (or updates) the issue "Chain fuzzing found a crash", with the crashing input as an artifact.
Item 3: the test fails and prints the `FUZZ_SEED` and iteration that replay it. Item 4: a broken rule rated high
raises the daily issue; one rated medium (a token campaign whose token's own balance changed, coin forced onto
Multisend) is listed without raising it.

**Found so far (2026-12-17), all fixed in the same change:**
- Neuro's receipt-log reader read an address from a malformed topic (a non-hex character) instead of skipping the
  log (`zetaphy-neuro/src/tx.js`). Now any log whose topics are not 32-byte words is skipped.
- The hub's list-file reader accepted an index with a leading zero (`00`) although its own rule is "exactly the form
  the page writes" (`zetaphy-hub/airdrop-service-core.js`). It led to the same tree, so no claim was at risk; now
  refused.
- The static analysers raised four Highs on the portable airdrop contracts. Read one by one, all four are false
  positives (reasons in `audit/review-notes.md`); they need the owner's triage entries, since the deployed contracts
  cannot change without a new deployment.

## Honest limits

- **"Nothing found" is not "safe".** Only published advisories are known; a problem no one has reported is invisible.
- Many endpoints hide their version, or sit behind a load balancer that answers for several nodes.
- A fork may have fixed a published problem, or added one; neither can be seen from outside.
- This is not an audit, and the page says so on every chain.
- Fuzzing and invariants find the bugs their properties describe, within the time they run; they do not prove the
  absence of others, and they are no substitute for an external audit.
- ZETAPHY itself runs one validator and has had no external audit. Wherever its validator set is read, it is rated
  like any other chain (one validator = high).

## Cost

Free: OSV.dev's free API (no key), the existing daily scan job, and one ~2-minute GitHub-hosted run a day for the
self-check.

## Files

- `zetaphy-neuro/src/chainsec.js`: versions, OSV lookup, severity, fixes, visible risks, the published shape check.
- `zetaphy-neuro/src/chainscan.js`: reads the client version, RPC namespaces, accounts, build_deps, the bonded set.
- `zetaphy-neuro/scripts/build-chains.js`: adds `sec` to each chain and `advisories` to `chains.json`.
- `zetaphy-neuro/web/chains.*`: the Security part of each chain card, the security filter, 9 languages.
- `zetaphy-neuro/scripts/zetaphy-selfscan.js`, `.github/workflows/zetaphy-security-daily.yml`: part 3.
- Part 4: `zetaphy-create/audit/invariants/`, `zetaphy-create/foundry.toml`, `audit/scope.json`,
  `audit/tools/go-fuzz.js` (+ `audit/test/go-fuzz.test.js`), `.github/workflows/chain-fuzz.yml`,
  `zetaphy-neuro/test/fuzz.test.js`, `zetaphy-hub/test/fuzz.test.mjs`, `zetaphy-neuro/scripts/onchain-invariants.js`
  (+ `test/invariants.test.js`).
- Tests: `test/chainsec.test.js`, `test/selfscan.test.js`, `test/chainscan.test.js`, `test/chains.e2e.js` (stand-in
  nodes and a stand-in OSV, no network).
