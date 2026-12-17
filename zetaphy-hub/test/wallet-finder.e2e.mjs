// Browser test: the "Find wallets" mode of airdrop-service.html on a built dist/, served with the site's CSP, against
// stand-in public endpoints (no wallet connected). A: a token's Transfer logs on Polygon, read in ranges that halve
// when the node refuses; a same-funder group loses all but its first wallet, an exchange (busy) is removed but the
// people it paid stay, a contract and dust go; equal amounts; "Use this list" fills the campaign list, which reads
// clean. B: the BigQuery SQL, then its CSV loaded and today's ETH balances read on Ethereum. C: ZETAPHY holders from
// REST, page by page, a module account removed. Only reads are ever asked of a node. Thai words; a phone, no sideways scroll.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { AbiCoder } from 'ethers';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import * as C from '../airdrop-service-core.js';
import * as W from '../wallet-finder-core.js';
import { toBech32 } from '../chainlib.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, '..', 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const abi = AbiCoder.defaultAbiCoder();
const A = (n) => `0x${n.toString(16).padStart(40, '0')}`;
const topic = (a) => `0x${a.slice(2).padStart(64, '0')}`;
const E18 = 10n ** 18n;
const TOKEN = A(0x70c3);
const LATEST = 20_000;
const READS = new Set(['eth_chainId', 'eth_blockNumber', 'eth_getLogs', 'eth_getBlockByNumber', 'eth_call', 'eth_getCode', 'eth_getBalance']);

// The token's history: F funds W1..W3 within minutes (one person), W4 hours later is a separate run (kept); exchange X
// pays 40 people (busy: X's own transfers are over the limit, so it links no one); C1 is a contract; D1 holds dust.
const F = A(0xf0), X = A(0xe0), C1 = A(0xc1), D1 = A(0xd1);
const W1 = A(0x101), W2 = A(0x102), W3 = A(0x103), W4 = A(0x104);
const PEOPLE = Array.from({ length: 40 }, (_, i) => A(0x200 + i));
const logs = [];
const tr = (from, to, block) => logs.push({ address: TOKEN, topics: [W.TRANSFER_TOPIC, topic(from), topic(to)], data: '0x', blockNumber: `0x${block.toString(16)}` });
tr(A(0), F, 11_000); tr(A(0), X, 11_000);
tr(F, W1, 12_000); tr(F, W2, 12_010); tr(F, W3, 12_020); tr(F, W4, 19_500);
PEOPLE.forEach((p, i) => tr(X, p, 13_000 + i));
tr(X, C1, 14_000); tr(X, D1, 14_001);
const balances = new Map([[F, 100n], [X, 5000n], [W1, 50n], [W2, 50n], [W3, 50n], [W4, 50n], [C1, 50n], [D1, 1n], ...PEOPLE.map((p) => [p, 10n])].map(([a, v]) => [a, v * E18]));
balances.set(D1, E18 / 1000n);

function node(chainHex, asked) {
  return async (q) => {
    asked.push(q.method);
    const p = q.params ?? [];
    switch (q.method) {
      case 'eth_chainId': return chainHex;
      case 'eth_blockNumber': return `0x${LATEST.toString(16)}`;
      case 'eth_getBlockByNumber': { const n = p[0] === 'latest' ? LATEST : Number(p[0]); return { number: `0x${n.toString(16)}`, timestamp: `0x${(1_700_000_000 + n * 2).toString(16)}` }; }
      case 'eth_getLogs': {
        const a = Number(p[0].fromBlock), b = Number(p[0].toBlock);
        if (b - a + 1 > 1000) throw new Error('block range is too wide');
        return logs.filter((l) => l.address === p[0].address && Number(l.blockNumber) >= a && Number(l.blockNumber) <= b);
      }
      case 'eth_getCode': return p[0] === C1 ? '0x6080604052' : '0x';
      case 'eth_getBalance': return `0x${(balances.get(p[0]) ?? 0n).toString(16)}`;
      case 'eth_call': {
        const { to, data } = p[0];
        if (to !== TOKEN) return '0x';
        if (data === C.SEL.decimals) return abi.encode(['uint8'], [18]);
        if (data === C.SEL.symbol) return abi.encode(['string'], ['FIND']);
        if (data === C.SEL.name) return abi.encode(['string'], ['Find Coin']);
        if (data.startsWith(C.SEL.balanceOf)) return abi.encode(['uint256'], [balances.get(`0x${data.slice(-40)}`) ?? 0n]);
        throw new Error('not here');
      }
      default: throw Object.assign(new Error(`${q.method} not supported`), { code: -32601 });
    }
  };
}

test('find wallets: Transfer logs + Neuro filter -> list; BigQuery SQL + CSV; Cosmos holders', { timeout: 180_000 }, async () => {
  const site = await serve(build(), { headers: { 'Content-Security-Policy': CSP } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  const asked = [];
  const rest = [];
  const polygon = node('0x89', asked), eth = node('0x1', asked);
  const H = (n) => toBech32(A(n));
  const holders = {
    '': { denom_owners: [{ address: H(0x501), balance: { amount: String(5n * E18) } }, { address: H(0x5ff), balance: { amount: String(9n * E18) } }], pagination: { next_key: 'AAE=' } },
    'AAE=': { denom_owners: [{ address: H(0x502), balance: { amount: String(2n * E18) } }], pagination: { next_key: null } },
  };
  try {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, acceptDownloads: true });
    await ctx.route(() => true, async (route) => {
      const u = new URL(route.request().url());
      if (u.origin === new URL(site.url).origin) return route.continue();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST' };
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const rpc = { [new URL(C.chainById(137).rpc).href]: polygon, [new URL(C.chainById(1).rpc).href]: eth }[u.href];
      if (rpc) {
        const b = JSON.parse(route.request().postData());
        const one = async (q) => { try { return { jsonrpc: '2.0', id: q.id, result: await rpc(q) }; } catch (e) { return { jsonrpc: '2.0', id: q.id, error: { code: e.code ?? -32000, message: e.message } }; } };
        return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(Array.isArray(b) ? await Promise.all(b.map(one)) : await one(b)) });
      }
      if (u.origin === 'https://rpc.sawasdeecoin.com' && u.pathname.startsWith('/rest/cosmos/')) {
        rest.push(u.pathname + u.search);
        if (u.pathname.endsWith('/module_accounts')) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ accounts: [{ base_account: { address: H(0x5ff) }, name: 'bonded_tokens_pool' }] }) });
        if (u.pathname === '/rest/cosmos/bank/v1beta1/denom_owners/azetaphy') return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(holders[u.searchParams.get('pagination.key') ?? '']) });
      }
      return route.fulfill({ status: 404, headers: cors, body: 'not here' });
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${site.url}airdrop-service.html?lang=en&mode=find`);
    assert.equal(await page.getAttribute('#m-find', 'aria-selected'), 'true');
    assert.ok(await page.isHidden('#p-coin'), 'the coin and list are not part of this mode');
    await page.selectOption('#chain', '137');

    // ---- A: Transfer logs ----
    await page.fill('#fToken', TOKEN);
    await page.fill('#fBlocks', '10000');
    await page.click('#fScan');
    await page.waitForFunction(() => /wallets found for FIND on Polygon/.test(document.querySelector('#fState').textContent), null, { timeout: 60_000 });
    assert.match(await page.textContent('#fState'), /^48 wallets found .* \(48 transfers read\)\.$/);
    await page.fill('#fMin', '1');
    await page.fill('#fMaxTxs', '30');
    await page.fill('#fHours', '1'); // W4 is ~4 hours after W1..W3 on this chain (2 s blocks)
    // kept: F, W1, W4, the 40 people = 43; removed: W2, W3 (group), X (busy), C1 (contract), D1 (dust)
    assert.match(await page.textContent('#fSum'), /^43 of 48 wallets kept\.$/);
    const why = await page.textContent('#fWhy');
    for (const w of ['Same funder as another wallet: 2', 'Busy (exchange or bot): 1', 'A contract: 1', 'Balance below the minimum: 1', 'Same-funder groups found: 1']) assert.ok(why.includes(w), `${w} in ${why}`);
    const removed = await page.textContent('#fRemoved');
    assert.ok(removed.includes(`${W2} — Same funder as another wallet (${F} (3))`), removed);
    assert.ok(removed.includes(`${C1} — A contract`));
    // grouping off: W2 and W3 come back
    await page.fill('#fGroup', '0');
    assert.match(await page.textContent('#fSum'), /^45 of 48/);
    await page.fill('#fGroup', '3');
    // amounts
    await page.fill('#fEach', '10');
    assert.match(await page.textContent('#fAllocState'), /^43 wallets, 430 coins in total/);
    await page.check('#fShare');
    await page.fill('#fTotal', '1000');
    await page.fill('#fCap', '0');
    assert.match(await page.textContent('#fAllocState'), /^43 wallets/);
    await page.check('#fEqual');
    const [report] = await Promise.all([page.waitForEvent('download'), page.click('#fDownload')]);
    const csv = readFileSync(await report.path(), 'utf8');
    assert.ok(csv.startsWith('address,status,reason,detail\n'));
    assert.ok(csv.includes(`${X},removed,busy,`));
    await page.click('#fUse');
    await page.waitForFunction(() => document.querySelector('#m-create').getAttribute('aria-selected') === 'true');
    const list = (await page.inputValue('#list')).split('\n');
    assert.equal(list.length, 43);
    assert.ok(list.every((l) => /^0x[0-9a-fA-F]{40},10$/.test(l)), list[0]);
    await page.waitForFunction(() => /43 wallets, 430 /.test(document.querySelector('#listState').textContent));
    assert.equal(await page.textContent('#listErrors'), '');
    assert.ok(asked.filter((m) => m === 'eth_getLogs').length > 10, 'ranges were split after the refusal');

    // ---- B: BigQuery ----
    await page.click('#m-find');
    await page.check('#fSrcBq');
    await page.fill('#fBqToken', '');
    await page.click('#fSql');
    const sql = await page.inputValue('#fSqlOut');
    assert.match(sql, /bigquery-public-data\.crypto_ethereum\.transactions/);
    assert.match(sql, /Maximum bytes billed/);
    await page.setInputFiles('#fCsv', { name: 'bq.csv', mimeType: 'text/csv', buffer: Buffer.from(`address,txs,funder,funded_at,funder_txs\n${W1},4,${F},2026-01-01 00:00:00 UTC,3\n${W2},5,${F},2026-01-01 00:10:00 UTC,3\n${W3},6,${F},2026-01-01 00:20:00 UTC,3\n${PEOPLE[0]},9,,,\n`) });
    await page.waitForFunction(() => /4 wallets found for ETH on Ethereum/.test(document.querySelector('#fState').textContent), null, { timeout: 30_000 });
    assert.match(await page.textContent('#fSum'), /^2 of 4 wallets kept\./, 'W2, W3: same funder within the hour');

    // ---- C: Cosmos holders ----
    await page.check('#fSrcCosmos');
    await page.fill('#fMin', '0');
    await page.click('#fHolders');
    await page.waitForFunction(() => /2 wallets found for azetaphy/.test(document.querySelector('#fState').textContent), null, { timeout: 30_000 });
    assert.match(await page.textContent('#fSum'), /^2 of 3 wallets kept\./);
    assert.ok((await page.textContent('#fWhy')).includes('A module account of the chain: 1'));
    assert.ok(rest.some((r) => r.includes('pagination.key=AAE%3D')), rest.join(' '));
    await page.check('#fShare');
    await page.fill('#fTotal', '70');
    await page.click('#fUse');
    await page.waitForFunction(() => document.querySelector('#m-create').getAttribute('aria-selected') === 'true');
    assert.deepEqual((await page.inputValue('#list')).toLowerCase().split('\n'), [`${A(0x501)},50`, `${A(0x502)},20`]);

    // only reads, ever
    for (const m of asked) assert.ok(READS.has(m), `${m} is not a read`);

    // ---- Thai, and a phone without sideways scroll ----
    await page.selectOption('#lang', 'th');
    await page.click('#m-find');
    assert.equal(await page.textContent('#m-find'), 'ค้นหากระเป๋า');
    assert.equal(await page.textContent('#h-ffilter'), '2. ตัวกรองของ Neuro');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll at 360px');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    site.close();
  }
});
