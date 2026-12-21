#!/usr/bin/env bash
# reproduce-release.sh: rebuild zetaphyd from the published sources and compare it, byte for byte, with a release
# binary (docs/VERIFY-RUNNING-NODE.md). Runs as an ordinary user; needs git, Go (any >= 1.21: it fetches the pinned
# toolchain through GOTOOLCHAIN, checked against Go's checksum database), make, gcc and jq. Ubuntu 24.04 on the same
# architecture as the binary, like the release runners; another C compiler can give other bytes (cgo).
#
#   bash zetaphy-chain/reproduce-release.sh --setup zetaphy-chain/setup-node.sh --expect <zetaphyd file | 64-hex sha256>
#        [--work <empty dir>]   (default: a new temporary directory)
#
# Steps: the Cosmos EVM tag and commit pinned in setup-node.sh (the commit is checked), the ZETAPHY changes applied by
# setup-node.sh --patch-source, `make install` with the release's version flag (<upstream>-zetaphy.<12 hex of
# setup-node.sh>). The release workflow (.github/workflows/release-zetaphyd.yml, job reproduce) runs this script on
# every release and publishes nothing unless the two builds match.
# The Go module cache is always RELEASE_GOMODCACHE below, as in the release build: wasmvm links with
# -Wl,-rpath,${SRCDIR}, so the module cache's absolute path is written into the binary (-trimpath does not remove it)
# and another path gives other bytes.
# Exit: 0 same bytes, 1 different, 2 usage or build error.
set -euo pipefail

# The same path as .github/workflows/release-zetaphyd.yml (job build, env GOMODCACHE).
RELEASE_GOMODCACHE=/tmp/zetaphyd-release-gomod
SETUP=""; EXPECT=""; WORK=""
while [ $# -gt 0 ]; do
  case "$1" in
    --setup) SETUP=$2; shift 2 ;;
    --expect) EXPECT=$2; shift 2 ;;
    --work) WORK=$2; shift 2 ;;
    -h|--help) sed -n '2,18p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
[ -f "$SETUP" ] || { echo "--setup <setup-node.sh> is required" >&2; exit 2; }
SETUP=$(readlink -f "$SETUP")
if [[ "$EXPECT" =~ ^[0-9a-f]{64}$ ]]; then want=$EXPECT
elif [ -f "$EXPECT" ]; then want=$(sha256sum "$EXPECT" | cut -d' ' -f1)
else echo "--expect <zetaphyd file or its 64-hex sha256> is required" >&2; exit 2
fi
for t in git go make gcc jq; do command -v "$t" >/dev/null || { echo "needs $t" >&2; exit 2; }; done

# the quoted value only: a pin line may end in a comment (GO_VERSION="1.26.11"   # why)
pin() { sed -n "s/^$1=\"\\([^\"]*\\)\".*/\\1/p" "$SETUP" | head -1; }
tag=$(pin COSMOS_EVM_TAG); commit=$(pin COSMOS_EVM_COMMIT); gov=$(pin GO_VERSION)
[ -n "$tag" ] && [[ "$commit" =~ ^[0-9a-f]{40}$ ]] || { echo "setup-node.sh pins no Cosmos EVM tag/commit" >&2; exit 2; }
short=$(sha256sum "$SETUP" | cut -c1-12)
version="${tag#v}-zetaphy.$short"

WORK=${WORK:-$(mktemp -d)}
mkdir -p "$WORK"; WORK=$(readlink -f "$WORK")
src="$WORK/cosmos-evm"
rm -rf "$src" "$WORK/bin"
echo "source: cosmos/evm $tag ($commit) + setup-node.sh $short; version $version; in $WORK"
git clone -q --depth 1 --branch "$tag" https://github.com/cosmos/evm.git "$src" 2>/dev/null
[ "$(git -C "$src" rev-parse HEAD)" = "$commit" ] || { echo "the tag $tag is not the pinned commit $commit" >&2; exit 2; }
export GOTOOLCHAIN="go${gov:-$(go env GOVERSION | sed 's/^go//')}" GOBIN="$WORK/bin" GOFLAGS="${GOFLAGS:-}"
export GOMODCACHE="$RELEASE_GOMODCACHE"   # the path ends up in the binary (rpath): the same as the release build
bash "$SETUP" --patch-source "$src" >/dev/null
(cd "$src" && make install LDFLAGS="-X github.com/cosmos/cosmos-sdk/version.Version=$version" >/dev/null) \
  || { echo "build failed" >&2; exit 2; }
got=$(sha256sum "$WORK/bin/evmd" | cut -d' ' -f1)
echo "rebuilt:  $got"
echo "expected: $want"
if [ "$got" = "$want" ]; then echo "SAME: the release binary is exactly what these sources build"; exit 0; fi
echo "DIFFERENT: the rebuilt binary is not the release binary" >&2
exit 1
