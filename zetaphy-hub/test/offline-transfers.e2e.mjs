// Browser test: offline-transfers.html on a built dist/ with the site's CSP, ZETAPHY's RPC mocked and a stub wallet.
// Without mainnet.offlineTransfers the page says so and asks nothing. With it: a vault key is made (encrypted in this
// browser, locked, a wrong passphrase refused, unlocked), the vault filled (fill(pk) with the ZTPHY as value), a
// transfer signed with no network (a ZOTX1: text the CLI's format decodes and the ML-DSA-44 signature verifies),
// checked (offline signature + the contract's check()) and sent, and owed ZTPHY claimed; every send simulated first;
// 8 languages; 360 px.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AbiCoder, id as sigHash } from 'ethers';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { OT } from '../offline-transfers-i18n.js';
import { HUB_PAGES } from '../seo.mjs';
import { NETWORKS } from '../network.js';
import * as ot from '../offline-transfers-core.js';
import * as cli from '../../zetaphy-network/src/qsafe/offline.js';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const { keccak_256: k, ml_dsa44: ml } = await import('../../zetaphy-wallet/vendor/pqwallet.js');
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const abi = AbiCoder.defaultAbiCoder();
const RPC = NETWORKS.mainnet.rpc;
const ME = '0x' + '6a'.repeat(20), OT_ADDR = '0x' + 'a7'.repeat(20), TO = '0x' + '7c'.repeat(20);
const E18 = 10n ** 18n;
let BAL = 3n * E18; // the wallet's ZTPHY (eth_getBalance)
const sel = Object.fromEntries(Object.entries(ot.SIG).map(([n, s]) => [sigHash(s).slice(0, 10), n]));
const answer = (data) => {
  const name = sel[data.slice(0, 10)];
  if (name === 'held') return abi.encode(['uint256'], [50n * E18]);
  if (name === 'owed') return abi.encode(['uint256'], [2n * E18]);
  if (name === 'check') return abi.encode(['uint8'], [0]);
  return '0x'; // the simulations of fill / send / claim
};
const stub = ({ me }) => {
  window.__calls = [];
  let chain = '0x1';
  window.confirm = () => true;
  window.ethereum = { isMetaMask: true, request: async ({ method, params }) => {
    window.__calls.push({ method, params });
    if (method === 'eth_requestAccounts') return [me];
    if (method === 'eth_chainId') return chain;
    if (method === 'wallet_switchEthereumChain') { chain = params[0].chainId; return null; }
    if (method === 'eth_sendTransaction' && window.__lockedOnce) { window.__lockedOnce = false; window.__calls.pop(); throw new Error('RPC 0xe4b Custom eth_sendRawTransaction: inserting tx: 0xF9526e78d3f107c4147f83325Bc2bb42c3328B32 is quantum-locked: only its ML-DSA-44 controller can act for it'); }
    if (method === 'eth_sendTransaction') return '0x' + (window.__calls.filter((c) => c.method === 'eth_sendTransaction').length).toString(16).padStart(64, '0');
    throw new Error(`${method} must never be called`);
  } };
};

test('offline-transfers.html: closed without a contract; key, fill, sign offline, check, send, claim; 8 languages', { timeout: 180_000 }, async () => {
  assert.ok(HUB_PAGES.includes('/offline-transfers.html'), 'in the sitemap');
  for (const l of Object.keys(OT)) assert.deepEqual(Object.keys(OT[l]).sort(), Object.keys(OT.en).sort(), l);
  assert.deepEqual(Object.keys(OT).sort(), ['en', 'es', 'ja', 'ko', 'ru', 'th', 'vi', 'zh']);
  const dist = build();
  const hc = JSON.parse(readFileSync(join(dist, 'hub-config.json'), 'utf8'));
  assert.equal(hc.mainnet.offlineTransfers.address, '0x3F1b684A7dabA92B2a3Eb58411fD76Ff3B93BF99', 'the deployed contract, from its record');
  const none = JSON.parse(JSON.stringify(hc));
  delete none.mainnet.offlineTransfers;
  hc.mainnet.offlineTransfers = { address: OT_ADDR, threats: hc.mainnet.offlineTransfers.threats };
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
      await page.route((x) => x.href.startsWith(RPC), async (route) => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST' } });
        const b = JSON.parse(req.postData());
        rpc.push(b);
        const result = b.method === 'eth_call' ? answer(b.params[0].data) : b.method === 'eth_getBalance' ? '0x' + BAL.toString(16) : b.method === 'eth_getTransactionReceipt' ? { status: '0x1', logs: [] } : null;
        return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ jsonrpc: '2.0', id: b.id, result }) });
      });
      await page.addInitScript(stub, { me: ME });
      await page.goto(`${site.url}offline-transfers.html?lang=en`);
      return { ctx, page, errors, rpc };
    };
    const sends = (page) => page.evaluate(() => window.__calls.filter((c) => c.method === 'eth_sendTransaction').map((c) => c.params[0]));

    {
      const { ctx, page, errors, rpc } = await go(closed);
      await page.waitForSelector('#notOpen:not([hidden])');
      assert.equal(await page.isHidden('#app'), true);
      assert.equal(rpc.length, 0);
      assert.deepEqual(errors, []);
      await ctx.close();
    }

    {
      const { ctx, page, errors, rpc } = await go(open);
      await page.waitForSelector('#keyNone:not([hidden])');
      // a key: too short, mismatch, then made and stored encrypted (no seed in storage)
      await page.fill('#pass', 'short');
      await page.click('#create');
      assert.equal(await page.textContent('#keyState'), OT.en.passShort);
      await page.fill('#pass', 'correct horse battery');
      await page.fill('#pass2', 'correct horse battery!');
      await page.click('#create');
      assert.equal(await page.textContent('#keyState'), OT.en.passMismatch);
      await page.fill('#pass2', 'correct horse battery');
      await page.click('#create');
      await page.waitForSelector('#keyHave:not([hidden])');
      await page.waitForFunction(() => /50/.test(document.getElementById('held').textContent));
      const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('zetaphy-hub:offline-vault')));
      assert.equal(stored.kdf, 'PBKDF2-SHA256');
      assert.ok(!('seed' in stored) && stored.ct.length > 40, 'the seed only encrypted');
      const PK = stored.pk;
      // lock, wrong passphrase, unlock
      await page.click('#lock');
      await page.fill('#unlockPass', 'wrong passphrase!!');
      await page.click('#unlock');
      await page.waitForFunction((x) => document.getElementById('keyState').textContent === x, OT.en.passWrong);
      await page.fill('#unlockPass', 'correct horse battery');
      await page.click('#unlock');
      await page.waitForSelector('#lock:not([hidden])');
      // 1 fill: needs a wallet; then fill(pk, 0, 0) with 5 ZTPHY as value, simulated first
      await page.click('#wallets button');
      await page.waitForFunction(() => document.getElementById('me').textContent.length > 0);
      await page.waitForFunction(() => /2/.test(document.getElementById('owed').textContent));
      // the wallet's ZTPHY shows next to its address; too little: a plain message, nothing sent
      await page.waitForFunction(() => /· 3 ZTPHY$/.test(document.getElementById('me').textContent));
      await page.fill('#fillZtphy', '5');
      await page.click('#fill');
      await page.waitForFunction(() => /Your wallet has 3 ZTPHY on ZETAPHY, not enough for 5 ZTPHY plus gas/.test(document.getElementById('txState').textContent));
      assert.deepEqual(await sends(page), []);
      assert.ok(!rpc.some((b) => b.method === 'eth_call' && b.params[0].value), 'not simulated');
      // a quantum-locked account (the node refuses its ECDSA tx): a plain message
      BAL = 10n * E18;
      await page.evaluate(() => { window.__lockedOnce = true; });
      await page.click('#fill');
      await page.waitForFunction(() => /quantum-locked: only its ML-DSA-44 controller/.test(document.getElementById('txState').textContent));
      await page.click('#fill');
      await page.waitForSelector('#done:not([hidden])');
      await page.waitForFunction(() => /· 10 ZTPHY$/.test(document.getElementById('me').textContent));
      let s = await sends(page);
      assert.deepEqual(s.map((x) => [x.to, x.data, x.value]), [[OT_ADDR, ot.fillData(k, PK), '0x' + (5n * E18).toString(16)]]);
      assert.ok(rpc.some((b) => b.method === 'eth_call' && b.params[0].data === s[0].data && b.params[0].from === ME), 'simulated first');
      // 2 sign with the network cut: the CLI decodes and checks it
      await ctx.setOffline(true);
      await page.fill('#to', TO);
      await page.fill('#amount', '1.5');
      await page.fill('#fee', '0.01');
      await page.click('#sign');
      await page.waitForSelector('#signedBox:not([hidden])');
      const text = await page.inputValue('#signedText');
      const viaCli = cli.decodePQTransfer(text);
      assert.equal(viaCli.transfer.amount, 15n * E18 / 10n);
      assert.equal(viaCli.transfer.key.toLowerCase(), ot.keyHash(k, PK));
      assert.equal(cli.checkPQTransfer(viaCli, { chainId: 3659, contract: OT_ADDR }).ok, true);
      await ctx.setOffline(false);
      // 3 check (offline signature + check()) and send
      await page.fill('#inText', 'ZOTX1:junk');
      await page.click('#check');
      await page.waitForFunction((x) => document.getElementById('verdict').textContent === x, OT.en.r_format);
      await page.fill('#inText', text);
      await page.click('#check');
      await page.waitForFunction((x) => document.getElementById('verdict').textContent === x, OT.en.r_ok);
      assert.match(await page.textContent('#details'), /1\.5 ZTPHY/);
      await page.click('#send');
      await page.waitForFunction(() => window.__calls.filter((c) => c.method === 'eth_sendTransaction').length === 2);
      s = await sends(page);
      assert.equal(s[1].data, ot.sendData(k, ot.decodeTransfer(text)));
      // claim
      await page.waitForFunction(() => !document.getElementById('claim').disabled);
      await page.click('#claim');
      await page.waitForFunction(() => window.__calls.filter((c) => c.method === 'eth_sendTransaction').length === 3);
      assert.equal((await sends(page))[2].data, ot.claimData(k));
      assert.ok((await page.evaluate(() => window.__calls)).some((c) => c.method === 'wallet_switchEthereumChain' && c.params[0].chainId === '0xe4b'));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
      for (const l of Object.keys(OT)) {
        await page.selectOption('#lang', l);
        assert.equal(await page.textContent('h1'), OT[l].title, l);
      }
      // forget: gone from storage
      await page.click('#forget');
      await page.waitForSelector('#keyNone:not([hidden])');
      assert.equal(await page.evaluate(() => localStorage.getItem('zetaphy-hub:offline-vault')), null);
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); open.close(); closed.close(); }
});
