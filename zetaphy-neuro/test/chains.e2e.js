// Browser test for web/chains.html: the daily scan file and every chain RPC are answered by stand-ins (no network).
//   CHROMIUM_PATH=/opt/pw-browsers/chromium node --test test/chains.e2e.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { runScan } from '../scripts/build-chains.js';
import { fromEvmRegistry, fromCosmosRegistry, KNOWN_CONTRACTS } from '../src/chainscan.js';

const PORT = 18090;
let server; let browser; let store;
const T = () => Math.floor(Date.now() / 1000);
const hex = (n) => `0x${n.toString(16)}`;

function evmAnswer(chainId, { modern = true, stalled = false, modules = { eth: '1.0', net: '1.0' } } = {}) {
  const head = stalled ? T() - 7200 : T() - 1;
  const height = 100000;
  const block = (n) => ({ number: hex(n), timestamp: hex(head - (height - n) * 2), transactions: ['0x1', '0x2'], ...(modern ? { baseFeePerGas: '0x1', withdrawalsRoot: '0x0', excessBlobGas: '0x0', requestsHash: '0x0' } : {}) });
  return ({ method, params }) => {
    if (method === 'eth_chainId') return hex(chainId);
    if (method === 'eth_getBlockByNumber') return params[0] === 'latest' ? block(height) : params[0] === 'finalized' ? (modern ? block(height - 64) : null) : block(Number(BigInt(params[0])));
    if (method === 'eth_gasPrice') return hex(1_500_000_000);
    if (method === 'eth_call') { if (!modern) throw new Error('invalid opcode'); return '0x'; }
    if (method === 'eth_getBalance') return '0x0';
    if (method === 'eth_getCode') return params[0] === KNOWN_CONTRACTS.multicall3 ? '0x60' : '0x';
    if (method === 'rpc_modules') return modules;
    if (method === 'eth_accounts') return [];
    throw new Error('no');
  };
}
const NODES = {
  'https://rpc.base.test': evmAnswer(8453, { modules: { eth: '1.0', debug: '1.0' } }), 'https://rpc.etc.test': evmAnswer(61, { modern: false }),
  'https://rpc.new.test': evmAnswer(424242), 'https://rpc.zetaphy.test': evmAnswer(3659, { modules: { eth: '1.0', admin: '1.0' } }),
};
// A stand-in OSV.dev: Cosmos SDK 0.50.9 has one high-severity advisory.
const OSV_VULN = { id: 'GHSA-aaaa-bbbb-cccc', aliases: ['CVE-2025-1111'], summary: 'Chain halt in x/bank', database_specific: { severity: 'HIGH' }, affected: [{ package: { ecosystem: 'Go', name: 'github.com/cosmos/cosmos-sdk' }, ranges: [{ events: [{ introduced: '0.50.0' }, { fixed: '0.50.11' }] }] }] };
function osvAnswer(url, body) {
  if (url.endsWith('/querybatch')) return { results: JSON.parse(body).queries.map((q) => ({ vulns: q.package.name === 'github.com/cosmos/cosmos-sdk' && q.version === '0.50.9' ? [{ id: OSV_VULN.id }] : [] })) };
  if (url.endsWith(`/vulns/${OSV_VULN.id}`)) return OSV_VULN;
  return null;
}
function cosmosAnswer(path) {
  const head = T() - 3;
  const header = (h) => ({ block: { header: { chain_id: 'osmosis-1', height: String(h), time: new Date((head - (5000 - h) * 6) * 1000).toISOString() }, data: { txs: ['a'] } } });
  if (path.endsWith('/blocks/latest')) return header(5000);
  const m = path.match(/\/blocks\/(\d+)$/); if (m) return header(Number(m[1]));
  if (path.endsWith('/node_info')) return { application_version: { name: 'osmosis', version: '31.0.0', cosmos_sdk_version: 'v0.50.9', build_deps: [{ path: 'github.com/cosmos/cosmos-sdk', version: 'v0.50.9', sum: 'h1:x' }] } };
  if (path.endsWith('/module_versions')) return { module_versions: [{ name: 'wasm' }, { name: 'ibc' }, { name: 'tokenfactory' }] };
  if (path.includes('/validators')) return { pagination: { total: '150' } };
  if (path.includes('/channels')) return { pagination: { total: '420' } };
  return null;
}

async function nodeFetch(url, init = {}) {
  if (url.startsWith('https://api.osv.dev/')) { const a = osvAnswer(url, init.body); return a ? { ok: true, json: async () => a } : { ok: false, status: 404 }; }
  if (init.method === 'POST') {
    const fn = NODES[url.replace(/\/+$/, '')]; if (!fn) throw new TypeError('fetch failed');
    const b = JSON.parse(init.body);
    let out;
    try { out = { jsonrpc: '2.0', id: b.id, result: fn(b) }; } catch (e) { out = { jsonrpc: '2.0', id: b.id, error: { message: e.message } }; }
    return { ok: true, json: async () => out };
  }
  if (new URL(url).hostname === 'lcd.osmo.test') { const a = cosmosAnswer(new URL(url).pathname); return a ? { ok: true, json: async () => a } : { ok: false, status: 501 }; }
  return { ok: false, status: 404 };
}

async function launch() {
  try { return await chromium.launch({ headless: true }); } catch {
    return chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium' });
  }
}

before(async () => {
  const evm = [
    fromEvmRegistry({ name: 'Base', chainId: 8453, rpc: ['https://rpc.base.test'], nativeCurrency: { symbol: 'ETH', decimals: 18 }, explorers: [{ url: 'https://basescan.org' }], parent: { type: 'L2', chain: 'eip155-1' } }),
    fromEvmRegistry({ name: 'Ethereum Classic', chainId: 61, rpc: ['https://rpc.etc.test'], nativeCurrency: { symbol: 'ETC', decimals: 18 } }),
    fromEvmRegistry({ name: 'ZETAPHY', chainId: 3659, rpc: ['https://rpc.zetaphy.test'], nativeCurrency: { symbol: 'ZTPHY', decimals: 18 } }),
    fromEvmRegistry({ name: 'Dead Chain', chainId: 999001, rpc: ['https://rpc.dead.test'] }),
    fromEvmRegistry({ name: 'Foo Sepolia', chainId: 999002, rpc: ['https://rpc.dead.test'] }),
  ];
  const cosmos = [fromCosmosRegistry({ chain_id: 'osmosis-1', pretty_name: 'Osmosis', network_type: 'mainnet', apis: { rest: [{ address: 'https://lcd.osmo.test' }] }, codebase: { cosmwasm: { enabled: true } } })];
  const day1 = await runScan({ evm, cosmos, fetchImpl: nodeFetch, now: Date.now() - 86400_000 });
  // yesterday Ethereum Classic had no Multicall3 code (so today's scan records it as a change)
  day1.chains.find((c) => c.id === 61).scan.contracts.multicall3 = false;
  store = await runScan({ evm, cosmos, prev: day1, fetchImpl: nodeFetch });
  server = spawn(process.execPath, ['scripts/serve.js', String(PORT)], { stdio: 'pipe' });
  await new Promise((r) => server.stdout.once('data', r));
  browser = await launch();
});
after(async () => { await browser?.close(); server?.kill(); });

async function open({ withData = true, viewport, osvDown = false } = {}) {
  const ctx = await browser.newContext({ viewport: viewport ?? { width: 1100, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.route('**/chains/chains.json', (r) => (withData ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(store) }) : r.fulfill({ status: 404, body: 'not found' })));
  await page.route(/^https:\/\/(rpc|lcd)\.[a-z.]+\.test\//, async (r) => {
    const req = r.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, accept', 'access-control-allow-methods': 'GET, POST' };
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    let res;
    try { res = await nodeFetch(req.url(), { method: req.method(), body: req.postData() }); } catch { return r.abort('connectionfailed'); }
    if (!res.ok) return r.fulfill({ status: res.status ?? 404, headers: cors, body: '' });
    return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(await res.json()) });
  });
  await page.route(/^https:\/\/api\.osv\.dev\//, async (r) => {
    const req = r.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, accept', 'access-control-allow-methods': 'GET, POST' };
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const a = osvDown ? null : osvAnswer(req.url(), req.postData());
    return a ? r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(a) }) : r.fulfill({ status: osvDown ? 503 : 404, headers: cors, body: '' });
  });
  await page.goto(`http://localhost:${PORT}/web/chains.html`);
  return { page, errors, ctx };
}

test('chain scanner: tiles, filters, a chain\'s details, live rescan, scan by name and by URL, changes, 9 languages, phone', async () => {
  const { page, errors, ctx } = await open();
  await page.waitForFunction(() => document.getElementById('nChains').textContent !== '–');
  assert.equal(await page.textContent('#nChains'), '6');
  assert.equal(await page.textContent('#nLive'), '4');
  assert.equal(await page.textContent('#nDown'), '2');

  // default filter = mainnets: the testnet is hidden; live chains first
  const names = await page.$$eval('#list .chain .nm', (ns) => ns.map((n) => n.textContent));
  assert.ok(!names.includes('Foo Sepolia'));
  assert.deepEqual(names.slice(-1), ['Dead Chain']);
  await page.selectOption('#fCap', 'prague');
  assert.deepEqual((await page.$$eval('#list .chain .nm', (ns) => ns.map((n) => n.textContent))).sort(), ['Base', 'ZETAPHY']);
  await page.selectOption('#fCap', '');
  await page.selectOption('#fFamily', 'cosmos');
  assert.deepEqual(await page.$$eval('#list .chain .nm', (ns) => ns.map((n) => n.textContent)), ['Osmosis']);
  await page.selectOption('#fFamily', '');
  await page.fill('#q', 'classic');
  assert.deepEqual(await page.$$eval('#list .chain .nm', (ns) => ns.map((n) => n.textContent)), ['Ethereum Classic']);

  // details: features yes / not seen; contracts
  await page.click('#list .chain summary');
  await page.waitForSelector('#list .chain .yn');
  const yn = await page.$$eval('#list .chain .yn span', (s) => s.map((x) => x.textContent));
  assert.ok(yn.includes('PUSH0: not seen'));
  assert.ok(yn.includes('Multicall3: yes'));
  assert.match(await page.textContent('#list .chain .body'), /Read via\s*rpc\.etc\.test/);
  // live rescan from the browser
  await page.click('#list .chain .body button');
  await page.waitForSelector('#list .chain[open] .body');
  assert.match(await page.textContent('#list .chain .meta'), /Block height: 100,000/);

  // scan by name
  await page.fill('#scanIn', 'Osmosis');
  await page.click('#scanBtn');
  await page.waitForSelector('#scanOut .chain .body');
  const osmo = await page.textContent('#scanOut .chain');
  assert.match(osmo, /Bonded validators\s*150/);
  assert.match(osmo, /IBC channels\s*420/);
  assert.match(osmo, /CosmWasm/);
  // a chain in no registry, by URL
  await page.fill('#scanIn', 'https://rpc.new.test');
  await page.click('#scanBtn');
  await page.waitForSelector('#scanOut .chain .body');
  assert.match(await page.textContent('#scanOut .chain .id'), /chain 424242/);
  // unknown name
  await page.fill('#scanIn', 'nope chain');
  await page.click('#scanBtn');
  assert.match(await page.textContent('#scanOut'), /No chain by that name/);

  // changes since yesterday
  assert.match(await page.textContent('#changes'), /Ethereum Classic — deployed Multicall3/);

  // languages
  for (const l of ['th', 'zh', 'es', 'ko', 'ja', 'ru', 'vi', 'id', 'en']) {
    await page.selectOption('#lang', l);
    assert.equal(await page.getAttribute('html', 'lang'), l);
  }
  await page.selectOption('#lang', 'th');
  assert.equal(await page.textContent('[data-t="tLive"]'), 'ผลิตบล็อกอยู่');
  await page.selectOption('#lang', 'en');
  assert.deepEqual(errors, []);
  await ctx.close();

  // phone: no sideways scroll
  const phone = await open({ viewport: { width: 375, height: 800 } });
  await phone.page.waitForFunction(() => document.getElementById('nChains').textContent !== '–');
  await phone.page.click('#list .chain summary');
  await phone.page.waitForSelector('#list .chain .body');
  assert.ok(await phone.page.evaluate(() => document.documentElement.scrollWidth <= 375));
  if (process.env.SCREENSHOT_DIR) {
    await phone.page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/chains-phone.png`, fullPage: true });
  }
  await phone.ctx.close();
});

test('chain scanner without the daily file: says so, and live scan still works', async () => {
  const { page, errors, ctx } = await open({ withData: false });
  await page.waitForFunction(() => document.getElementById('status').textContent !== '');
  assert.match(await page.textContent('#status'), /not published yet/);
  await page.fill('#scanIn', 'https://rpc.base.test');
  await page.click('#scanBtn');
  await page.waitForSelector('#scanOut .chain .body');
  assert.match(await page.textContent('#scanOut .chain .caps'), /Pectra · EIP-7702/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('security: advisory pill and filter, details with the fix and an OSV link, our RPC exposure, another chain\'s only live, OSV down', async () => {
  // the published file: Osmosis has the advisory; Base's namespaces are not in it; ZETAPHY's are
  const by = Object.fromEntries(store.chains.map((c) => [c.key, c]));
  assert.equal(by['cosmos:osmosis-1'].sec.level, 'high');
  assert.equal(by['eip155:8453'].scan.rpcModules, undefined);
  assert.deepEqual(by['eip155:3659'].sec.findings.map((f) => `${f.k}:${f.id}`), ['rpc:admin']);

  const { page, errors, ctx } = await open();
  await page.waitForFunction(() => document.getElementById('nChains').textContent !== '–');
  await page.selectOption('#fSec', 'high');
  assert.deepEqual((await page.$$eval('#list .chain .nm', (ns) => ns.map((n) => n.textContent))).sort(), ['Osmosis', 'ZETAPHY']);
  await page.fill('#q', 'osmo');
  assert.match(await page.textContent('#list .chain summary'), /Security: high/);
  await page.click('#list .chain summary');
  await page.waitForSelector('#list .chain .secbox');
  const box = await page.textContent('#list .chain .secbox');
  assert.match(box, /cosmos\/cosmos-sdk v0\.50\.9/);
  assert.match(box, /GHSA-aaaa-bbbb-cccc · CVE-2025-1111: Chain halt in x\/bank/);
  assert.match(box, /fixed in 0\.50\.11/);
  assert.match(box, /Not an audit/);
  assert.equal(await page.getAttribute('#list .chain .secbox a', 'href'), 'https://osv.dev/vulnerability/GHSA-aaaa-bbbb-cccc');
  await page.fill('#q', 'zetaphy');
  await page.click('#list .chain summary');
  await page.waitForSelector('#list .chain .secbox');
  assert.match(await page.textContent('#list .chain .secbox'), /serves admin_ methods to anyone/);
  await page.fill('#q', '');
  await page.selectOption('#fSec', '');

  // another chain's endpoint exposure: only in a live scan from this browser, with the private-disclosure note
  await page.fill('#scanIn', 'https://rpc.base.test');
  await page.click('#scanBtn');
  await page.waitForSelector('#scanOut .chain .secbox');
  const live = await page.textContent('#scanOut .chain .secbox');
  assert.match(live, /serves debug_ methods/);
  assert.match(live, /Tell its team privately/);
  assert.match(live, /does not show its software versions/);

  await page.selectOption('#lang', 'th');
  await page.fill('#scanIn', 'Osmosis');
  await page.click('#scanBtn');
  await page.waitForSelector('#scanOut .chain .secbox');
  assert.match(await page.textContent('#scanOut .chain .secbox'), /แก้แล้วในเวอร์ชัน 0\.50\.11/);
  assert.deepEqual(errors, []);
  await ctx.close();

  // OSV.dev not reachable from the browser: the daily file's match for the same version is kept
  const down = await open({ osvDown: true });
  await down.page.waitForFunction(() => document.getElementById('nChains').textContent !== '–');
  await down.page.fill('#scanIn', 'Osmosis');
  await down.page.click('#scanBtn');
  await down.page.waitForSelector('#scanOut .chain .secbox');
  assert.match(await down.page.textContent('#scanOut .chain .secbox'), /GHSA-aaaa-bbbb-cccc/);
  await down.ctx.close();
  // ...and without the daily file it says the lookup did not run (not "nothing found")
  const none = await open({ osvDown: true, withData: false });
  await none.page.waitForFunction(() => document.getElementById('status').textContent !== '');
  await none.page.fill('#scanIn', 'https://lcd.osmo.test');
  await none.page.click('#scanBtn');
  await none.page.waitForSelector('#scanOut .chain .secbox');
  assert.match(await none.page.textContent('#scanOut .chain .secbox'), /advisory lookup did not run/);
  assert.deepEqual(none.errors, []);
  await none.ctx.close();
});
