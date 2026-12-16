// ZETAPHY daily security check: lockfile parsing, the node checks (against a stand-in node), the OSV match, when it
// alerts, and the issue text (no markup or @mentions from outside text).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findLockfiles, npmPackages, cargoPackages, checkNode, selfScan, toMarkdown } from '../scripts/zetaphy-selfscan.js';
import { OSV_API } from '../src/chainsec.js';

test('npm lockfiles v3 and v1, and Cargo.lock: registry packages only', () => {
  assert.deepEqual(npmPackages({ lockfileVersion: 3, packages: {
    '': { name: 'app' }, 'node_modules/lodash': { version: '4.17.20' }, 'node_modules/a/node_modules/@scope/b': { version: '1.0.0', dev: true },
    'node_modules/ws': { link: true }, 'packages/x': { version: '0.0.1' },
  } }), [{ eco: 'npm', name: 'lodash', v: '4.17.20', dev: false }, { eco: 'npm', name: '@scope/b', v: '1.0.0', dev: true }]);
  assert.deepEqual(npmPackages({ lockfileVersion: 1, dependencies: { minimist: { version: '1.2.5', dependencies: { x: { version: '2.0.0', dev: true } } }, local: { version: 'file:../local' } } }),
    [{ eco: 'npm', name: 'minimist', v: '1.2.5', dev: false }, { eco: 'npm', name: 'x', v: '2.0.0', dev: true }]);
  const cargo = `version = 3\n\n[[package]]\nname = "serde"\nversion = "1.0.200"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n\n[[package]]\nname = "mine"\nversion = "0.1.0"\n\n[[package]]\nname = "gitdep"\nversion = "0.2.0"\nsource = "git+https://github.com/x/y#abc"\n`;
  assert.deepEqual(cargoPackages(cargo), [{ eco: 'crates.io', name: 'serde', v: '1.0.200', dev: false }]);
});

function repo() {
  const root = mkdtempSync(join(tmpdir(), 'selfscan-'));
  mkdirSync(join(root, 'web', 'node_modules', 'x'), { recursive: true });
  mkdirSync(join(root, 'audit', 'fixtures'), { recursive: true });
  mkdirSync(join(root, 'target'), { recursive: true });
  writeFileSync(join(root, 'web', 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages: { 'node_modules/lodash': { version: '4.17.20' }, 'node_modules/mocha-ish': { version: '1.0.0', dev: true } } }));
  writeFileSync(join(root, 'web', 'node_modules', 'x', 'package-lock.json'), '{}');
  writeFileSync(join(root, 'audit', 'fixtures', 'package-lock.json'), '{}');
  writeFileSync(join(root, 'target', 'Cargo.lock'), '');
  writeFileSync(join(root, 'Cargo.lock'), '[[package]]\nname = "serde"\nversion = "1.0.200"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n');
  return root;
}

test('lockfiles are found, skipping node_modules, target and fixtures', () => {
  const root = repo();
  assert.deepEqual(findLockfiles(root).map((f) => f.slice(root.length + 1)), ['Cargo.lock', 'web/package-lock.json']);
});

const VULNS = {
  'GHSA-lodash-0001': { id: 'GHSA-lodash-0001', summary: 'Prototype pollution <script>@everyone | x', database_specific: { severity: 'HIGH' }, affected: [{ package: { ecosystem: 'npm', name: 'lodash' }, ranges: [{ events: [{ introduced: '0' }, { fixed: '4.17.21' }] }] }] },
  'GHSA-mocha-0001': { id: 'GHSA-mocha-0001', summary: 'ReDoS', database_specific: { severity: 'HIGH' }, affected: [{ package: { ecosystem: 'npm', name: 'mocha-ish' }, ranges: [{ events: [{ introduced: '0' }, { fixed: '1.0.1' }] }] }] },
  'GHSA-comet-0001': { id: 'GHSA-comet-0001', summary: 'Crash', database_specific: { severity: 'MODERATE' }, affected: [{ package: { ecosystem: 'Go', name: 'github.com/cometbft/cometbft' }, ranges: [{ events: [{ introduced: '0' }, { fixed: '0.38.15' }] }] }] },
};
const AFFECTS = { 'npm|lodash|4.17.20': ['GHSA-lodash-0001'], 'npm|mocha-ish|1.0.0': ['GHSA-mocha-0001'], 'Go|github.com/cometbft/cometbft|0.38.12': ['GHSA-comet-0001'] };

/** A stand-in ZETAPHY node + OSV. `exposed` serves admin_ and lists an unsafe CometBFT route. */
function world({ exposed = false, osvDown = false } = {}) {
  const asked = [];
  return async (url, init = {}) => {
    asked.push(url);
    if (url.startsWith(OSV_API)) {
      if (osvDown) return { ok: false, status: 503, json: async () => ({}) };
      if (url.endsWith('/querybatch')) return { ok: true, json: async () => ({ results: JSON.parse(init.body).queries.map((q) => ({ vulns: (AFFECTS[`${q.package.ecosystem}|${q.package.name}|${q.version}`] ?? []).map((id) => ({ id })) })) }) };
      const v = VULNS[decodeURIComponent(url.split('/vulns/')[1])];
      return v ? { ok: true, json: async () => v } : { ok: false, status: 404 };
    }
    const u = new URL(url);
    if (init.method === 'POST') {
      const { method } = JSON.parse(init.body);
      const r = { eth_chainId: '0xe4b', web3_clientVersion: 'zetaphyd/v0.5.0', rpc_modules: exposed ? { eth: '1.0', admin: '1.0' } : undefined, eth_accounts: [] }[method];
      return { ok: true, json: async () => (r === undefined ? { id: 1, error: { message: 'method not allowed' } } : { id: 1, result: r }) };
    }
    if (u.pathname === '/rest/cosmos/base/tendermint/v1beta1/node_info') {
      return { ok: true, status: 200, text: async () => JSON.stringify({ default_node_info: { version: '0.38.12' }, application_version: { name: 'zetaphyd', version: 'v0.5.0', cosmos_sdk_version: 'v0.53.4', build_deps: [
        { path: 'github.com/cometbft/cometbft', version: 'v0.38.12', sum: 'h1:a' }, { path: 'github.com/cosmos/cosmos-sdk', version: 'v0.53.4', sum: '' }, { path: 'golang.org/x/net', version: 'v0.33.0', sum: 'h1:n' },
      ] } }) };
    }
    if (u.pathname === '/rpc/') return exposed ? { ok: true, status: 200, text: async () => '<a href="//x/status">status</a><a href="//x/unsafe_flush_mempool">unsafe_flush_mempool</a>' } : { ok: false, status: 403, text: async () => '' };
    if (u.pathname === '/rpc/net_info') return { ok: false, status: 403, text: async () => '' };
    return { ok: false, status: 404, text: async () => '' };
  };
}
const EP = [{ name: 'test node', evm: 'https://node.test', rest: 'https://node.test/rest', comet: 'https://node.test/rpc' }];

test('node checks: a closed node passes; the binary\'s whole Go list is read, forks marked', async () => {
  const n = await checkNode(EP[0], { fetchImpl: world() });
  const by = Object.fromEntries(n.checks.map((c) => [c.what, c]));
  assert.equal(by['EVM JSON-RPC answers'].result, 'chain 3659');
  assert.equal(by.rpc_modules.sev, 'ok');
  assert.equal(by.eth_accounts.result, 'none');
  assert.equal(by['CometBFT RPC routes'].sev, 'ok');
  assert.equal(by['CometBFT /net_info'].sev, 'ok');
  assert.deepEqual(n.goPkgs, [
    { eco: 'Go', name: 'github.com/cometbft/cometbft', v: 'v0.38.12' },
    { eco: 'Go', name: 'github.com/cosmos/cosmos-sdk', v: 'v0.53.4', f: true },
    { eco: 'Go', name: 'golang.org/x/net', v: 'v0.33.0' },
  ]);
  const bad = await checkNode(EP[0], { fetchImpl: world({ exposed: true }) });
  assert.deepEqual(bad.checks.filter((c) => c.sev === 'high').map((c) => c.what), ['admin_ namespace served', 'CometBFT RPC routes']);
});

test('the whole check: runtime high alerts, dev-only high does not, node advisories listed; issue text is plain', async () => {
  const root = repo();
  const r = await selfScan({ root, endpoints: EP, fetchImpl: world(), now: Date.parse('2026-12-16T05:00:00Z') });
  assert.equal(r.lookup, true);
  assert.deepEqual(r.counts, { lockfiles: 2, packages: 3, nodeModules: 3 });
  assert.deepEqual(r.node.map((f) => `${f.id} ${f.fix}`), ['GHSA-comet-0001 0.38.15']);
  assert.deepEqual(r.deps.map((f) => `${f.id} dev=${f.dev} ${f.files.join(',')}`), ['GHSA-lodash-0001 dev=false web/package-lock.json', 'GHSA-mocha-0001 dev=true web/package-lock.json']);
  assert.equal(r.alert, true, 'lodash is a runtime dependency');
  const md = toMarkdown(r);
  assert.match(md, /Something needs action/);
  assert.match(md, /\| high \| lodash 4\.17\.20 \| \[GHSA-lodash-0001\]\(https:\/\/osv\.dev\/vulnerability\/GHSA-lodash-0001\): Prototype pollution script everyone x \| 4\.17\.21 \|/);
  assert.ok(!/<script>|@everyone/.test(md), 'no markup or mention from advisory text');
  assert.match(md, /development-only dependencies \(1\)/);

  // only the dev dependency vulnerable: no alert
  writeFileSync(join(root, 'web', 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages: { 'node_modules/lodash': { version: '4.17.21' }, 'node_modules/mocha-ish': { version: '1.0.0', dev: true } } }));
  const quiet = await selfScan({ root, endpoints: EP, fetchImpl: world() });
  assert.equal(quiet.alert, false);
  assert.match(toMarkdown(quiet), /Nothing rated high/);
  // an exposed node alerts by itself
  const exposed = await selfScan({ root, endpoints: EP, fetchImpl: world({ exposed: true }) });
  assert.equal(exposed.alert, true);
  // OSV down: said plainly, no alert from advisories
  const down = await selfScan({ root, endpoints: EP, fetchImpl: world({ osvDown: true }) });
  assert.equal(down.lookup, false);
  assert.match(toMarkdown(down), /did not run/);
});
