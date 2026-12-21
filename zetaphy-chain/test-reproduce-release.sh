#!/usr/bin/env bash
# reproduce-release.sh and the release workflow build with the same Go module cache path (it is written into the
# binary through wasmvm's -Wl,-rpath,${SRCDIR}), and reproduce-release.sh reads setup-node.sh's pins without the
# comments after them. No build, no network.
set -euo pipefail
cd "$(dirname "$0")/.."
S=zetaphy-chain/reproduce-release.sh; W=.github/workflows/release-zetaphyd.yml
fail() { echo "FAIL: $*"; exit 1; }

script_path=$(sed -n 's/^RELEASE_GOMODCACHE=\(.*\)$/\1/p' "$S")
[ -n "$script_path" ] || fail "no RELEASE_GOMODCACHE in $S"
grep -q 'export GOMODCACHE="$RELEASE_GOMODCACHE"' "$S" || fail "$S does not build with RELEASE_GOMODCACHE"
build_path=$(awk '/^  build:/{b=1} /^  reproduce:/{b=0} b && /^      GOMODCACHE:/{print $2}' "$W")
[ "$build_path" = "$script_path" ] || fail "build job GOMODCACHE ($build_path) is not the script's ($script_path)"
reproduce=$(awk '/^  reproduce:/{r=1;next} /^  [a-z]+:$/{r=0} r' "$W")
! grep -q 'GOMODCACHE' <<<"$(grep -v '^ *#' <<<"$reproduce")" || fail "the reproduce job sets its own GOMODCACHE"
echo "ok same module cache path: $script_path"

# pin(): the quoted value only, a comment after it is not part of the value
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
printf 'COSMOS_EVM_TAG="v0.7.3"\nGO_VERSION="1.26.11"               # why\nGO_VERSION="9.9"\n' > "$T/setup-node.sh"
eval "$(grep '^pin()' "$S")"
SETUP="$T/setup-node.sh"
[ "$(pin GO_VERSION)" = 1.26.11 ] || fail "pin GO_VERSION gave '$(pin GO_VERSION)'"
[ "$(pin COSMOS_EVM_TAG)" = v0.7.3 ] || fail "pin COSMOS_EVM_TAG"
echo "ok pin() reads the quoted value only"
echo "all reproduce-release cases passed"
