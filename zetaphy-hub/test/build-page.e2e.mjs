// Browser test: build.html ("Build on ZETAPHY") on a built dist/ with the site's CSP: 8 languages, every text key in
// every language, the code samples name chain 3659 and the public RPC, "Add ZETAPHY" sends exactly addChainParams and
// nothing else, links to create-token.html and Earn, no sideways scroll on a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { NETWORKS, addChainParams } from '../network.js';
import { BT } from '../build-i18n.js';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;

test('build.html: developer page, add the network, 8 languages, phone width', { timeout: 120_000 }, async () => {
  const site = await serve(build(), { headers: { 'Content-Security-Policy': CSP } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    for (const l of Object.keys(BT)) assert.deepEqual(Object.keys(BT[l]).sort(), Object.keys(BT.en).sort(), l);
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(() => {
      window.__calls = [];
      window.ethereum = { isMetaMask: true, request: async ({ method, params }) => { window.__calls.push({ method, params }); if (method === 'wallet_addEthereumChain') return null; throw new Error(`${method} must never be called`); } };
    });
    await page.goto(`${site.url}build.html?lang=en`);
    await page.waitForSelector('#wallets button');
    assert.equal(await page.textContent('h1'), BT.en.title);
    const text = await page.textContent('main');
    for (const s of ['3659', 'https://rpc.sawasdeecoin.com', 'forge create', 'hardhat.config.js']) assert.ok(text.includes(s), s);
    await page.click('#wallets button');
    await page.waitForFunction(() => /ok/.test(document.getElementById('addState').className));
    assert.deepEqual(await page.evaluate(() => window.__calls), [{ method: 'wallet_addEthereumChain', params: [addChainParams(NETWORKS.mainnet)] }].map((c) => JSON.parse(JSON.stringify(c))));
    assert.equal(await page.getAttribute('a[data-t="noCodeLink"]', 'href'), 'create-token.html');
    assert.equal(await page.getAttribute('a[data-t="gasLink"]', 'href'), './?tab=earn');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
    for (const l of Object.keys(BT)) {
      await page.selectOption('#lang', l);
      assert.equal(await page.textContent('h1'), BT[l].title, l);
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); site.close(); }
});
