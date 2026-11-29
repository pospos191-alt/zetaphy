// Browser test: create-token.html on a built dist/, with the site's CSP. The factory's address comes from a
// create-token-config.json served here (and, without it, the page says creation opens soon and offers no button).
// The RPC is answered by this test: eth_getBalance, eth_call (the simulation), eth_getTransactionReceipt with the
// factory's TokenCreated log. A stand-in wallet on another chain: the page switches it to 3659 first, then sends
// exactly SafeTokenFactory.create(name, symbol, supply) to the factory and nothing else. Bad input is explained before
// any wallet call; a cancel in the wallet sends nothing; 8 languages; phone width.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { NETWORKS } from '../network.js';
import { createCall, TOKEN_CREATED } from '../create-token-core.js';
import { CT } from '../create-token-i18n.js';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const RPC = NETWORKS.mainnet.rpc;
const FACTORY = '0x' + 'fa'.repeat(20), TOKEN = '0x' + 'ab'.repeat(20), ME = '0x' + '6a'.repeat(20);

const stub = ({ me, startChain, cancel }) => {
  window.__calls = [];
  let chain = startChain;
  window.ethereum = { isMetaMask: true, request: async ({ method, params }) => {
    window.__calls.push({ method, params });
    if (method === 'eth_requestAccounts') return [me];
    if (method === 'eth_chainId') return chain;
    if (method === 'wallet_switchEthereumChain') { chain = params[0].chainId; return null; }
    if (method === 'wallet_watchAsset') return true;
    if (method === 'eth_sendTransaction') { if (cancel) throw Object.assign(new Error('User rejected'), { code: 4001 }); return '0x' + '77'.repeat(32); }
    throw new Error(`${method} must never be called`);
  } };
};

test('create-token.html: rules first, the wallet switched to 3659, exactly create() to the factory, the token address from its log', { timeout: 120_000 }, async () => {
  const dist = build();
  const cfg = JSON.stringify({ chainId: 3659, safeTokenFactory: FACTORY });
  const open = await serve(dist, { headers: { 'Content-Security-Policy': CSP }, files: { '/create-token-config.json': cfg } });
  const closed = await serve(dist, { headers: { 'Content-Security-Policy': CSP }, files: { '/create-token-config.json': null } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    const go = async (site, { lang = 'en', cancel = false } = {}) => {
      const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      const rpc = [];
      await page.route((u) => u.href.startsWith(RPC), async (route) => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST' } });
        const b = JSON.parse(req.postData());
        rpc.push(b);
        const result = {
          eth_getBalance: '0xde0b6b3a7640000',
          eth_call: '0x' + TOKEN.slice(2).padStart(64, '0'),
          eth_getTransactionReceipt: { status: '0x1', logs: [{ address: FACTORY, topics: [TOKEN_CREATED, '0x' + TOKEN.slice(2).padStart(64, '0'), '0x' + ME.slice(2).padStart(64, '0')], data: '0x' }] },
        }[b.method] ?? null;
        return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ jsonrpc: '2.0', id: b.id, result }) });
      });
      await page.addInitScript(stub, { me: ME, startChain: '0x1', cancel });
      await page.goto(`${site.url}create-token.html?lang=${lang}`);
      await page.waitForFunction(() => document.querySelectorAll('#wallets button').length > 0 || !document.getElementById('notOpen').hidden);
      return { page, ctx, errors, rpc };
    };

    // ---- not deployed yet: no button, says so
    {
      const { page, ctx, errors } = await go(closed);
      assert.equal(await page.isVisible('#notOpen'), true);
      assert.equal(await page.$$eval('#wallets button', (b) => b.length), 0);
      assert.deepEqual(errors, []);
      await ctx.close();
    }

    // ---- bad input is explained, and no wallet is asked
    const { page, ctx, errors, rpc } = await go(open);
    assert.equal(await page.textContent('h1'), CT.en.title);
    await page.fill('#name', 'claim.com');
    assert.equal(await page.textContent('#formState'), CT.en.nameChars);
    await page.click('#wallets button');
    assert.deepEqual(await page.evaluate(() => window.__calls), [], 'nothing asked of the wallet on bad input');

    // ---- create
    await page.fill('#name', 'Good Coin');
    await page.fill('#symbol', 'GOOD');
    await page.fill('#supply', '1,000,000');
    assert.equal(await page.textContent('#formState'), '');
    await page.click('#wallets button');
    await page.waitForFunction(() => !document.getElementById('done').hidden, null, { timeout: 30_000 });
    const calls = await page.evaluate(() => window.__calls);
    assert.deepEqual(calls.map((c) => c.method), ['eth_requestAccounts', 'eth_chainId', 'wallet_switchEthereumChain', 'eth_chainId', 'eth_sendTransaction']);
    assert.deepEqual(calls[2].params, [{ chainId: '0xe4b' }]);
    const tx = calls[4].params[0];
    assert.equal(tx.to, FACTORY);
    assert.equal(tx.data, createCall({ name: 'Good Coin', symbol: 'GOOD', supply: 1000000n }));
    assert.equal(tx.value, '0x0');
    const sim = rpc.find((b) => b.method === 'eth_call');
    assert.equal(sim.params[0].to, FACTORY, 'simulated before sending');
    assert.equal(sim.params[0].data, tx.data);
    assert.equal(await page.textContent('#tokenAddr'), TOKEN);
    assert.equal(await page.getAttribute('#neuroLink', 'href'), `https://neuro.sawasdeecoin.com/web/?chain=zetaphyMainnet&address=${TOKEN}`);
    await page.click('#addWallet button');
    const watch = (await page.evaluate(() => window.__calls)).find((c) => c.method === 'wallet_watchAsset');
    assert.deepEqual(watch.params, { type: 'ERC20', options: { address: TOKEN, symbol: 'GOOD', decimals: 18 } });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll on a phone');
    assert.deepEqual(errors, []);
    await ctx.close();

    // ---- cancel in the wallet: nothing sent, said so
    {
      const c = await go(open, { cancel: true });
      await c.page.fill('#name', 'Other'); await c.page.fill('#symbol', 'OTH');
      await c.page.click('#wallets button');
      await c.page.waitForFunction((txt) => document.getElementById('txState').textContent === txt, CT.en.rejected);
      assert.equal(await c.page.isVisible('#done'), false);
      await c.ctx.close();
    }

    // ---- every language has every text
    for (const l of Object.keys(CT)) {
      assert.deepEqual(Object.keys(CT[l]).sort(), Object.keys(CT.en).sort(), l);
      const c = await go(open, { lang: l });
      assert.equal(await c.page.textContent('h1'), CT[l].title);
      await c.ctx.close();
    }
  } finally {
    await browser.close(); open.close(); closed.close();
  }
});
