// On-chain invariants (scripts/onchain-invariants.js): the pure campaign rules, then the whole check against a
// stand-in chain (healthy, broken in each way, swapped code, not answering), the deployment records it reads, and the
// daily report raising the alert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { campaignViolations, checkChain, codeHash, sel, targets, readInfo } from '../scripts/onchain-invariants.js';
import { selfScan, toMarkdown } from '../scripts/zetaphy-selfscan.js';

const ZERO = '0x0000000000000000000000000000000000000000';
const TOKEN = '0x' + '77'.repeat(20);
const base = { token: ZERO, total: 100n, leaves: 4n, deadline: 2000n, claimed: 30n, count: 1n, aborted: false, balance: 70n };

test('campaign rules: a healthy campaign passes; each broken rule is named', () => {
  assert.deepEqual(campaignViolations(base, 1000), []);
  assert.deepEqual(campaignViolations({ ...base, balance: 999n }, 1000), [], 'holding more than owed is fine');
  assert.deepEqual(campaignViolations({ ...base, balance: 0n }, 3000), [], 'after the deadline the rest may be swept');
  const names = (info, now = 1000) => campaignViolations(info, now).map((v) => `${v.what}:${v.sev}`);
  assert.deepEqual(names({ ...base, claimed: 101n }), ['claimed at most total:high']);
  assert.deepEqual(names({ ...base, count: 5n }), ['claims at most list entries:high']);
  assert.deepEqual(names({ ...base, aborted: true, balance: 0n }), ['an aborted campaign paid no one:high']);
  assert.deepEqual(names({ ...base, aborted: true, count: 0n, claimed: 0n, balance: 0n }), [], 'aborted and swept');
  assert.deepEqual(names({ ...base, balance: 69n }), ['open campaign holds what it owes:high']);
  assert.deepEqual(names({ ...base, token: TOKEN, balance: 69n }), ['open campaign holds what it owes:medium'], 'a token may change its own balanceOf');
});

test('readInfo reads info() return data and refuses other shapes', () => {
  const w = (n) => BigInt(n).toString(16).padStart(64, '0');
  const hex = `0x${w(0)}${w(1)}${w(2)}${w(100)}${w(4)}${w(5)}${w(2000)}${w(30)}${w(1)}${w(0)}${w(70)}${w(384)}${w(0)}`;
  assert.deepEqual(readInfo(hex), { ...base });
  assert.equal(readInfo('0x' + w(1)), null);
  assert.equal(readInfo('0x'), null);
});

const FACTORY = '0x627d17CF5c98A9cfa445E4A927fA2Dd6758Ec296';
const MULTI = '0xf5Eb6438ef610C0f929574f935e2fd24AADa81a7';
const STF = '0xEB9c91Dcb22905740F89D99433B752805566A749';
const CODE = { [FACTORY.toLowerCase()]: '0x6001600101', [MULTI.toLowerCase()]: '0x6002600201', [STF.toLowerCase()]: '0x6003600301' };
const C1 = '0x' + 'c1'.repeat(20);
const T1 = '0x' + 'd1'.repeat(20);
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
const aw = (a) => a.replace(/^0x/, '').toLowerCase().padStart(64, '0');

/** A stand-in chain with one airdrop campaign and one safe token; `bad` breaks one thing. */
function chain(bad = null) {
  const asked = [];
  const fetchImpl = async (url, init) => {
    const { method, params } = JSON.parse(init.body);
    asked.push(method);
    const ok = (result) => ({ ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: 1, result }) });
    if (bad === 'down') return { ok: false, status: 502, json: async () => ({}) };
    if (method === 'eth_getBlockByNumber') return ok({ timestamp: '0x3e8' }); // 1000
    if (method === 'eth_getCode') return ok(bad === 'code' && params[0] === FACTORY ? '0x60016001ff' : CODE[params[0].toLowerCase()] ?? '0x');
    if (method === 'eth_getBalance') return ok(bad === 'multisend-balance' ? '0x5' : '0x0');
    if (method !== 'eth_call') return { ok: true, json: async () => ({ error: { message: 'no' } }) };
    const { to, data } = params[0];
    const s = data.slice(0, 10);
    if (to === FACTORY && s === sel('campaignCount()')) return ok(`0x${w(1)}`);
    if (to === FACTORY && s === sel('campaignAt(uint256)')) return ok(`0x${aw(C1)}`);
    if (to === FACTORY && s === sel('isCampaign(address)')) return ok(`0x${w(bad === 'not-mine' ? 0 : 1)}`);
    if (to === C1 && s === sel('info()')) {
      const claimed = bad === 'overpaid' ? 101 : 30;
      const balance = bad === 'short' ? 10 : 70;
      return ok(`0x${w(0)}${w(1)}${w(2)}${w(100)}${w(4)}${w(5)}${w(2000)}${w(claimed)}${w(1)}${w(0)}${w(balance)}${w(384)}${w(0)}`);
    }
    if (to === STF && s === sel('allTokensLength()')) return ok(`0x${w(1)}`);
    if (to === STF && s === sel('allTokens(uint256)')) return ok(`0x${aw(T1)}`);
    if (to === STF && s === sel('isSafeToken(address)')) return ok(`0x${w(1)}`);
    if (to === T1 && s === sel('factory()')) return ok(`0x${aw(STF)}`);
    if (to === T1 && s === sel('owner()')) return ok(`0x${aw(bad === 'owner' ? TOKEN : ZERO)}`);
    if (to === T1 && s === sel('totalSupply()')) return ok(`0x${w(bad === 'supply' ? 10n ** 34n : 10n ** 24n)}`);
    return { ok: true, json: async () => ({ error: { message: 'execution reverted' } }) };
  };
  return { fetchImpl, asked };
}
const target = {
  chainId: 3659, rpc: 'https://rpc.example',
  airdrop: { factory: FACTORY, factoryHash: codeHash(CODE[FACTORY.toLowerCase()]), multisend: MULTI, multisendHash: codeHash(CODE[MULTI.toLowerCase()]) },
  safeTokens: { factory: STF, hash: codeHash(CODE[STF.toLowerCase()]) },
};
const sevs = (r) => r.checks.filter((c) => c.sev !== 'ok' && c.sev !== 'info').map((c) => `${c.what}:${c.sev}`);

test('a healthy chain: every invariant holds, read-only methods only', async () => {
  const { fetchImpl, asked } = chain();
  const r = await checkChain(target, { fetchImpl });
  assert.deepEqual(sevs(r), []);
  assert.ok(r.checks.some((c) => c.what === 'airdrop campaigns' && /1 of 1 checked; all invariants hold/.test(c.result)));
  assert.ok(r.checks.some((c) => c.what === 'safe tokens' && /all invariants hold/.test(c.result)));
  assert.deepEqual([...new Set(asked)].sort(), ['eth_call', 'eth_getBalance', 'eth_getBlockByNumber', 'eth_getCode']);
});

test('each broken invariant on the chain is reported with its rating', async () => {
  const cases = {
    overpaid: [`campaign ${C1}: claimed at most total:high`],
    short: [`campaign ${C1}: open campaign holds what it owes:high`],
    'not-mine': [`campaign ${C1}:high`],
    code: ['AirdropFactory code:high'],
    'multisend-balance': ['Multisend holds no native coin:medium'],
    owner: [`token ${T1}: owner():high`],
    supply: [`token ${T1}: supply within the cap:high`],
  };
  for (const [bad, want] of Object.entries(cases)) assert.deepEqual(sevs(await checkChain(target, chain(bad))), want, bad);
});

test('a chain that does not answer is "not checked", never a violation', async () => {
  const r = await checkChain(target, chain('down'));
  assert.deepEqual(sevs(r), []);
  assert.match(r.checks[0].result, /not checked today/);
});

test('targets come from the deployment records in the repository', () => {
  const t = targets(new URL('../..', import.meta.url).pathname);
  const ids = t.map((x) => x.chainId);
  for (const id of [56, 3659, 8453]) assert.ok(ids.includes(id), `chain ${id}`);
  const z = t.find((x) => x.chainId === 3659);
  assert.equal(z.airdrop.factory, FACTORY);
  assert.equal(z.safeTokens.factory, STF);
  assert.match(z.safeTokens.hash, /^0x[0-9a-f]{64}$/);
});

test('the daily report: a broken invariant raises the alert and is listed', async () => {
  const root = mkdtempSync(join(tmpdir(), 'inv-'));
  mkdirSync(join(root, 'zetaphy-create', 'deployments'), { recursive: true });
  writeFileSync(join(root, 'zetaphy-create/deployments/airdrop-service.json'), JSON.stringify({
    factory: { address: FACTORY, runtimeCodeHash: target.airdrop.factoryHash }, multisend: { address: MULTI, runtimeCodeHash: target.airdrop.multisendHash }, chains: { 3659: {} },
  }));
  const { fetchImpl } = chain('overpaid');
  const osvAndChain = async (url, init) => (url.includes('osv.dev') ? { ok: true, json: async () => ({ results: [] }) } : url === 'https://rpc.example' ? fetchImpl(url, init) : { ok: false, status: 404 });
  const r = await selfScan({ root, endpoints: [], fetchImpl: osvAndChain, rpcs: { 3659: 'https://rpc.example' } });
  assert.equal(r.alert, true);
  assert.equal(r.broken.length, 1);
  const md = toMarkdown(r);
  assert.match(md, /## On-chain invariants of our contracts/);
  assert.match(md, /claimed at most total/);
  const healthy = await selfScan({ root, endpoints: [], fetchImpl: async (url, init) => (url.includes('osv.dev') ? { ok: true, json: async () => ({ results: [] }) } : chain().fetchImpl(url, init)), rpcs: { 3659: 'https://rpc.example' } });
  assert.equal(healthy.alert, false);
});
