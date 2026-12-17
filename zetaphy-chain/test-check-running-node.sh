#!/bin/bash
# check-running-node.sh against stand-in files (no network): a node whose version names the release, whose commit is
# the pinned one and whose running bytes are in SHA256SUMS passes; each mismatch is reported and fails.
#   bash zetaphy-chain/test-check-running-node.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
C=c3ae9067a7eadcdea55a5192226916deb44c71c4
printf 'COSMOS_EVM_TAG="v0.7.3"\nCOSMOS_EVM_COMMIT="%s"\n' "$C" > "$T/setup-node.sh"
S=$(sha256sum "$T/setup-node.sh" | cut -d' ' -f1); short=${S:0:12}
printf 'release binary' > "$T/zetaphyd-linux-amd64"
info() { jq -n --arg v "$1" --arg c "$2" '{application_version: {name: "evmd", version: $v, git_commit: $c, go_version: "go version go1.26.11 linux/amd64"}}' > "$T/ni.json"; }
rel() { jq -n --arg t "$1" --arg s "$2" '{tag: $t, commit: "0123456789abcdef0123456789abcdef01234567", setup_node_sha256: $s}' > "$T/rel.json"; }
(cd "$T" && sha256sum zetaphyd-linux-amd64 > SHA256SUMS)
chk() { bash "$here/check-running-node.sh" --node-info "$T/ni.json" --release-json "$T/rel.json" --setup-file "$T/setup-node.sh" --sums "$T/SHA256SUMS" "$@" 2>&1; }
expect() { # expect <case> <0|1> <output> <exit>
  [ "$4" = "$2" ] || { echo "FAIL: $1 (exit $4, wanted $2): $3"; exit 1; }; echo "ok $1"; }

info "0.7.3-zetaphy.$short" "$C"; rel "zetaphyd-$short" "$S"
set +e; out=$(chk --exe "$T/zetaphyd-linux-amd64"); rc=$?; set -e
expect 'names the release, pinned commit, running bytes in the release' 0 "$out" "$rc"
grep -q 'it is zetaphyd-linux-amd64 of zetaphyd-' <<<"$out" || { echo "FAIL: no binary line: $out"; exit 1; }

info "0.7.3" "$C"
set +e; out=$(chk); rc=$?; set -e; expect 'a version that names no release' 1 "$out" "$rc"

info "0.7.3-zetaphy.$short" "ffffffffffffffffffffffffffffffffffffffff"
set +e; out=$(chk); rc=$?; set -e; expect 'another Cosmos EVM commit' 1 "$out" "$rc"

info "0.7.3-zetaphy.$short" "$C"; rel "zetaphyd-$short" "$(printf 'a%.0s' $(seq 1 64))"
set +e; out=$(chk); rc=$?; set -e; expect 'a release built from another setup-node.sh' 1 "$out" "$rc"

rel "zetaphyd-$short" "$S"; printf 'built elsewhere' > "$T/other"
set +e; out=$(chk --exe "$T/other"); rc=$?; set -e; expect 'running bytes that are not the release binary' 1 "$out" "$rc"
echo "all check-running-node cases passed"
