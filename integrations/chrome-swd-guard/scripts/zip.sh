#!/bin/sh
# Builds the upload files:
#   dist/swd-guard-<version>.zip          Chrome Web Store and Edge Add-ons (background.service_worker)
#   dist/swd-guard-firefox-<version>.zip  Firefox Add-ons (an event page: background.scripts = common.js, background.js;
#                                         browser_specific_settings.gecko with the id and data_collection_permissions)
# Only what the extension needs goes in (manifest, _locales, icons, src, data); no tests, scripts, docs, store/
# images, node_modules or hidden / editor files. The script fails if anything else ends up in either zip.
set -eu
cd "$(dirname "$0")/.."
node scripts/check.mjs
node --test test/common.test.mjs >/dev/null
VERSION=$(node -p "require('./manifest.json').version")
mkdir -p dist
rm -f dist/swd-guard-*.zip
pack() { # $1 = output zip, $2 = directory holding manifest.json
  (cd "$2" && zip -q -X -D "$OLDPWD/$1" manifest.json)
  zip -q -r -X -D "$1" _locales icons src data -x '*/.*' '.*' '*~' '*.swp' '*.orig' '*.map'
  BAD=$(unzip -Z1 "$1" | grep -Ev '^(manifest\.json|_locales/|icons/|src/|data/)' || true)
  BAD="$BAD$(unzip -Z1 "$1" | grep -E '(^|/)\.|\.(md|mjs|py|sh)$' || true)"
  if [ -n "$BAD" ]; then echo "unexpected files in $1:" >&2; echo "$BAD" >&2; exit 1; fi
  echo "wrote $1 ($(wc -c < "$1") bytes)"
}
pack "dist/swd-guard-$VERSION.zip" .
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
node scripts/firefox-manifest.mjs > "$TMP/manifest.json"
pack "dist/swd-guard-firefox-$VERSION.zip" "$TMP"
