#!/bin/sh
# Builds the upload files: dist/neuro-guard-firefox-<version>.zip (Firefox Add-ons: background.scripts, gecko settings)
# and dist/neuro-guard-chromium-<version>.zip (Chrome Web Store, Edge Add-ons: background.service_worker only; Edge
# refuses background.scripts under MV3, and the service worker loads detect.js itself with importScripts).
# Only what the extension needs goes in (manifest, icons, src); the script fails if anything else ends up in either.
set -eu
cd "$(dirname "$0")/.."
node scripts/check.mjs
node --test test/extension.test.mjs >/dev/null
VERSION=$(node -p "require('./manifest.json').version")
mkdir -p dist
rm -f dist/neuro-guard-*.zip
pack() { # $1 = output zip, $2 = directory holding manifest.json
  (cd "$2" && zip -q -X -D "$OLDPWD/$1" manifest.json)
  zip -q -r -X -D "$1" icons src -x '*/.*' '.*' '*~' '*.swp' '*.orig' '*.map'
  BAD=$(unzip -Z1 "$1" | grep -Ev '^(manifest\.json|icons/icon(16|32|48|128)\.png|src/(detect|background|content)\.js)$' || true)
  if [ -n "$BAD" ]; then echo "unexpected files in $1:" >&2; echo "$BAD" >&2; exit 1; fi
  echo "wrote $1 ($(wc -c < "$1") bytes)"
}
pack "dist/neuro-guard-firefox-$VERSION.zip" .
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
node -e '
  const m = require("./manifest.json");
  m.background = { service_worker: m.background.service_worker };
  delete m.browser_specific_settings;
  require("fs").writeFileSync(process.argv[1] + "/manifest.json", JSON.stringify(m, null, 2) + "\n");
' "$TMP"
pack "dist/neuro-guard-chromium-$VERSION.zip" "$TMP"
