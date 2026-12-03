// Browser test: p2p.html on a built dist/ with the site's CSP, ZETAPHY's RPC mocked and a stub wallet. Without an
// order book in hub-config.json the page says so and asks nothing; with one it lists the open offers (gone ones left
// out), takes one (approve exactly the price to the book, then fill), makes one (approve exactly the amount, then
// createOrder with ZTPHY's precompile), cancels the viewer's own; every send simulated first; 8 languages; 360 px.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Interface, AbiCoder } from 'ethers';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { P2 } from '../p2p-i18n.js';
import { HUB_PAGES } from '../seo.mjs';
import { NETWORKS } from '../network.js';
import { ZTPHY_NATIVE, SEL, ERC20, approveData, fillData, cancelData, createOrderData } from '../p2p-core.js';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const BOOKI = new Interface(JSON.parse(readFileSync(join(HERE, '..', 'zetaphy-dex', 'artifacts', 'ZetaphyOrderBook.json'), 'utf8')).abi);
const abi = AbiCoder.defaultAbiCoder();
const RPC = NETWORKS.mainnet.rpc;
const ME = '0x' + '6a'.repeat(20), MAKER = '0x' + '4b'.repeat(20), BOOK = '0x' + 'b0'.repeat(20), USDX = '0x' + 'c5'.repeat(20);
const ZERO = '0x' + '00'.repeat(20);
const E18 = 10n ** 18n;
const ORDERS = {
  1: [ZERO, ZERO, ZERO, ZERO, 0n, 0n, 0n], // filled: left out
  2: [MAKER, ZTPHY_NATIVE, USDX, ZERO, 10n * E18, 5_000_000n, 0n],
  3: [ME, USDX, ZTPHY_NATIVE, ZERO, 1_000_000n, 3n * E18, 4_000_000_000n],
};
const answer = (to, data) => {
  const sel = data.slice(0, 10);
  if (to === BOOK.toLowerCase() && sel === SEL.orderCount) return abi.encode(['uint256'], [3n]);
  if (to === BOOK.toLowerCase() && sel === SEL.orders) return BOOKI.encodeFunctionResult('orders', ORDERS[Number(BigInt('0x' + data.slice(10)))]);
  if (to === USDX.toLowerCase() && sel === ERC20.decimals) return abi.encode(['uint8'], [6]);
  if (to === USDX.toLowerCase() && sel === ERC20.symbol) return abi.encode(['string'], ['USDX']);
  if (sel === ERC20.allowance) return abi.encode(['uint256'], [0n]);
  return '0x'; // the simulations of approve / fill / createOrder / cancel
};
const stub = ({ me }) => {
  window.__calls = [];
  let chain = '0x1';
  window.ethereum = { isMetaMask: true, request: async ({ method, params }) => {
    window.__calls.push({ method, params });
    if (method === 'eth_requestAccounts') return [me];
    if (method === 'eth_chainId') return chain;
    if (method === 'wallet_switchEthereumChain') { chain = params[0].chainId; return null; }
    if (method === 'eth_sendTransaction') return '0x' + (window.__calls.filter((c) => c.method === 'eth_sendTransaction').length).toString(16).padStart(64, '0');
    throw new Error(`${method} must never be called`);
  } };
};

test('p2p.html: closed without a book; lists, takes, makes and cancels offers with exact approvals, simulated first; 8 languages', { timeout: 120_000 }, async () => {
  assert.ok(HUB_PAGES.includes('/p2p.html'), 'in the sitemap');
  for (const l of Object.keys(P2)) assert.deepEqual(Object.keys(P2[l]).sort(), Object.keys(P2.en).sort(), l);
  const dist = build();
  const hc = JSON.parse(readFileSync(join(dist, 'hub-config.json'), 'utf8'));
  assert.match(String(hc.mainnet.contracts.orderBook), /^0x[0-9a-fA-F]{40}$/, 'the deployed book, from zetaphy-launch/state/3659.contracts.json');
  const none = JSON.parse(JSON.stringify(hc));
  delete none.mainnet.contracts.orderBook;
  hc.mainnet.contracts.orderBook = BOOK; // the mocked RPC answers for this address
  const open = await serve(dist, { headers: { 'Content-Security-Policy': CSP }, files: { '/hub-config.json': JSON.stringify(hc) } });
  const closed = await serve(dist, { headers: { 'Content-Security-Policy': CSP }, files: { '/hub-config.json': JSON.stringify(none) } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    const go = async (site) => {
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
        const result = b.method === 'eth_call' ? answer(b.params[0].to.toLowerCase(), b.params[0].data) : b.method === 'eth_getTransactionReceipt' ? { status: '0x1' } : null;
        return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ jsonrpc: '2.0', id: b.id, result }) });
      });
      await page.addInitScript(stub, { me: ME });
      await page.goto(`${site.url}p2p.html?lang=en`);
      return { ctx, page, errors, rpc };
    };
    const sends = (page) => page.evaluate(() => window.__calls.filter((c) => c.method === 'eth_sendTransaction').map((c) => c.params[0]));

    // ---- no book yet: says so, no wallet button, the RPC never asked
    {
      const { ctx, page, errors, rpc } = await go(closed);
      await page.waitForSelector('#notOpen:not([hidden])');
      assert.equal(await page.textContent('#notOpen'), P2.en.notOpen);
      assert.equal(await page.isHidden('#make'), true);
      assert.equal(await page.$$eval('#wallets button', (b) => b.length), 0);
      assert.equal(rpc.length, 0);
      assert.deepEqual(errors, []);
      await ctx.close();
    }

    // ---- open: the list, take, make, cancel
    {
      const { ctx, page, errors, rpc } = await go(open);
      await page.waitForSelector('#orders .order');
      assert.deepEqual(await page.$$eval('#orders .order', (s) => s.map((x) => x.dataset.id)), ['3', '2'], 'newest first, the filled one left out');
      const o2 = '#orders .order[data-id="2"]';
      assert.match(await page.textContent(o2), /#2 · Gives: 10 ZTPHY · Wants: 5 USDX/);
      assert.match(await page.textContent(o2), /1 ZTPHY = 0\.5 USDX/);
      assert.equal(await page.getAttribute(`${o2} a`, 'href'), `https://neuro.sawasdeecoin.com/web/?chain=zetaphyMainnet&address=${USDX}`, 'Neuro for the token that is not ZTPHY');
      // before connecting: taking asks for a wallet
      await page.click(`${o2} button.take`);
      assert.equal(await page.textContent('#txState'), P2.en.needWallet);
      await page.click('#wallets button');
      await page.waitForFunction(() => document.getElementById('me').textContent.length > 0);
      assert.equal(await page.isVisible('#orders .order[data-id="3"] button.cancel'), true, 'your own offer: cancel, not take');
      // take #2: approve exactly 5 USDX to the book, then fill(2, all, all)
      await page.click(`${o2} button.take`);
      await page.waitForSelector('#done:not([hidden])');
      let s = await sends(page);
      assert.ok((await page.evaluate(() => window.__calls)).some((c) => c.method === 'wallet_switchEthereumChain' && c.params[0].chainId === '0xe4b'), 'switched to ZETAPHY');
      assert.deepEqual(s.map((x) => [x.to.toLowerCase(), x.data, x.value]), [[USDX, approveData(BOOK, 5_000_000n), '0x0'], [BOOK, fillData(2n, 5_000_000n, 10n * E18), '0x0']]);
      for (const x of s) assert.ok(rpc.some((b) => b.method === 'eth_call' && b.params[0].data === x.data && b.params[0].from === ME), 'simulated before the wallet was asked');
      assert.match(await page.getAttribute('#txLink', 'href'), /^https:\/\/explorer\.sawasdeecoin\.com\/\?network=mainnet#\/tx\/0x/);
      // make: give 1 ZTPHY for 2 USDX, open until cancelled
      await page.click('#sellZtphy');
      await page.fill('#sellAmount', '1');
      await page.fill('#buyToken', USDX);
      await page.fill('#buyAmount', '2');
      await page.fill('#days', '0');
      await page.click('#create');
      await page.waitForFunction(() => document.getElementById('txState').textContent === '' && !document.getElementById('done').hidden);
      await page.waitForFunction((n) => window.__calls.filter((c) => c.method === 'eth_sendTransaction').length === n, 4);
      s = (await sends(page)).slice(2);
      assert.deepEqual(s.map((x) => [x.to.toLowerCase(), x.data]), [[ZTPHY_NATIVE.toLowerCase(), approveData(BOOK, E18)],
        [BOOK, createOrderData({ sellToken: ZTPHY_NATIVE, sellAmount: E18, buyToken: USDX, buyAmount: 2_000_000n, taker: null, expiry: 0 })]]);
      // a bad form: nothing sent
      await page.fill('#buyAmount', '0.0000001');
      await page.click('#create');
      await page.waitForFunction((txt) => document.getElementById('makeState').textContent === txt, P2.en.badAmount);
      assert.equal((await sends(page)).length, 4, 'nothing sent');
      // cancel #3
      await page.click('#orders .order[data-id="3"] button.cancel');
      await page.waitForFunction((n) => window.__calls.filter((c) => c.method === 'eth_sendTransaction').length === n, 5);
      s = (await sends(page)).slice(4);
      assert.deepEqual(s.map((x) => [x.to.toLowerCase(), x.data]), [[BOOK, cancelData(3n)]]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
      for (const l of Object.keys(P2)) {
        await page.selectOption('#lang', l);
        assert.equal(await page.textContent('h1'), P2[l].title, l);
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); open.close(); closed.close(); }
});
