# Verify which code a ZETAPHY node runs

*Thai: [VERIFY-RUNNING-NODE.th.md](VERIFY-RUNNING-NODE.th.md)*

Question from a public tracker (2026-12-17): *"The setup script also accepts a prebuilt program, so the running node
can't be tied to the published code."* This page explains how the link now works and how far it reaches.

## The chain of links

| # | Link | Who can check it | How |
|---|---|---|---|
| 1 | The source is public: `zetaphy-chain/setup-node.sh` pins Cosmos EVM (tag and commit) and applies every ZETAPHY change | anyone | read the file at the release's commit |
| 2 | A release binary is exactly what that source builds | anyone with Ubuntu 24.04 | `reproduce-release.sh` (below); the release workflow builds every binary twice, from fresh clones in different directories, and signs nothing unless the two are byte for byte equal |
| 3 | The release was made by this repository's workflow on `main`, not uploaded by hand | anyone | Sigstore build provenance: `verify-release.sh`, or `gh attestation verify` |
| 4 | A node installs only that release's binary | the operator; written in the code | `setup-node.sh` refuses a prebuilt `ZETAPHYD_BIN` unless it sits next to its release's `SHA256SUMS` (listing it) and `RELEASE.json` (naming that very `setup-node.sh`). `join-validator.sh` no longer installs an unsigned prebuilt: without a signed release, the node compiles from source |
| 5 | The running node says which release it is | anyone | its public `node_info` version is `<upstream>-zetaphy.<12 hex>`: the release `zetaphyd-<12 hex>`. `check-running-node.sh` ties it to the release and the source |
| 6 | The bytes that are running are that release's binary | the operator, who publishes the result | `sudo bash zetaphy-chain/check-running-node.sh --local`: the SHA-256 of `/proc/<pid>/exe` must be listed in the release's `SHA256SUMS` |

## Commands

From anywhere:

```bash
git clone https://github.com/pospos191-alt/zetaphy && cd zetaphy
bash zetaphy-chain/check-running-node.sh                       # mainnet's public node (rpc.sawasdeecoin.com)
bash zetaphy-chain/check-running-node.sh --rest https://<another node>/rest
```

Rebuild a release yourself (Ubuntu 24.04, same architecture; 15 to 60 minutes; 2 GB RAM):

```bash
R=zetaphyd-<12 hex>                                            # the release the node names
curl -fsSLO https://github.com/pospos191-alt/zetaphy/releases/download/$R/zetaphyd-linux-amd64
git checkout "$(curl -fsSL https://github.com/pospos191-alt/zetaphy/releases/download/$R/RELEASE.json | jq -r .commit)"
bash zetaphy-chain/reproduce-release.sh --setup zetaphy-chain/setup-node.sh --expect zetaphyd-linux-amd64
```

The script builds with the Go module cache at `/tmp/zetaphyd-release-gomod`, as the release build does: wasmvm writes
that absolute path into the binary (rpath), so another path gives other bytes.

On the node, by its operator:

```bash
sudo bash zetaphy-chain/check-running-node.sh --local
```

## What this proves, and what it does not

- Links 1 to 3 are checkable by anyone without trusting the project: the source is public, the build is reproducible
  and the signature is from GitHub's OIDC, not a key the project holds.
- Link 5 is what the node **says**. A dishonest operator could build another binary with the same version text. Link 6
  is the operator's own measurement, published. Neither is a proof from outside, and both are only as strong as the
  operator's honesty.
- What makes it strong is more people running nodes: anyone who runs a node from the release and stays in consensus
  with the validator shows that the validator's blocks follow that code's rules. ZETAPHY still has **one validator**.
- The cgo part of the build (CosmWasm's libwasmvm, linked) can give other bytes with another C compiler; reproduce on
  Ubuntu 24.04, like the release runners.
- Status (2026-12-17): the chain-registry listing records release `zetaphyd-d9844796c709` for mainnet (not re-checked on
  the node for this page), built before releases named themselves in
  the version, so link 5 shows nothing for it yet. It does once the validator installs the first release built with
  this change (a normal binary update: no chain upgrade, no change to consensus).
- This is not an audit.

## Files

`zetaphy-chain/reproduce-release.sh`, `zetaphy-chain/check-running-node.sh`, `zetaphy-chain/setup-node.sh` (stage 4:
the prebuilt check and the version flag), `zetaphy-chain/join-validator.sh` (no unsigned prebuilt),
`.github/workflows/release-zetaphyd.yml` (jobs build, reproduce, sign, release). Tests:
`zetaphy-chain/test-prebuilt-gate.sh`, `zetaphy-chain/test-check-running-node.sh` (in `security.yml`).
