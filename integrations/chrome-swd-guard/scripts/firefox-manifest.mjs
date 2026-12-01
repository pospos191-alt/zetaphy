// Firefox's manifest for SWD Guard, from manifest.json (Chrome / Edge): Firefox runs the background as an event page,
// so background.scripts loads common.js then background.js (background.js skips importScripts there); the gecko
// settings give the add-on id, the Firefox version (140: data_collection_permissions) and the data it sends
// (the token address of the page: browsingActivity, as PRIVACY.md says). Printed to stdout (scripts/zip.sh).
import { readFileSync } from 'node:fs';

export function firefoxManifest(m) {
  const sw = m.background.service_worker;
  const dir = sw.slice(0, sw.lastIndexOf('/') + 1);
  const out = { ...m, background: { scripts: [`${dir}common.js`, sw] } };
  delete out.minimum_chrome_version;
  out.browser_specific_settings = {
    gecko: { id: 'swd-guard@sawasdeecoin.com', strict_min_version: '140.0', data_collection_permissions: { required: ['browsingActivity'] } },
  };
  return out;
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const m = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  process.stdout.write(JSON.stringify(firefoxManifest(m), null, 2) + '\n');
}
