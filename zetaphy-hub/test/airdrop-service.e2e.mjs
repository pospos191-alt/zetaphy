// Browser test: airdrop-service.html on a built dist/, served with the site's CSP, against the REAL contracts
// (zetaphy-create/artifacts: AirdropFactory, Multisend, put at their common addresses through the deterministic
// CREATE2 deployer, and a SafeToken as the coin) in an in-memory EVM behind the Polygon RPC the page knows and a
// stand-in wallet. Create: the wallet switched to the chain, the token read and checked by Neuro, the list, its file
// published at a link and checked, approve + create, the campaign link. Claim: the published list rebuilt and checked
// against the chain, the claim (no approval asked), the coins arrive, then "already claimed"; a link to something
// that is not a campaign is refused. Send now (native coin, Multisend). My campaigns: cancel is offered before any
// claim only; after the end, what is left goes back to the creator. Thai words; a phone with no sideways scroll.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { Interface, getAddress, keccak256, getBytes, toUtf8Bytes, hexlify, randomBytes, ZeroHash } from 'ethers';
import { EVM } from '@ethereumjs/evm';
import { Common, Chain, Hardfork } from '@ethereumjs/common';
import { Address, Account, hexToBytes, bytesToHex } from '@ethereumjs/util';
import * as C from '../airdrop-service-core.js';
import { AS } from '../airdrop-service-i18n.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, '..', 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const art = (n) => JSON.parse(readFileSync(join(HERE, '..', '..', 'zetaphy-create', 'artifacts', `${n}.json`), 'utf8'));
const E18 = 10n ** 18n;
const POLYGON = C.chainById(137);
const LIST_URL = 'https://lists.example.org/drop/list.csv';
// the standard deterministic deployer's runtime (0x4e59b448…956C on most EVM chains)
const DEPLOYER_CODE = '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3';

async function chain() {
  const common = Common.custom({ chainId: 137n }, { baseChain: Chain.Mainnet, hardfork: Hardfork.Cancun });
  const blockchain = { async getBlock(n) { const h = getBytes(keccak256(`0x${BigInt(n).toString(16).padStart(64, '0')}`)); return { hash: () => h }; }, shallowCopy() { return this; } };
  const evm = await EVM.create({ common, blockchain });
  const sm = evm.stateManager;
  let number = 100n, time = BigInt(Math.floor(Date.now() / 1000)) + 60n;
  const receipts = new Map();
  const block = () => ({ header: { number, timestamp: time, coinbase: Address.zero(), difficulty: 0n, prevRandao: new Uint8Array(32), gasLimit: 30_000_000n, baseFeePerGas: 0n, cliqueSigner: () => Address.zero(), getBlobGasPrice: () => 0n } });
  const sent = [];
  async function tx(from, to, data, value = 0n) {
    const r = await evm.runCall({ caller: Address.fromString(from), to: to ? Address.fromString(to) : undefined, data: hexToBytes(data || '0x'), value, gasLimit: 15_000_000n, block: block() });
    const hash = keccak256(toUtf8Bytes(`${number}:${from}:${data}:${Math.random()}`));
    const logs = (r.execResult.logs ?? []).map(([a, topics, d]) => ({ address: bytesToHex(a), topics: topics.map(bytesToHex), data: bytesToHex(d) }));
    receipts.set(hash, { transactionHash: hash, blockNumber: `0x${number.toString(16)}`, status: r.execResult.exceptionError ? '0x0' : '0x1', logs });
    sent.push({ from, to, data, value, ok: !r.execResult.exceptionError });
    number += 2n; time += 6n;
    return { hash, ok: !r.execResult.exceptionError, created: r.createdAddress?.toString(), ret: bytesToHex(r.execResult.returnValue) };
  }
  async function ethCall({ from, to, data, value }) {
    await sm.checkpoint();
    try {
      const r = await evm.runCall({ caller: from ? Address.fromString(from) : Address.zero(), to: Address.fromString(to), data: hexToBytes(data ?? '0x'), value: BigInt(value ?? 0), gasLimit: 15_000_000n, block: block() });
      if (r.execResult.exceptionError) throw Object.assign(new Error('execution reverted'), { code: 3, data: bytesToHex(r.execResult.returnValue) });
      return bytesToHex(r.execResult.returnValue);
    } finally { await sm.revert(); }
  }
  /** The node: what a public RPC and the wallet answer (reads only here). */
  async function rpc(method, params = []) {
    switch (method) {
      case 'eth_chainId': return '0x89';
      case 'net_version': return '137';
      case 'eth_blockNumber': return `0x${number.toString(16)}`;
      case 'eth_gasPrice': return '0x3b9aca00';
      case 'eth_getBlockByNumber': return { number: `0x${number.toString(16)}`, timestamp: `0x${time.toString(16)}` };
      case 'eth_getCode': return bytesToHex(await sm.getContractCode(Address.fromString(params[0])));
      case 'eth_getBalance': return `0x${((await sm.getAccount(Address.fromString(params[0])))?.balance ?? 0n).toString(16)}`;
      case 'eth_getStorageAt': return bytesToHex(await sm.getContractStorage(Address.fromString(params[0]), hexToBytes(`0x${BigInt(params[1]).toString(16).padStart(64, '0')}`))).padEnd(66, '0');
      case 'eth_call': return ethCall(params[0]);
      case 'eth_getTransactionReceipt': return receipts.get(params[0]) ?? null;
      default: throw Object.assign(new Error(`${method} not supported here`), { code: -32601 });
    }
  }
  const call = async (to, iface, fn, args = []) => { const o = iface.decodeFunctionResult(fn, await ethCall({ to, data: iface.encodeFunctionData(fn, args) })); return o.length === 1 ? o[0] : o; };
  const balance = async (a) => (await sm.getAccount(Address.fromString(a)))?.balance ?? 0n;
  return { sm, tx, rpc, call, balance, sent, fund: (a, v) => sm.putAccount(Address.fromString(a), new Account(0n, v)), putCode: (a, c) => sm.putContractCode(Address.fromString(a), hexToBytes(c)), advance: (s) => { time += BigInt(s); } };
}

test('airdrop service: create a token campaign, claim it from its link, send now, cancel/return in My campaigns', { timeout: 300_000 }, async () => {
  const c = await chain();
  const ME = getAddress(hexlify(randomBytes(20))), BOB = getAddress(hexlify(randomBytes(20))), CAROL = getAddress(hexlify(randomBytes(20)));
  await c.fund(ME, 1000n * E18);
  // the service at its common addresses, exactly as on a real chain
  await c.putCode(C.SERVICE.create2Deployer, DEPLOYER_CODE);
  for (const n of ['AirdropFactory', 'Multisend']) assert.ok((await c.tx(ME, C.SERVICE.create2Deployer, ZeroHash + art(n).bytecode.slice(2))).ok, n);
  assert.equal(keccak256(await c.rpc('eth_getCode', [C.SERVICE.factory])), C.SERVICE.factoryCodeHash);
  // the coin: a SafeToken (fixed supply, minted to ME)
  const STF = new Interface(art('SafeTokenFactory').abi);
  const stf = (await c.tx(ME, null, art('SafeTokenFactory').bytecode)).created;
  const made = await c.tx(ME, stf, STF.encodeFunctionData('create', ['Drop Coin', 'DROP', 1_000_000n]));
  const TOKEN = getAddress(`0x${made.ret.slice(26)}`);
  const ERC = new Interface(['function balanceOf(address) view returns (uint256)']);
  assert.equal(await c.call(TOKEN, ERC, 'balanceOf', [ME]), 1_000_000n * E18);

  const listText = `address,amount\n${ME},100\n${BOB},250.5\n${CAROL},7\n`;
  const kec = (b) => getBytes(keccak256(b));
  const expected = C.buildTree(kec, C.parseList(listText, 18, kec).rows);
  const site = await serve(build(), { headers: { 'Content-Security-Policy': CSP } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    let walletChain = '0x1';
    const walletCalls = [];
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, acceptDownloads: true });
    await ctx.exposeFunction('__wallet', async (method, params) => {
      walletCalls.push(method);
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [ME];
      if (method === 'eth_chainId') return walletChain;
      if (method === 'wallet_switchEthereumChain') { walletChain = params[0].chainId; return null; }
      if (method === 'eth_sendTransaction') {
        const t = params[0];
        assert.equal(walletChain, '0x89', 'sent only on the chosen chain');
        assert.equal(getAddress(t.from), ME);
        return (await c.tx(ME, t.to, t.data, BigInt(t.value ?? 0))).hash;
      }
      if (method.startsWith('eth_sign') || method.startsWith('personal_')) throw new Error(`${method} must never be asked`);
      return c.rpc(method, params);
    });
    await ctx.addInitScript(() => {
      window.ethereum = { isMetaMask: true, request: ({ method, params }) => window.__wallet(method, params ?? []).catch((e) => { throw Object.assign(new Error(e.message), { code: /rejected/.test(e.message) ? 4001 : -32000 }); }) };
    });
    let listBody = listText; // replaced by the page's own file below
    const fetched = [];
    await ctx.route(() => true, async (route) => {
      const u = new URL(route.request().url());
      if (u.origin === new URL(site.url).origin) return route.continue();
      fetched.push(u.origin);
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST' };
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (u.href === new URL(POLYGON.rpc).href) {
        const b = JSON.parse(route.request().postData());
        const one = async (q) => { try { return { jsonrpc: '2.0', id: q.id, result: await c.rpc(q.method, q.params) }; } catch (e) { return { jsonrpc: '2.0', id: q.id, error: { code: e.code ?? -32000, message: e.message, data: e.data } }; } };
        const out = Array.isArray(b) ? await Promise.all(b.map(one)) : await one(b);
        return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(out) });
      }
      if (u.href === new URL(LIST_URL).href) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/csv' }, body: listBody });
      return route.fulfill({ status: 404, headers: cors, body: 'not here' }); // Sourcify and anything else
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${site.url}airdrop-service.html?lang=en`);
    await page.selectOption('#chain', '137');
    await page.waitForFunction(() => /code checked/.test(document.querySelector('#serviceState').textContent));
    await page.click('#wallets button');
    await page.waitForFunction(() => /Connected/.test(document.querySelector('#who').textContent));

    // ---- create ----
    await page.check('#coinToken');
    await page.fill('#token', TOKEN);
    await page.waitForFunction(() => /Drop Coin \(DROP\), 18 decimals/.test(document.querySelector('#coinState').textContent), null, { timeout: 30_000 });
    await page.waitForFunction(() => /Neuro: no risk|Neuro found medium/.test(document.querySelector('#neuroState').textContent), null, { timeout: 30_000 });
    if (await page.isVisible('#ackBox')) await page.check('#ack');
    await page.fill('#list', `${listText}${BOB},1\n`);
    assert.match(await page.textContent('#listErrors'), /Line 5: this address is already in the list/);
    assert.ok(await page.isDisabled('#createBtn'));
    await page.fill('#list', listText);
    assert.match(await page.textContent('#listState'), /3 wallets, 357\.5 DROP in total/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
    listBody = readFileSync(await dl.path(), 'utf8');
    assert.equal(listBody, C.listFile(expected), 'the page writes the canonical list file');
    await page.fill('#uri', LIST_URL);
    await page.click('#uriCheck');
    await page.waitForFunction(() => /matches this list/.test(document.querySelector('#uriState').textContent));
    assert.ok(!(await page.isDisabled('#createBtn')));
    await page.click('#createBtn');
    await page.waitForSelector('#done:not([hidden])', { timeout: 60_000 });
    const link = await page.getAttribute('#doneLink', 'href');
    const q = C.readLink(new URL(link).search);
    assert.equal(q.chainId, 137);
    const CAMP = getAddress(q.campaign);
    assert.equal(await c.call(TOKEN, ERC, 'balanceOf', [CAMP]), expected.total, 'the campaign holds exactly the total');
    const F = new Interface(art('AirdropFactory').abi);
    assert.equal(await c.call(C.SERVICE.factory, F, 'isCampaign', [CAMP]), true);
    const kinds = c.sent.map((s) => s.data.slice(0, 10));
    assert.deepEqual(kinds.slice(-2), [C.SEL.approve, C.SEL.create], 'approve exactly, then create');

    // ---- claim from the link ----
    const before = await c.call(TOKEN, ERC, 'balanceOf', [ME]);
    await page.goto(`${link}&lang=en`);
    await page.waitForFunction(() => /matches the campaign on chain \(3 wallets\)/.test(document.querySelector('#claimList').textContent), null, { timeout: 30_000 });
    assert.match(await page.textContent('#cNums'), /0 of 357\.5 DROP claimed by 0 of 3 wallets/);
    await page.fill('#whoAddr', BOB);
    await page.waitForFunction(() => /gets 250\.5 DROP/.test(document.querySelector('#youState').textContent));
    await page.fill('#whoAddr', getAddress(hexlify(randomBytes(20))));
    await page.waitForFunction(() => /not in the list/.test(document.querySelector('#youState').textContent));
    await page.fill('#whoAddr', ME);
    await page.waitForFunction(() => /gets 100 DROP/.test(document.querySelector('#youState').textContent));
    await page.click('#wallets button');
    await page.click('#claimBtn');
    await page.waitForFunction(() => /Claimed\./.test(document.querySelector('#txState').textContent), null, { timeout: 60_000 });
    assert.equal(await c.call(TOKEN, ERC, 'balanceOf', [ME]) - before, 100n * E18);
    await page.waitForFunction(() => /Already claimed/.test(document.querySelector('#youState').textContent));
    assert.equal(c.sent.at(-1).data.slice(0, 10), C.SEL.claim, 'a claim is one claim(): no approval');
    // a link to something that is not a campaign
    await page.fill('#campaignIn', C.campaignLink(`${site.url}airdrop-service.html`, 137, TOKEN));
    await page.click('#openBtn');
    await page.waitForFunction(() => /not a campaign/.test(document.querySelector('#claimState').textContent));
    // a published list that was changed after the campaign was made is refused
    listBody = listBody.replace(/,7(0+)$/m, ',8$1');
    await page.goto(`${link}&lang=en`);
    await page.waitForFunction(() => /does not match the campaign on chain \(root\)/.test(document.querySelector('#claimList').textContent), null, { timeout: 30_000 });
    assert.ok(await page.isHidden('#claimBtn'));

    // ---- send now (native coin) ----
    await page.goto(`${site.url}airdrop-service.html?lang=en&mode=push`);
    await page.selectOption('#chain', '137');
    await page.click('#wallets button');
    await page.waitForFunction(() => /code checked/.test(document.querySelector('#serviceState').textContent));
    await page.fill('#list', `${BOB},1.25\n${CAROL},2`);
    await page.waitForFunction(() => /Send to 2 wallets \(1 transactions\)/.test(document.querySelector('#pushBtn').textContent));
    await page.click('#pushBtn');
    await page.waitForFunction(() => /Sent to 2 wallets/.test(document.querySelector('#pushState').textContent), null, { timeout: 60_000 });
    assert.equal(await c.balance(BOB), 125n * E18 / 100n);
    assert.equal(await c.balance(CAROL), 2n * E18);
    assert.equal(await c.balance(C.SERVICE.multisend), 0n);

    // ---- my campaigns: no cancel once claimed; after the end, the rest goes back to the creator ----
    await page.goto(`${site.url}airdrop-service.html?lang=en&mode=mine`);
    await page.selectOption('#chain', '137');
    await page.click('#wallets button');
    await page.waitForFunction(() => /Open ·/.test(document.querySelector('#mineList').textContent), null, { timeout: 30_000 });
    assert.equal(await page.locator('#mineList button').count(), 0, 'claims started: no cancel; still open: no return');
    c.advance(31 * 86400);
    await page.reload();
    await page.selectOption('#chain', '137');
    await page.click('#wallets button');
    await page.waitForFunction(() => /Ended ·/.test(document.querySelector('#mineList').textContent), null, { timeout: 30_000 });
    const meBefore = await c.call(TOKEN, ERC, 'balanceOf', [ME]);
    await page.click('#mineList button');
    await page.waitForFunction(() => /Done\./.test(document.querySelector('#txState').textContent), null, { timeout: 60_000 });
    assert.equal(await c.call(TOKEN, ERC, 'balanceOf', [ME]) - meBefore, 257_500_000_000_000_000_000n);
    assert.equal(await c.call(TOKEN, ERC, 'balanceOf', [CAMP]), 0n);

    // ---- Thai, and a phone without sideways scroll ----
    await page.goto(`${site.url}airdrop-service.html?lang=th`);
    assert.equal(await page.textContent('h1'), AS.th.title);
    assert.equal(await page.textContent('#m-push'), AS.th.tabPush);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll at 360px');
    assert.ok(!walletCalls.some((m) => /sign|approve/i.test(m)), 'no signing method ever asked of the wallet');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); site.close(); }
});
