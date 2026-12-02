// Browser test: swap-any.html on a built dist/ with the site's CSP, LI.FI's API mocked (li.quest) and a stub wallet:
// sell ZTPHY on BNB Chain for USDT -> the quote is shown, the wallet is switched to BNB Chain, ZTPHY is approved for
// exactly the amount to LI.FI's contract, then the checked transaction is sent; a quote whose transaction goes to
// another contract is refused before the wallet is asked; no route says so; 8 languages; 360 px.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { SA } from '../swap-any-i18n.js';
import { HUB_PAGES } from '../seo.mjs';
import { LIFI_DIAMOND, ZTPHY, FROM_CHAINS, approveData } from '../swap-any-core.js';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const ME = '0x' + '6a'.repeat(20);
const USDT = FROM_CHAINS[56].tokens.USDT;
const AMOUNT = 1000n * 10n ** 18n;
const quoteFor = (to = LIFI_DIAMOND) => ({
  tool: 'pancakeswap', toolDetails: { name: 'PancakeSwap' },
  action: { fromChainId: 56, toChainId: 56, fromToken: { address: ZTPHY, decimals: 18, symbol: 'ZTPHY' }, toToken: { address: USDT, decimals: 18, symbol: 'USDT' }, fromAmount: String(AMOUNT), fromAddress: ME, toAddress: ME },
  estimate: { toAmount: '98000000000000000', toAmountMin: '97000000000000000', approvalAddress: LIFI_DIAMOND, executionDuration: 20 },
  transactionRequest: { to, from: ME, chainId: 56, data: '0x4630a0d8' + '00'.repeat(64), value: '0x0', gasLimit: '0x7a120' },
});
const stub = ({ me }) => {
  window.__calls = [];
  let chain = '0x1';
  window.ethereum = { isMetaMask: true, request: async ({ method, params }) => {
    window.__calls.push({ method, params });
    if (method === 'eth_requestAccounts') return [me];
    if (method === 'eth_chainId') return chain;
    if (method === 'wallet_switchEthereumChain') { chain = params[0].chainId; return null; }
    if (method === 'eth_call') return '0x' + '0'.repeat(64); // allowance 0
    if (method === 'eth_sendTransaction') return '0x' + (window.__calls.filter((c) => c.method === 'eth_sendTransaction').length).toString(16).padStart(64, '0');
    if (method === 'eth_getTransactionReceipt') return { status: '0x1' };
    throw new Error(`${method} must never be called`);
  } };
};

test('swap-any.html: checked LI.FI quote, exact approval to LI.FI only, the checked tx; a bad quote refused; 8 languages', { timeout: 120_000 }, async () => {
  assert.ok(HUB_PAGES.includes('/swap-any.html'), 'in the sitemap');
  for (const l of Object.keys(SA)) assert.deepEqual(Object.keys(SA[l]).sort(), Object.keys(SA.en).sort(), l);
  const site = await serve(build(), { headers: { 'Content-Security-Policy': CSP } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    const run = async (mode) => {
      const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
      const asked = [];
      await ctx.route('https://li.quest/**', (route) => {
        const u = new URL(route.request().url());
        asked.push(u);
        const h = { 'access-control-allow-origin': '*' };
        if (mode === 'none') return route.fulfill({ status: 404, contentType: 'application/json', headers: h, body: JSON.stringify({ message: 'No available quotes for the requested transfer', code: 1002 }) });
        return route.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify(quoteFor(mode === 'evil' ? '0x' + 'ee'.repeat(20) : LIFI_DIAMOND)) });
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.addInitScript(stub, { me: ME });
      await page.goto(`${site.url}swap-any.html?lang=en`);
      await page.selectOption('#fromChain', '56');
      await page.selectOption('#preset', USDT);
      assert.equal(await page.inputValue('#other'), USDT);
      await page.fill('#amount', '1000');
      await page.click('#quote');
      return { ctx, page, asked, errors };
    };

    // good quote: shown, then approve exactly, then the checked tx
    {
      const { ctx, page, asked, errors } = await run('ok');
      await page.waitForSelector('#result:not([hidden])');
      assert.equal(await page.textContent('#youGet'), '0.098 USDT');
      assert.equal(await page.textContent('#via'), 'PancakeSwap');
      assert.equal(asked[0].pathname, '/v1/quote');
      assert.equal(asked[0].searchParams.get('fromAddress'), ME);
      assert.equal(asked[0].searchParams.get('toAddress'), ME);
      assert.equal(await page.getAttribute('#neuroLink', 'href'), `https://neuro.sawasdeecoin.com/web/?chain=bsc&address=${USDT.toLowerCase()}`);
      await page.click('#wallets button');
      await page.waitForSelector('#done:not([hidden])');
      const calls = await page.evaluate(() => window.__calls);
      assert.ok(calls.some((c) => c.method === 'wallet_switchEthereumChain' && c.params[0].chainId === '0x38'), 'switched to BNB Chain');
      const sends = calls.filter((c) => c.method === 'eth_sendTransaction').map((c) => c.params[0]);
      assert.equal(sends.length, 2);
      assert.deepEqual({ to: sends[0].to.toLowerCase(), data: sends[0].data }, { to: ZTPHY.toLowerCase(), data: approveData(LIFI_DIAMOND, AMOUNT) }, 'exactly the amount, to LI.FI only');
      assert.equal(sends[1].to, LIFI_DIAMOND);
      assert.equal(sends[1].value, '0x0');
      assert.equal(sends[1].from, ME);
      assert.match(await page.getAttribute('#txLink', 'href'), /^https:\/\/bscscan\.com\/tx\/0x/);
      assert.equal(await page.isHidden('#liLink'), true, 'same chain: no cross-chain tracker');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
      for (const l of Object.keys(SA)) {
        await page.selectOption('#lang', l);
        assert.equal(await page.textContent('h1'), SA[l].title, l);
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
    // a quote to another contract: refused, the wallet never asked to send
    {
      const { ctx, page, errors } = await run('evil');
      await page.waitForFunction(() => /^Refused/.test(document.getElementById('state').textContent));
      assert.match(await page.textContent('#state'), /not LI\.FI's contract/);
      assert.equal(await page.isHidden('#result'), true);
      assert.equal((await page.evaluate(() => window.__calls)).filter((c) => c.method === 'eth_sendTransaction').length, 0);
      assert.deepEqual(errors, []);
      await ctx.close();
    }
    // no route
    {
      const { ctx, page } = await run('none');
      await page.waitForFunction((txt) => document.getElementById('state').textContent === txt, SA.en.noRoute);
      await ctx.close();
    }
  } finally { await browser.close(); site.close(); }
});
