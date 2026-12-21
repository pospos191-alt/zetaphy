#!/usr/bin/env bash
# check-running-node.sh: which published source does a ZETAPHY node run? (docs/VERIFY-RUNNING-NODE.md)
#
# Anyone, from anywhere (needs curl, jq, sha256sum):
#   bash zetaphy-chain/check-running-node.sh [--rest https://rpc.sawasdeecoin.com/rest] [--repo pospos191-alt/zetaphy]
#     1. the node's public node_info: its version must name a release, <upstream>-zetaphy.<12 hex>, and its commit
#        must be the Cosmos EVM commit that release pins;
#     2. that release's RELEASE.json (published, Sigstore-signed with the binaries; verify-release.sh checks the
#        signature) names the setup-node.sh it was built from: the file at the release's commit must have that SHA-256,
#        and its first 12 hex must be the ones in the version;
#     3. it prints the commands to rebuild that release yourself (reproduce-release.sh) and to check its signature.
# The node operator, on the node (adds the strongest link: the bytes that are actually running):
#   sudo bash zetaphy-chain/check-running-node.sh --local
#     the SHA-256 of the running zetaphyd process's executable (/proc/<pid>/exe) must be listed in that release's
#     SHA256SUMS. Publish the output; anyone can compare it with the release.
# Offline (tests): --node-info <file> --release-json <file> --setup-file <file> [--sums <file>] [--exe <file>]
# Exit: 0 everything matches, 1 something does not, 2 could not check.
set -euo pipefail

REST="https://rpc.sawasdeecoin.com/rest"; REPO="pospos191-alt/zetaphy"; LOCAL=""
NODE_INFO=""; RELEASE_JSON=""; SETUP_FILE=""; SUMS=""; EXE=""
DL="https://github.com"; RAW="https://raw.githubusercontent.com"
while [ $# -gt 0 ]; do
  case "$1" in
    --rest) REST=${2%/}; shift 2 ;;
    --repo) REPO=$2; shift 2 ;;
    --local) LOCAL=1; shift ;;
    --node-info) NODE_INFO=$2; shift 2 ;;
    --release-json) RELEASE_JSON=$2; shift 2 ;;
    --setup-file) SETUP_FILE=$2; shift 2 ;;
    --sums) SUMS=$2; shift 2 ;;
    --exe) EXE=$2; shift 2 ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
[[ "$REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || { echo "--repo owner/name" >&2; exit 2; }
for t in curl jq sha256sum; do command -v "$t" >/dev/null || { echo "needs $t" >&2; exit 2; }; done
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
fail=0
ok() { echo "  ok    $*"; }
bad() { echo "  NO    $*"; fail=1; }
get() { curl -fsSL --max-time 30 --proto '=https' "$1" -o "$2"; }

echo "1. what the node says it runs"
if [ -z "$NODE_INFO" ]; then
  NODE_INFO=$T/node_info.json
  [ -n "$LOCAL" ] && REST=${LOCAL_REST:-http://127.0.0.1:1317}
  if [ -n "$LOCAL" ]; then curl -fsS --max-time 15 "$REST/cosmos/base/tendermint/v1beta1/node_info" -o "$NODE_INFO" \
    || { echo "could not read node_info at $REST" >&2; exit 2; }
  else get "$REST/cosmos/base/tendermint/v1beta1/node_info" "$NODE_INFO" || { echo "could not read node_info at $REST" >&2; exit 2; }
  fi
fi
version=$(jq -r '.application_version.version // empty' "$NODE_INFO")
commit=$(jq -r '.application_version.git_commit // empty' "$NODE_INFO")
gover=$(jq -r '.application_version.go_version // empty' "$NODE_INFO")
echo "  version $version; commit $commit; $gover"
if [[ ! "$version" =~ -zetaphy\.([0-9a-f]{12})$ ]]; then
  bad "the version does not name a release (<upstream>-zetaphy.<12 hex>): the node runs a binary built before releases were named, or not from these sources"
  exit 1
fi
short=${BASH_REMATCH[1]}; tag="zetaphyd-$short"
ok "names the release $tag"

echo "2. the release and its source"
if [ -z "$RELEASE_JSON" ]; then
  RELEASE_JSON=$T/RELEASE.json
  get "$DL/$REPO/releases/download/$tag/RELEASE.json" "$RELEASE_JSON" || { bad "no published release $tag (RELEASE.json)"; exit 1; }
fi
rtag=$(jq -r '.tag // empty' "$RELEASE_JSON"); rcommit=$(jq -r '.commit // empty' "$RELEASE_JSON")
rsetup=$(jq -r '.setup_node_sha256 // empty' "$RELEASE_JSON")
[ "$rtag" = "$tag" ] && ok "RELEASE.json is the release $tag" || bad "RELEASE.json is for $rtag, not $tag"
[ "${rsetup:0:12}" = "$short" ] && ok "built from setup-node.sh ${rsetup:0:16}…" || bad "RELEASE.json names setup-node.sh ${rsetup:0:12}, not $short"
if [ -z "$SETUP_FILE" ]; then
  [[ "$rcommit" =~ ^[0-9a-f]{40}$ ]] || { bad "RELEASE.json names no commit"; exit 1; }
  SETUP_FILE=$T/setup-node.sh
  get "$RAW/$REPO/$rcommit/zetaphy-chain/setup-node.sh" "$SETUP_FILE" || { bad "setup-node.sh at $rcommit could not be read"; exit 1; }
fi
[ "$(sha256sum "$SETUP_FILE" | cut -d' ' -f1)" = "$rsetup" ] \
  && ok "setup-node.sh at commit ${rcommit:0:12} is that file (sources: zetaphy-chain/setup-node.sh, which pins and patches Cosmos EVM)" \
  || bad "setup-node.sh at commit ${rcommit:0:12} is not the file the release names"
pinned=$(sed -n 's/^COSMOS_EVM_COMMIT="\([^"]*\)".*/\1/p' "$SETUP_FILE" | head -1)
[ -n "$pinned" ] && [ "$commit" = "$pinned" ] && ok "the node's commit is the Cosmos EVM commit that file pins" \
  || bad "the node's commit ($commit) is not the pinned Cosmos EVM commit ($pinned)"

if [ -n "$LOCAL" ] || [ -n "$EXE" ]; then
  echo "3. the bytes that are running (operator)"
  if [ -z "$EXE" ]; then
    pid=$(pgrep -xo zetaphyd || true)
    [ -n "$pid" ] || { bad "no running zetaphyd process"; exit 1; }
    EXE=/proc/$pid/exe
  fi
  if [ -z "$SUMS" ]; then SUMS=$T/SHA256SUMS; get "$DL/$REPO/releases/download/$tag/SHA256SUMS" "$SUMS" || { bad "no SHA256SUMS for $tag"; exit 1; }; fi
  run=$(sha256sum "$EXE" | cut -d' ' -f1)
  file=$(awk -v h="$run" '$1 == h { sub(/^\*/, "", $2); print $2; exit }' "$SUMS")
  echo "  running zetaphyd sha256 $run"
  [ -n "$file" ] && ok "it is $file of $tag" || bad "it is not a binary of $tag (built on this machine, or another build)"
  if [ -z "$file" ] && [ -n "$LOCAL" ]; then
    echo "  (a node built from source runs its own bytes; rebuild check: reproduce-release.sh --expect $EXE)"
  fi
fi

echo
echo "Rebuild it yourself (Ubuntu 24.04, same architecture), then compare:"
echo "  git clone https://github.com/$REPO && cd zetaphy && git checkout $rcommit"
echo "  bash zetaphy-chain/reproduce-release.sh --setup zetaphy-chain/setup-node.sh --expect <zetaphyd-linux-amd64 of $tag>"
echo "Check the release's signature: bash zetaphy-chain/verify-release.sh --dir <download of $tag> --arch amd64"
[ "$fail" = 0 ] && echo "RESULT: the node names release $tag and it ties to the published source" \
  || echo "RESULT: something does not match (NO lines above)"
exit "$fail"
