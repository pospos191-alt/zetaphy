// The Firefox build: its manifest (event page with common.js then background.js, gecko id, Firefox 140,
// data_collection_permissions) and background.js really starting as a Firefox event page (no importScripts there,
// common.js loaded first by the manifest), with a stand-in for the extension APIs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { firefoxManifest } from "../scripts/firefox-manifest.mjs";

const m = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

test("Firefox manifest: event page scripts in order, gecko settings, the rest as in the Chrome manifest", () => {
  const f = firefoxManifest(m);
  assert.deepEqual(f.background, { scripts: ["src/common.js", "src/background.js"] });
  assert.equal(f.browser_specific_settings.gecko.id, "swd-guard@sawasdeecoin.com");
  assert.equal(f.browser_specific_settings.gecko.strict_min_version, "140.0");
  assert.deepEqual(f.browser_specific_settings.gecko.data_collection_permissions, { required: ["browsingActivity"] });
  assert.equal(f.minimum_chrome_version, undefined);
  for (const k of ["version", "permissions", "host_permissions", "optional_host_permissions", "content_scripts", "content_security_policy", "action", "icons"]) assert.deepEqual(f[k], m[k], k);
  assert.equal(m.background.service_worker, "src/background.js", "the Chrome / Edge manifest keeps its service worker");
  assert.equal(m.browser_specific_settings, undefined);
});

test("background.js starts as a Firefox event page (no importScripts, common.js loaded before it)", () => {
  const listener = () => ({ addListener() {}, removeListener() {}, hasListener: () => false });
  const api = new Proxy({}, { get: (_, k) => (k === "getURL" ? (p) => `moz-extension://x/${p}` : new Proxy(listener, { get: (t, kk) => (kk in t() ? t()[kk] : listener()), apply: () => Promise.resolve({}) })) });
  const chrome = new Proxy({}, { get: () => api });
  const ctx = vm.createContext({ chrome, console, fetch: async () => ({ ok: true, json: async () => ({}) }), setTimeout, URL, Date });
  ctx.self = ctx; ctx.globalThis = ctx;
  assert.equal(typeof ctx.importScripts, "undefined");
  for (const f of firefoxManifest(m).background.scripts) vm.runInContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), ctx, { filename: f });
  assert.ok(ctx.SWDG && typeof ctx.SWDG.validAddress === "function", "common.js set SWDG for background.js");
});
