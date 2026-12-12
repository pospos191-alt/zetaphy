// Browser test: saphan-bridge.html on a built dist/ with the site's CSP, ZETAPHY's RPC and a destination RPC mocked,
// and a stub wallet. Without mainnet.saphan in hub-config.json the page says so and asks nothing; with a route it
// reads the route's state from both chains, sends ZTPHY out (approve exactly the amount to the vault, then lock with
// the quoted fee as value), keeps the transfer in this browser, shows it ready and claims it on the destination;
// a send over the balance is refused before the wallet is asked; every send simulated first; 8 languages; 360 px.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AbiCoder, id as sigHash, zeroPadValue } from 'ethers';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { SB } from '../saphan-bridge-i18n.js';
import { HUB_PAGES } from '../seo.mjs';
import { NETWORKS } from '../network.js';
import { keccak256 } from '../../zetaphy-neuro/src/keccak.js';
import { NATIVE_TOKEN, SIG, SENT_EVENT, callData, transferId, mainnetRoutes } from '../saphan-mainnet-core.js';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const abi = AbiCoder.defaultAbiCoder();
const RPC = NETWORKS.mainnet.rpc;
const DEST_RPC = 'https://bsc-rpc.example.org/';
const ME = '0x' + '6a'.repeat(20), VAULT = '0x' + 'a1'.repeat(20), SYN = '0x' + 'b2'.repeat(20);
const E18 = 10n ** 18n;
const ROUTE = { key: 'bsc', displayName: 'BNB Chain', chainId: 56, rpc: [DEST_RPC], explorer: 'https://bscscan.example.org', vault: VAULT, synthetic: SYN, gasSymbol: 'BNB' };
const FEE = E18 / 100n;
const sel = Object.fromEntries(Object.entries(SIG).map(([k, s]) => [sigHash(s).slice(0, 10), k]));
const u = (v) => abi.encode(['uint256'], [v]);
const SENT = { nonce: 7n, sender: ME, to: ME, amount: 2n * E18 };
const ID = transferId(keccak256, mainnetRoutes({ routes: [ROUTE] })[0], 'out', SENT);
const RECEIPT = { status: '0x1', logs: [{ address: VAULT, topics: [sigHash(SENT_EVENT), zeroPadValue('0x07', 32), zeroPadValue(ME, 32), zeroPadValue(ME, 32)],
  data: abi.encode(['uint256', 'bytes32'], [SENT.amount, ID]) }] };
const answer = (to, data) => {
  const name = sel[data.slice(0, 10)];
  if (name === 'paused') return abi.encode(['bool'], [false]);
  if (name === 'delay') return u(3600n);
  if (name === 'remainingToday') return u(100n * E18);
  if (name === 'locked') return u(0n);
  if (name === 'lockCap') return u(1000n * E18);
  if (name === 'quote') return u(FEE);
  if (name === 'allowance') return u(0n);
  if (name === 'balanceOf') return u(5n * E18);
  if (name === 'pending' && to === SYN && data.slice(10) === ID.slice(2)) {
    return abi.encode(['address', 'uint64', 'bool', 'bool', 'uint256'], [ME, BigInt(Math.floor(Date.now() / 1000) - 60), false, false, SENT.amount]);
  }
  return '0x'; // the simulations of approve / lock / claim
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

test('saphan-bridge.html: closed without routes; reads both ends, sends out with an exact approval, lists and claims; 8 languages', { timeout: 120_000 }, async () => {
  assert.ok(HUB_PAGES.includes('/saphan-bridge.html'), 'in the sitemap');
  for (const l of Object.keys(SB)) assert.deepEqual(Object.keys(SB[l]).sort(), Object.keys(SB.en).sort(), l);
  assert.deepEqual(Object.keys(SB).sort(), ['en', 'es', 'ja', 'ko', 'ru', 'th', 'vi', 'zh']);
  const dist = build();
  const hc = JSON.parse(readFileSync(join(dist, 'hub-config.json'), 'utf8'));
  const none = JSON.parse(JSON.stringify(hc));
  delete none.mainnet.saphan;
  hc.mainnet.saphan = { token: { symbol: 'ZTPHY', decimals: 18 }, routes: [ROUTE] }; // the mocked RPCs answer for these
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
      await page.route((x) => x.href.startsWith(RPC) || x.href.startsWith(DEST_RPC), async (route) => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST' } });
        const b = JSON.parse(req.postData());
        b.url = req.url();
        rpc.push(b);
        const result = b.method === 'eth_call' ? answer(b.params[0].to.toLowerCase(), b.params[0].data)
          : b.method === 'eth_getTransactionReceipt' ? RECEIPT : b.method === 'eth_getBalance' ? '0x' + (50n * E18).toString(16) : null;
        return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ jsonrpc: '2.0', id: b.id, result }) });
      });
      await page.addInitScript(stub, { me: ME });
      await page.goto(`${site.url}saphan-bridge.html?lang=en`);
      return { ctx, page, errors, rpc };
    };
    const sends = (page) => page.evaluate(() => window.__calls.filter((c) => c.method === 'eth_sendTransaction').map((c) => c.params[0]));

    // ---- no routes: says so, no wallet button, no RPC asked
    {
      const { ctx, page, errors, rpc } = await go(closed);
      await page.waitForSelector('#notOpen:not([hidden])');
      assert.equal(await page.textContent('#notOpen'), SB.en.notOpen);
      assert.equal(await page.isHidden('#bridge'), true);
      assert.equal(await page.$$eval('#wallets button', (b) => b.length), 0);
      assert.equal(rpc.length, 0);
      assert.deepEqual(errors, []);
      await ctx.close();
    }

    // ---- a route: state from both chains, send out, list, claim
    {
      const { ctx, page, errors, rpc } = await go(open);
      await page.waitForFunction(() => document.querySelectorAll('#statusList li').length === 5);
      const status = await page.textContent('#statusList');
      assert.match(status, new RegExp(`${SB.en.srcEnd}: ${SB.en.open}`));
      assert.match(status, /100 ZTPHY/);
      assert.match(status, /1,000 ZTPHY/);
      assert.ok(rpc.some((b) => b.url.startsWith(DEST_RPC)) && rpc.some((b) => b.url.startsWith(RPC)), 'both chains read');
      assert.equal(await page.isHidden('#notOpen'), true);
      await page.click('#wallets button');
      await page.waitForFunction(() => document.getElementById('me').textContent.length > 0);
      // over the balance (50 ZTPHY less the fee): refused, nothing sent
      await page.fill('#amount', '60');
      await page.click('#send');
      await page.waitForFunction((t) => document.getElementById('txState').textContent === t, SB.en.p_balance);
      assert.equal((await sends(page)).length, 0);
      // 2 ZTPHY out to myself: approve exactly 2 to the vault on the native-coin ERC-20, then lock with the fee as value
      await page.fill('#amount', '2');
      await page.click('#send');
      await page.waitForSelector('#done:not([hidden])');
      let s = await sends(page);
      assert.deepEqual(s.map((x) => [x.to.toLowerCase(), x.data, x.value]), [
        [NATIVE_TOKEN.toLowerCase(), callData(keccak256, 'approve', [VAULT, 2n * E18]), '0x0'],
        [VAULT, callData(keccak256, 'lock', [ME, 2n * E18]), '0x' + FEE.toString(16)]]);
      for (const x of s) assert.ok(rpc.some((b) => b.method === 'eth_call' && b.params[0].data === x.data && b.params[0].from === ME), 'simulated first');
      assert.ok((await page.evaluate(() => window.__calls)).some((c) => c.method === 'wallet_switchEthereumChain' && c.params[0].chainId === '0xe4b'), 'on ZETAPHY');
      assert.match(await page.getAttribute('#txLink', 'href'), /^https:\/\/explorer\.sawasdeecoin\.com\/\?network=mainnet#\/tx\/0x/);
      // kept in this browser, read on the destination: ready, claim there
      await page.waitForSelector('#list button.claim');
      assert.match(await page.textContent('#list'), new RegExp(SB.en.s_ready));
      await page.click('#list button.claim');
      await page.waitForFunction(() => window.__calls.filter((c) => c.method === 'eth_sendTransaction').length === 3);
      s = (await sends(page)).slice(2);
      assert.deepEqual(s.map((x) => [x.to.toLowerCase(), x.data]), [[SYN, callData(keccak256, 'claim', [ID])]]);
      assert.ok((await page.evaluate(() => window.__calls)).some((c) => c.method === 'wallet_switchEthereumChain' && c.params[0].chainId === '0x38'), 'on BNB Chain to claim');
      await page.waitForFunction(() => document.getElementById('txState').textContent === '');
      assert.match(await page.getAttribute('#txLink', 'href'), /^https:\/\/bscscan\.example\.org\/tx\/0x/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
      for (const l of Object.keys(SB)) {
        await page.selectOption('#lang', l);
        assert.equal(await page.textContent('h1'), SB[l].title, l);
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); open.close(); closed.close(); }
});
