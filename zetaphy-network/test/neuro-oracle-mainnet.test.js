// scripts/neuro-oracle-mainnet.js: the NeuroOracle receivers on BNB Chain and Base reuse each Saphan route's ISM,
// timelock and multisig and the official Mailbox; the ZETAPHY proposal only schedules sender.setReceiver through the
// timelock (48 h); the relayer whitelist gains exactly the sender -> chain lane once a receiver is recorded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Interface, getAddress, zeroPadValue } from 'ethers';
import * as M from '../src/saphanmainnet.js';
import { plan, receiverArgs, proposal, deploy, stepId, SENDER, ZETAPHY_TIMELOCK, ROUTES } from '../scripts/neuro-oracle-mainnet.js';
import { context } from '../scripts/saphan-mainnet.js';
import { TIMELOCK_ABI, operationId, DEFAULT_DELAY } from '../src/timelock.js';
import { GOV_MODULE_BECH32 } from '../src/timelockcli.js';

const cfg = M.loadMainnet();
const recorded = M.loadState();
// the state as it was before the receivers went out (2026-12-11): the plan, dry run and whitelist cases start from it
const state = { ...recorded, steps: Object.fromEntries(Object.entries(recorded.steps).filter(([k]) => !k.startsWith('neuro-oracle-'))) };
const TL = new Interface(TIMELOCK_ABI);
const SND = new Interface(['function setReceiver(uint32 domain, bytes32 receiver)']);
const O = { bsc: '0x' + 'b5'.repeat(20), base: '0x' + 'ba'.repeat(20) };
const withOracles = (names) => ({ ...state, steps: { ...state.steps, ...Object.fromEntries(names.map((n) => [stepId(n), { oracle: getAddress(O[n]), sender: SENDER, block: 1 }])) } });

test('the sender and the timelock are the mainnet ones', () => {
  assert.equal(SENDER, '0xbf783121F375a27bB724f7D69CA2e58b14204f7A');
  assert.equal(ZETAPHY_TIMELOCK, getAddress(state.steps['zetaphy-vault'].governance), 'the timelock that governs the Saphan vaults');
});

test('each receiver reuses its Saphan route: Mailbox, our ISM, the route timelock (governance) and multisig (guardian)', () => {
  for (const n of ROUTES) {
    const a = receiverArgs(cfg, state, n), r = M.route(cfg, n), roles = state.steps[r.steps.roles];
    assert.equal(a.mailbox, getAddress(r.core.mailbox), n);
    assert.equal(a.domain, r.domain);
    assert.equal(a.ism, getAddress(roles.ism));
    assert.equal(a.governance, getAddress(roles.timelock));
    assert.equal(a.guardian, getAddress(roles.multisig));
    assert.equal(a.zetaphyDomain, 3659);
    assert.equal(a.zetaphyChainId, 3659);
    assert.equal(a.sender, SENDER);
  }
  assert.deepEqual(plan(cfg, state).map((p) => [p.route, p.domain, p.deployed]), [['bsc', 56, null], ['base', 8453, null]]);
  assert.throws(() => receiverArgs(cfg, state, 'arbitrum'), /--route bsc\|base/);
});

test('deploy without --send sends nothing and names every role', async () => {
  const ctx = context({ cfg, state: structuredClone(state), send: false });
  const r = await deploy(ctx, 'bsc');
  assert.match(r.wouldDeploy, /NeuroOracle\(mailbox 0x2971b9Aec44bE4eb673DF1B88cDB57b96eefe8a4/);
  assert.match(r.wouldDeploy, /governance 0x7841608c96da5D35cbedFa13139A9f9952fc7695 \(timelock\)/);
  assert.equal(ctx.state.steps[stepId('bsc')], undefined, 'nothing recorded');
});

test('no receiver yet: no proposal', () => {
  assert.throws(() => proposal(cfg, state), /no receiver deployed yet/);
});

test('the proposal: the gov module asks the ZETAPHY timelock to schedule setReceiver per deployed route, 48 h, nothing else', () => {
  const { proposal: p, ops } = proposal(cfg, withOracles(['bsc', 'base']));
  assert.equal(p.messages.length, 2);
  assert.equal(p.deposit, '10000000000000000000000azetaphy');
  const seen = {};
  for (const m of p.messages) {
    assert.equal(m['@type'], '/zetaphy.pq.v1.MsgEVMCall');
    assert.equal(m.Sender, GOV_MODULE_BECH32);
    assert.equal(m.To, ZETAPHY_TIMELOCK);
    assert.equal(m.Value, '0');
    const tx = TL.parseTransaction({ data: '0x' + Buffer.from(m.Data, 'base64').toString('hex') });
    assert.equal(tx.name, 'schedule');
    const [target, value, data, , salt, delay] = tx.args;
    assert.equal(target, SENDER);
    assert.equal(value, 0n);
    assert.equal(delay, BigInt(DEFAULT_DELAY));
    const call = SND.parseTransaction({ data });
    assert.equal(call.name, 'setReceiver');
    seen[Number(call.args[0])] = call.args[1];
    assert.equal(operationId({ target, value, data, salt }), ops.find((o) => o.domain === Number(call.args[0])).id);
  }
  assert.deepEqual(seen, { 56: zeroPadValue(O.bsc, 32), 8453: zeroPadValue(O.base, 32) });
  assert.match(p.summary ?? JSON.stringify(p), /No funds move/);
  // one route only
  assert.equal(proposal(cfg, withOracles(['bsc'])).proposal.messages.length, 1);
});

test('a receiver recorded for another sender is refused', () => {
  const s = withOracles(['bsc']);
  s.steps[stepId('bsc')].sender = '0x' + '99'.repeat(20);
  assert.throws(() => proposal(cfg, s), /was deployed for sender/);
});

test('relayer whitelist: the sender -> chain lane appears only once the receiver is recorded', () => {
  const lane = (wl, d) => wl.some((w) => w.originDomain === 3659 && w.destinationDomain === d && w.senderAddress.toLowerCase() === zeroPadValue(SENDER, 32).toLowerCase());
  const before = M.relayerWhitelist(cfg, state);
  assert.equal(lane(before, 56) || lane(before, 8453), false);
  const after = M.relayerWhitelist(cfg, withOracles(['bsc']));
  assert.equal(after.length, before.length + 1);
  assert.ok(lane(after, 56));
  assert.equal(lane(after, 8453), false);
});

test('the mainnet record: one receiver per route, for this sender, with its route\'s roles; the committed proposal matches it', async () => {
  const { readFileSync } = await import('node:fs');
  for (const n of ROUTES) {
    const d = recorded.steps[stepId(n)], a = receiverArgs(cfg, state, n);
    assert.ok(d?.oracle, `${stepId(n)} recorded`);
    assert.equal(getAddress(d.sender), SENDER);
    assert.equal(getAddress(d.ism), a.ism);
    assert.equal(getAddress(d.governance), a.governance);
    assert.equal(getAddress(d.guardian), a.guardian);
    assert.equal(d.domain, a.domain);
    assert.match(d.tx, /^0x[0-9a-f]{64}$/);
  }
  const committed = JSON.parse(readFileSync(new URL('../../zetaphy-chain/proposals/neuro-oracle.json', import.meta.url), 'utf8'));
  assert.deepEqual(committed, JSON.parse(JSON.stringify(proposal(cfg, recorded).proposal)));
});
