// scripts/validator-program.js: the delegation program's rules on a fake chain (REST + JSON-RPC answered here): the
// project's validator is excluded, jailed / low-uptime / new / high-commission / big / under-bonded validators fail
// with their reason, a passing validator gets the base amount plus the quantum-lock and Neuro-runner bonuses, the
// committed config is the one the docs describe, and the scoreOf selector is the contract's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Interface, Wallet } from 'ethers';
import { run, evaluate, valconsOf, operatorAccount, delegationCommands, provenRunners, proofMessage, SCORE_OF, WORKER_REPUTATION } from '../scripts/validator-program.js';
import { toBech32 } from '../src/pqtx.js';

const cfg = JSON.parse(readFileSync(new URL('../../zetaphy-chain/mainnet/zetaphy_3659-1/validator-program.json', import.meta.url), 'utf8'));
const Z = 10n ** 18n;
const PROJECT = 'zetaphyvaloper1l9fxu7xn7yrug9rlsve9hs4mgtpn9zej9tqvx8';
const valoper = (n) => toBech32(Uint8Array.from({ length: 20 }, () => n), 'zetaphyvaloper');
const key = (n) => ({ '@type': '/cosmos.crypto.ed25519.PubKey', key: Buffer.alloc(32, n).toString('base64') });
const val = (n, o = {}) => ({ operator_address: n === 0 ? PROJECT : valoper(n), consensus_pubkey: key(n), jailed: false, status: 'BOND_STATUS_BONDED', tokens: String(1000n * Z),
  description: { moniker: `v${n}` }, commission: { commission_rates: { rate: '0.050000000000000000', max_change_rate: '0.010000000000000000' } }, ...o });

test('the committed config: the project validator excluded, rules and amounts as the docs say', () => {
  assert.deepEqual(cfg.excludeOperators, [PROJECT]);
  assert.equal(cfg.rules.minUptime, 0.95);
  assert.equal(cfg.rules.maxVotingPowerShare, 0.1);
  assert.equal(cfg.fund, toBech32(Buffer.from('53E762B680b28a378cE33eafc6b6384D9DF4B989', 'hex'), 'zetaphy'), 'the Community multisig of the mainnet README');
  assert.equal(new Interface(JSON.parse(readFileSync(new URL('../artifacts/WorkerReputation.json', import.meta.url), 'utf8')).abi).getFunction('scoreOf').selector, SCORE_OF);
  assert.equal(WORKER_REPUTATION, '0x3B7E5AA0417d445dd0c584CBA6A0Fb5D62b1dbe2');
});

test('address helpers: valcons = sha256(ed25519 key)[:20]; the operator account has the same bytes', () => {
  assert.equal(valconsOf(key(7)), toBech32(createHash('sha256').update(Buffer.alloc(32, 7)).digest().subarray(0, 20), 'zetaphyvalcons'));
  assert.equal(valconsOf({ '@type': '/other', key: 'x' }), null);
  const a = operatorAccount(valoper(9));
  assert.equal(a.hex, '0x' + '09'.repeat(20));
  assert.equal(a.bech32, toBech32(Uint8Array.from({ length: 20 }, () => 9), 'zetaphy'));
});

test('run(): every rule, the bonuses, the gov.sh amounts, against a fake chain', async () => {
  const now = Date.parse('2026-12-02T00:00:00Z');
  const day = 86400000;
  // 0 project, 1 good+PQ+runner, 2 jailed, 3 low uptime, 4 new, 5 high commission, 6 under-bonded self, 7 plain good, 8 unbonded
  const vals = [val(0, { tokens: String(30000n * Z) }), val(1), val(2, { jailed: true }), val(3), val(4), val(5, { commission: { commission_rates: { rate: '0.200000000000000000', max_change_rate: '0.010000000000000000' } } }),
    val(6), val(7), val(8, { status: 'BOND_STATUS_UNBONDED' })];
  const start = { 1: 10, 2: 10, 3: 10, 4: 900, 5: 10, 6: 10, 7: 10, 8: 10, 0: 1 };
  const blockTime = (h) => new Date(now - (h === 900 ? 3 : 30) * day).toISOString();
  const missed = { 3: 1000 };
  const infos = vals.map((v, i) => ({ address: valconsOf(v.consensus_pubkey), start_height: String(start[i]), missed_blocks_counter: String(missed[i] ?? 0) }));
  const get = async (p) => {
    if (p.startsWith('/cosmos/staking/v1beta1/validators?')) return { validators: vals };
    if (p === '/cosmos/slashing/v1beta1/params') return { params: { signed_blocks_window: '10000' } };
    if (p.startsWith('/cosmos/slashing/v1beta1/signing_infos')) return { info: infos };
    if (p === '/cosmos/base/tendermint/v1beta1/blocks/latest') return { block: { header: { height: '5000', time: new Date(now).toISOString() } } };
    let m = /blocks\/(\d+)$/.exec(p);
    if (m) return { block: { header: { height: m[1], time: blockTime(Number(m[1])) } } };
    m = /validators\/(zetaphyvaloper1[0-9a-z]+)\/delegations\//.exec(p);
    if (m) { const i = vals.findIndex((v) => v.operator_address === m[1]); return { delegation_response: { balance: { amount: String((i === 6 ? 10n : 1000n) * Z) } } }; }
    throw new Error(`unexpected ${p}`);
  };
  const acct1 = operatorAccount(valoper(1));
  const calls = [];
  const rpc = async (method, params) => {
    calls.push(method);
    if (method === 'zetaphy_pqAccount') return { exists: true, quantumLockedTo: params[0] === acct1.bech32 ? 'zetaphy1controller' : '' };
    if (method === 'eth_call') {
      assert.equal(params[0].to, WORKER_REPUTATION);
      return params[0].data.endsWith(acct1.hex.slice(2)) ? '0x' + (800).toString(16).padStart(64, '0') : '0x' + '0'.repeat(64);
    }
    throw new Error(method);
  };
  const { results, picked } = await run({ get, rpc, cfg, now });
  const by = Object.fromEntries(results.map((r) => [r.moniker, r]));
  assert.match(by.v0.reasons.join(), /project's own validator/);
  assert.match(by.v0.reasons.join(), /voting power/);
  assert.match(by.v2.reasons.join(), /jailed/);
  assert.match(by.v3.reasons.join(), /uptime 90\.00% < 95%/);
  assert.match(by.v4.reasons.join(), /signing for 3\.0 days < 14/);
  assert.match(by.v5.reasons.join(), /commission 20\.0% > 10%/);
  assert.match(by.v6.reasons.join(), /self-delegation under 1000 ZTPHY/);
  assert.match(by.v8.reasons.join(), /not in the active set/);
  assert.deepEqual(by.v1.bonus, ['quantum-locked operator', 'Neuro runner (score 800)']);
  assert.equal(by.v1.amountZtphy, 20000n);
  assert.equal(by.v7.amountZtphy, 10000n);
  assert.deepEqual(picked.map((p) => p.moniker), ['v1', 'v7'], 'only passing validators, biggest bonus first');
  assert.deepEqual(delegationCommands(picked, cfg), [
    `bash ~/gov.sh --from ${cfg.fund} --generate-only delegate-1.json delegate ${valoper(1)} 20000 ${cfg.fund}`,
    `bash ~/gov.sh --from ${cfg.fund} --generate-only delegate-2.json delegate ${valoper(7)} 10000 ${cfg.fund}`,
  ], 'unsigned transactions from the multisig, never sent by the script');
  assert.ok(!calls.includes('eth_sendRawTransaction') && !calls.includes('eth_sendTransaction'), 'nothing is sent');
});

test('evaluate(): a validator with a share at the cap fails, under it passes', () => {
  const v = val(9, { tokens: String(10n * Z) });
  const base = { info: { missed_blocks_counter: '0' }, window: 10000, started: { days: 30 }, selfDelegation: 1000n * Z };
  assert.equal(evaluate(v, { ...base, totalTokens: 100n * Z }, cfg).ok, false, '10% is at the cap');
  assert.equal(evaluate(v, { ...base, totalTokens: 1000n * Z }, cfg).ok, true);
});

test('runner proofs: a worker key that signed for a validator counts; a wrong signer or another validator does not', async () => {
  const w = Wallet.createRandom();
  const other = Wallet.createRandom();
  const op = valoper(7);
  const good = { operator: op, worker: w.address, signature: await w.signMessage(proofMessage(w.address, op)) };
  const forged = { operator: op, worker: w.address, signature: await other.signMessage(proofMessage(w.address, op)) };
  const elsewhere = { operator: valoper(8), worker: w.address, signature: good.signature };
  assert.deepEqual(provenRunners({ runnerProofs: [good, forged, elsewhere, { operator: op, worker: 'x', signature: '0x' }] }), { [op]: [w.address] });
  assert.match(proofMessage(w.address.toLowerCase(), op), new RegExp(`runner ${w.address} runs for validator ${op}$`));
});
