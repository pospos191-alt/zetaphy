#!/bin/bash
# setup-node.sh installs a prebuilt zetaphyd (ZETAPHYD_BIN) only when it is a binary of the signed release built from
# that very setup-node.sh: listed with its SHA-256 in the release's SHA256SUMS, next to the RELEASE.json that
# SHA256SUMS lists and that names this script's SHA-256 (docs/VERIFY-RUNNING-NODE.md). Runs that block of
# setup-node.sh alone, with stand-ins, for each case.
#   bash zetaphy-chain/test-prebuilt-gate.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
awk '/^if \[ -n "\$ZETAPHYD_BIN" \]; then$/{f=1} f{print} /^elif \[ ! -x "\$BIN" \]/{exit}' "$here/setup-node.sh" \
  | sed '$d' > "$T/snippet.sh"
echo 'fi' >> "$T/snippet.sh"
grep -q 'ZETAPHY_UNVERIFIED_BIN' "$T/snippet.sh" || { echo "FAIL: the prebuilt check was not found in setup-node.sh"; exit 1; }
printf 'the setup-node.sh of this release\n' > "$T/setup-node.sh"
me=$(sha256sum "$T/setup-node.sh" | cut -d' ' -f1)
release() { # release <dir> <binary content> <setup sha256>: a release directory as join-validator.sh leaves it
  rm -rf "$1"; mkdir -p "$1"
  printf '%s' "$2" > "$1/zetaphyd-linux-amd64"
  jq -n --arg s "$3" '{tag: "zetaphyd-0123456789ab", setup_node_sha256: $s}' > "$1/RELEASE.json"
  (cd "$1" && sha256sum zetaphyd-linux-amd64 RELEASE.json > SHA256SUMS)
}
run() { # run <ZETAPHYD_BIN> [VAR=value ...] -> INSTALLED if the block let it through
  local bin=$1; shift
  ( cd "$T"; SELF=$T/setup-node.sh; ZETAPHYD_BIN=$bin; logger() { :; }
    for kv in "$@"; do export "${kv?}"; done
    set -euo pipefail; . ./snippet.sh; echo INSTALLED ) 2>&1
}
expect() { # expect <case> <INSTALLED|refused> <output>
  case $2 in
    INSTALLED) grep -q '^INSTALLED$' <<<"$3" || { echo "FAIL: $1: refused: $3"; exit 1; } ;;
    *) ! grep -q '^INSTALLED$' <<<"$3" && grep -q '^refused:' <<<"$3" || { echo "FAIL: $1: installed: $3"; exit 1; } ;;
  esac
  echo "ok $1"
}
R=$T/lib
release "$R" 'good binary' "$me"
out=$(run "$R/zetaphyd-linux-amd64"); expect 'the release of this setup-node.sh' INSTALLED "$out"
grep -q 'release zetaphyd-0123456789ab, built from this setup-node.sh' <<<"$out" || { echo "FAIL: no release line: $out"; exit 1; }

release "$R" 'good binary' "$me"; printf 'swapped binary' > "$R/zetaphyd-linux-amd64"
expect 'a binary swapped after download' refused "$(run "$R/zetaphyd-linux-amd64")"

release "$R" 'good binary' "$me"; jq '.setup_node_sha256 = "x"' "$R/RELEASE.json" > "$R/r" && mv "$R/r" "$R/RELEASE.json"
expect 'a RELEASE.json changed after download' refused "$(run "$R/zetaphyd-linux-amd64")"

release "$R" 'good binary' "$(printf 'b%.0s' $(seq 1 64))"
expect 'the release of another setup-node.sh' refused "$(run "$R/zetaphyd-linux-amd64")"

mkdir -p "$T/loose"; printf 'any binary' > "$T/loose/zetaphyd"
expect 'a binary with no release next to it' refused "$(run "$T/loose/zetaphyd")"

out=$(run "$T/loose/zetaphyd" ZETAPHY_UNVERIFIED_BIN=1); expect 'on purpose: ZETAPHY_UNVERIFIED_BIN=1' INSTALLED "$out"
grep -q '^WARNING: ZETAPHY_UNVERIFIED_BIN=1' <<<"$out" || { echo "FAIL: no warning: $out"; exit 1; }
echo "all prebuilt-gate cases passed"
