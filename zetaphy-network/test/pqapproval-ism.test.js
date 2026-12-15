// PQApprovalIsm + PQAndIsm (contracts/) and src/pqapprover.js: messages INTO ZETAPHY pass only with Hyperlane's ECDSA
// checkpoint signatures AND an approval from a native ML-DSA account, delivered through a Mailbox (helpers/HyperlaneKit.sol)
// with the metadata layout Hyperlane's relayer builds for an aggregation ISM.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { AbiCoder, Interface, getAddress, keccak256, solidityPacked, zeroPadValue, hexlify } from 'ethers';
import { createChain } from './helpers/evm.js';
import { kitArtifacts, messageIdMetadata, validator } from './helpers/hyperlanekit.js';
import { decideInbound, aggregationMetadata, BODY } from '../src/pqapprover.js';

const ZETAPHY = { domain: 3659, chainId: 3659 };
const HYP = validator(1), FORGER = validator(9);
const SYN = '0x68aa0f0144605024eCe1aDccFCC1626352779569', VAULT = '0xFA8F7a89A1f870bDFC03740FbF687e931B0b384A', TOKEN = '0x' + 'ee'.repeat(20);
const route = { name: 'bsc', synthetic: SYN, vault: VAULT, domain: 56, chainId: 56, originToken: TOKEN, releaseDailyLimit: 250_000n * 10n ** 18n };
const ALICE = '0x' + 'a1'.repeat(20), BOB = '0x' + 'b0'.repeat(20), CAROL = '0x' + 'c4'.repeat(20);

const body = (o = {}) => AbiCoder.defaultAbiCoder().encode(BODY, [o.srcChainId ?? 56, o.srcContract ?? SYN, o.nonce ?? 7, o.sender ?? ALICE, o.to ?? BOB, o.amount ?? 10n ** 18n,
  o.dstChainId ?? 3659, o.dstContract ?? VAULT, o.originToken ?? TOKEN]);
const message = (o = {}, recipient = VAULT) => solidityPacked(['uint8', 'uint32', 'uint32', 'bytes32', 'uint32', 'bytes32', 'bytes'],
  [o.version ?? 3, o.mnonce ?? 5, o.origin ?? 56, zeroPadValue(o.from ?? SYN, 32), o.destination ?? 3659, zeroPadValue(recipient, 32), o.body ?? body(o)]);
const sentFor = (m, o = {}) => [{ address: o.at ?? SYN, args: { messageId: o.id ?? keccak256(m), nonce: BigInt(o.nonce ?? 7), sender: o.sender ?? ALICE, to: o.to ?? BOB, amount: o.amount ?? 10n ** 18n } }];

// ---------------------------------------------------------------- the approver's decision

test('decideInbound: approves only a message from our synthetic to our vault that its own Sent event confirms', () => {
  const m = message();
  assert.deepEqual(decideInbound(m, { route, zetaphy: ZETAPHY, sent: sentFor(m) }), { approve: true, id: keccak256(m), to: getAddress(BOB), amount: 10n ** 18n });
  const no = (mm, sent = sentFor(mm), held = {}) => decideInbound(mm, { route, zetaphy: ZETAPHY, sent, held });
  assert.match(no(message({ origin: 8453 })).reason, /origin 8453/);
  assert.match(no(message({ from: ALICE })).reason, /not from the bsc synthetic/);
  assert.match(no(message({ destination: 1 })).reason, /not ZETAPHY/);
  assert.match(no(message({}, ALICE)).reason, /not the bsc vault/);
  assert.match(no(message({ srcChainId: 8453 })).reason, /another source/);
  assert.match(no(message({ dstContract: ALICE })).reason, /another destination/);
  assert.match(no(message({ originToken: ALICE })).reason, /another origin token/);
  assert.match(no(message({ amount: 0n }), sentFor(message({ amount: 0n }), { amount: 0n })).reason, /empty/);
  const m2 = message();
  assert.match(no(m2, []).reason, /no Sent event/);
  assert.match(no(m2, sentFor(m2, { at: ALICE })).reason, /no Sent event/, 'a Sent event of another contract does not count');
  assert.match(no(m2, sentFor(m2, { amount: 2n * 10n ** 18n })).reason, /disagree/);
  assert.match(no(m2, sentFor(m2, { to: ALICE })).reason, /disagree/);
  const big = message({ amount: 300_000n * 10n ** 18n });
  assert.match(no(big, sentFor(big, { amount: 300_000n * 10n ** 18n })).reason, /daily release limit/);
  const held = no(m2, sentFor(m2), { [BOB.toLowerCase()]: true });
  assert.equal(held.wait, true);
  assert.match(held.reason, /Neuro holds the receiver/);
});

test('aggregationMetadata: Hyperlane\'s (start, end) header, then each module\'s bytes', () => {
  assert.equal(aggregationMetadata(['0xaabb', '0x']), '0x' + '00000010' + '00000012' + '00000012' + '00000012' + 'aabb');
  assert.equal(aggregationMetadata([null, '0x01']), '0x' + '00000000'.repeat(2) + '00000010' + '00000011' + '01');
});

// ---------------------------------------------------------------- the contracts, through a Mailbox

let c, kit, mailbox, ecdsa, pq, and, rec;
const zMessage = (o = {}) => message(o, rec.address);
beforeEach(async () => {
  c = await createChain(['gov', 'relayer', 'pqbot', 'pqbot2', 'mallory']);
  kit = kitArtifacts();
  mailbox = await c.deployRaw(kit.KitMailbox, [3659], 'gov');
  rec = await c.deployRaw(kit.KitRecorder, [], 'gov');
  ecdsa = await c.deployRaw(kit.KitMessageIdMultisigIsm, [[HYP.address], 1], 'gov');
  pq = await c.deploy('PQApprovalIsm', [c.acct.gov.toString(), [c.acct.pqbot.toString()], 1], 'gov');
  and = await c.deploy('PQAndIsm', [ecdsa.address, pq.address], 'gov');
  await mailbox.send('gov', 'setDefaultIsm', [and.address]);
});
const deliver = (m, signers = [HYP], pqPart = '0x') => mailbox.send('relayer', 'process', [aggregationMetadata([hexlify(messageIdMetadata(m, signers)), pqPart]), m]);
/** Why process() fails: the ISM's custom error (name and args), or the Error(string) text. */
async function why(md, m) {
  const r = await c.rawCall('relayer', mailbox.address, mailbox.iface.encodeFunctionData('process', [md, m]));
  if (r.ok) return 'ok';
  try { const e = and.iface.parseError(r.returnHex); if (e && e.name !== 'Error') return `${e.name}(${e.args.join(',')})`; } catch { /* not ours */ }
  try { return AbiCoder.defaultAbiCoder().decode(['string'], '0x' + r.returnHex.slice(10))[0]; } catch { return r.returnHex; }
}
const md = (m, signers = [HYP]) => aggregationMetadata([hexlify(messageIdMetadata(m, signers)), '0x']);

test('PQAndIsm: what Hyperlane\'s relayer reads (aggregation, 2 of 2; the PQ module needs no metadata)', async () => {
  assert.equal(await and.call('moduleType'), 2n);
  const [mods, t] = await and.call('modulesAndThreshold', ['0x']);
  assert.deepEqual([...mods].map(getAddress), [getAddress(ecdsa.address), getAddress(pq.address)]);
  assert.equal(t, 2n);
  assert.equal(await pq.call('moduleType'), 6n, 'NULL: the relayer hands it empty metadata');
});

test('ECDSA signatures alone release nothing; with the ML-DSA account\'s approval the message is delivered', async () => {
  const m = zMessage();
  assert.equal(await why(md(m), m), 'ModuleFailed(1)', 'the PQ module refuses');
  await assert.rejects(deliver(m));
  assert.equal(await rec.call('count'), 0n);
  await assert.rejects(pq.send('mallory', 'approve', [keccak256(m)]), /NotApprover/);
  const ev = await pq.send('pqbot', 'approve', [keccak256(m)]);
  assert.equal(ev.find((e) => e?.name === 'Approved').args.id, keccak256(m));
  await deliver(m);
  assert.equal(await rec.call('count'), 1n);
  assert.equal(await rec.call('lastBody'), body());
});

test('an approval alone releases nothing: a forged or missing ECDSA part fails, and so do missing module ranges', async () => {
  const m = zMessage();
  await pq.send('pqbot', 'approve', [keccak256(m)]);
  assert.equal(await why(md(m, [FORGER]), m), '!threshold', 'a forged ECDSA checkpoint');
  assert.equal(await why(aggregationMetadata([null, '0x']), m), 'BadMetadata(0)');
  assert.equal(await why(aggregationMetadata([hexlify(messageIdMetadata(m, [HYP])), null]), m), 'BadMetadata(1)');
  assert.equal(await why('0x1234', m), 'BadMetadata(0)');
  assert.equal(await rec.call('count'), 0n);
  // another message's approval does not carry over
  const other = zMessage({ nonce: 8 });
  assert.equal(await why(md(other), other), 'ModuleFailed(1)');
  await deliver(m);
  assert.equal(await rec.call('count'), 1n);
});

test('governance: threshold 2 of 2 approvers; a removed approver no longer counts; only governance changes them', async () => {
  await assert.rejects(pq.send('mallory', 'setApprovers', [[c.acct.mallory.toString()], 1]), /NotGovernance/);
  await assert.rejects(pq.send('gov', 'setApprovers', [[c.acct.pqbot.toString(), c.acct.pqbot.toString()], 1]), /BadSet/);
  await assert.rejects(pq.send('gov', 'setApprovers', [[c.acct.pqbot.toString()], 2]), /BadSet/);
  await pq.send('gov', 'setApprovers', [[c.acct.pqbot.toString(), c.acct.pqbot2.toString()], 2]);
  const m = zMessage();
  await pq.send('pqbot', 'approve', [keccak256(m)]);
  assert.equal(await why(md(m), m), 'ModuleFailed(1)', 'one of two');
  await pq.send('pqbot2', 'approve', [keccak256(m)]);
  assert.equal(await pq.call('approvals', [keccak256(m)]), 2n);
  // pqbot removed: its earlier approval stops counting
  await pq.send('gov', 'setApprovers', [[c.acct.pqbot2.toString(), c.acct.mallory.toString()], 2]);
  assert.equal(await pq.call('approvals', [keccak256(m)]), 1n);
  assert.equal(await pq.call('isApprover', [c.acct.pqbot.toString()]), false);
  await assert.rejects(pq.send('pqbot', 'approve', [keccak256(m)]), /NotApprover/);
  await pq.send('mallory', 'approve', [keccak256(m)]);
  await deliver(m);
  assert.equal(await rec.call('count'), 1n);
  await assert.rejects(pq.send('mallory', 'setGovernance', [c.acct.mallory.toString()]), /NotGovernance/);
  await pq.send('gov', 'setGovernance', [c.acct.mallory.toString()]);
  assert.equal(getAddress(await pq.call('governance')), getAddress(c.acct.mallory.toString()));
});

test('PQAndIsm refuses a zero or doubled module at deploy', async () => {
  await assert.rejects(c.deploy('PQAndIsm', [ecdsa.address, ecdsa.address], 'gov'));
  await assert.rejects(c.deploy('PQAndIsm', ['0x' + '00'.repeat(20), pq.address], 'gov'));
  void Interface;
});

// ---------------------------------------------------------------- the approver's pass (scripts/pq-approver.js), on stub chains

test('approvePass: approves a checked Dispatch with ML-DSA once, skips what it approved, keeps a held one waiting', async () => {
  const { approvePass, ISM } = await import('../scripts/pq-approver.js');
  const { EVENTS } = await import('../src/neurovalidator.js');
  const R = { ...route, mailbox: '0x' + 'ad'.repeat(20), reorgPeriod: 'finalized', chunk: 1000, fromBlock: 100 };
  const good = message(), heldMsg = message({ nonce: 8, to: CAROL }), forged = message({ nonce: 9 });
  const tx = (i) => '0x' + String(i).repeat(64);
  const logOf = (m, i) => ({ ...EVENTS.encodeEventLog('Dispatch', [SYN, 3659, zeroPadValue(VAULT, 32), m]), address: R.mailbox, transactionHash: tx(i) });
  const sentLog = (m, o = {}) => ({ ...EVENTS.encodeEventLog('Sent', [BigInt(o.nonce ?? 7), o.sender ?? ALICE, o.to ?? BOB, o.amount ?? 10n ** 18n, keccak256(m)]), address: SYN });
  const receipts = { [tx(1)]: { logs: [sentLog(good)] }, [tx(2)]: { logs: [sentLog(heldMsg, { nonce: 8, to: CAROL })] }, [tx(3)]: { logs: [] } };
  const ranges = [];
  const p = {
    getBlock: async (t) => { assert.equal(t, 'finalized'); return { number: 2500 }; },
    getLogs: async (f) => { ranges.push([f.fromBlock, f.toBlock]); assert.equal(f.topics[1], zeroPadValue(SYN, 32).toLowerCase()); return f.fromBlock === 100 ? [logOf(good, 1), logOf(heldMsg, 2), logOf(forged, 3)] : []; },
    getTransactionReceipt: async (h) => receipts[h],
  };
  const approvedOnChain = new Set();
  let holdCarol = true;
  const CAROL_ = getAddress(CAROL);
  const THREATS = new Interface(['function isContractHeld(address who) view returns (bool, uint8)']);
  const zp = { call: async ({ to, data }) => {
    if (to === 'threats') { const [a] = THREATS.decodeFunctionData('isContractHeld', data); return THREATS.encodeFunctionResult('isContractHeld', [holdCarol && getAddress(a) === CAROL_, 1]); }
    const [id] = ISM.decodeFunctionData('approvedBy', data);
    return ISM.encodeFunctionResult('approvedBy', [approvedOnChain.has(id)]);
  } };
  const calls = [];
  const submitter = { callEVM: async (c2) => { calls.push(c2); approvedOnChain.add(ISM.decodeFunctionData('approve', c2.data)[0]); return { txHash: '0xfeed' }; }, confirm: async () => ({}) };
  const run = (state) => approvePass({ routes: [R], origin: async () => p, zp, submitter, me: '0x' + 'cc'.repeat(20), ism: '0x' + 'ab'.repeat(20), threats: 'threats', zetaphy: ZETAPHY, state });
  let r = await run({});
  assert.deepEqual(ranges, [[100, 1099], [1100, 2099], [2100, 2500]], 'chunks up to the finalized block');
  assert.deepEqual(r.approved, [keccak256(good)]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].evmGasLimit, 120_000n);
  assert.match(r.refused.map((x) => x.reason).join(';'), /no Sent event/, 'the message without its Sent event');
  assert.deepEqual(r.waiting, [tx(2)], 'Carol (the receiver) is held: waits');
  assert.deepEqual(r.state.routes.bsc.next, 2501);
  // next pass: nothing new; the hold is lifted: approved; the first one is not sent again
  holdCarol = false;
  r = await run(r.state);
  assert.deepEqual(r.approved, [keccak256(heldMsg)]);
  assert.equal(calls.length, 2);
  assert.deepEqual(r.state.routes.bsc.waiting, []);
});

test('approvePass: progress is kept after every block range, so a rate-limited pass resumes where it stopped', async () => {
  const { approvePass, ISM } = await import('../scripts/pq-approver.js');
  const { EVENTS } = await import('../src/neurovalidator.js');
  const R = { ...route, mailbox: '0x' + 'ad'.repeat(20), reorgPeriod: 'finalized', chunk: 1000, fromBlock: 100 };
  const good = message();
  const tx1 = '0x' + '1'.repeat(64);
  const logOf = (m) => ({ ...EVENTS.encodeEventLog('Dispatch', [SYN, 3659, zeroPadValue(VAULT, 32), m]), address: R.mailbox, transactionHash: tx1 });
  const sentLog = (m) => ({ ...EVENTS.encodeEventLog('Sent', [7n, ALICE, BOB, 10n ** 18n, keccak256(m)]), address: SYN });
  let failAt = 2100;
  const ranges = [];
  const p = {
    getBlock: async () => ({ number: 3500 }),
    getLogs: async (f) => { if (f.fromBlock === failAt) throw new Error('exceeded maximum retry limit'); ranges.push(f.fromBlock); return f.fromBlock === 1100 ? [logOf(good)] : []; },
    getTransactionReceipt: async () => ({ logs: [sentLog(good)] }),
  };
  const approvedOnChain = new Set();
  const zp = { call: async ({ data }) => ISM.encodeFunctionResult('approvedBy', [approvedOnChain.has(ISM.decodeFunctionData('approvedBy', data)[0])]) };
  const calls = [];
  const submitter = { callEVM: async (c) => { calls.push(c); approvedOnChain.add(ISM.decodeFunctionData('approve', c.data)[0]); return { txHash: '0xfeed' }; }, confirm: async () => ({}) };
  let saved = null;
  const run = (state) => approvePass({ routes: [R], origin: async () => p, zp, submitter, me: '0x' + 'cc'.repeat(20), ism: '0x' + 'ab'.repeat(20), zetaphy: ZETAPHY, state, onProgress: (s) => { saved = structuredClone(s); } });
  const first = await run({});
  assert.deepEqual(first.failed, [{ route: 'bsc', error: 'exceeded maximum retry limit' }], 'the failure is reported for its route');
  assert.deepEqual(ranges, [100, 1100]);
  assert.equal(saved.routes.bsc.next, 2100, 'kept up to the last range read');
  assert.equal(calls.length, 1, 'the message in a range already read was approved');
  failAt = -1;
  ranges.length = 0;
  const r = await run(saved);
  assert.deepEqual(ranges, [2100, 3100], 'resumes at the range that failed, not at fromBlock');
  assert.equal(calls.length, 1, 'nothing approved twice');
  assert.equal(r.state.routes.bsc.next, 3501);
});

test('approvePass: one route whose RPC fails does not stop the others; the failure is reported for its next RPC', async () => {
  const { approvePass, ISM } = await import('../scripts/pq-approver.js');
  const { EVENTS } = await import('../src/neurovalidator.js');
  const base = { ...route, name: 'base', mailbox: '0x' + 'ad'.repeat(20), reorgPeriod: 'finalized', chunk: 1000, fromBlock: 100 };
  const bsc = { ...route, name: 'bsc', mailbox: '0x' + 'ad'.repeat(20), reorgPeriod: 'finalized', chunk: 1000, fromBlock: 100 };
  const good = message();
  const tx1 = '0x' + '1'.repeat(64);
  const read = [];
  const limited = { getBlock: async () => ({ number: 3500 }), getLogs: async () => { throw new Error('exceeded maximum retry limit'); } };
  const free = {
    getBlock: async () => ({ number: 1500 }),
    getLogs: async (f) => { read.push(f.fromBlock); return f.fromBlock === 100 ? [{ ...EVENTS.encodeEventLog('Dispatch', [SYN, 3659, zeroPadValue(VAULT, 32), good]), address: bsc.mailbox, transactionHash: tx1 }] : []; },
    getTransactionReceipt: async () => ({ logs: [{ ...EVENTS.encodeEventLog('Sent', [7n, ALICE, BOB, 10n ** 18n, keccak256(good)]), address: SYN }] }),
  };
  const zp = { call: async ({ data }) => ISM.encodeFunctionResult('approvedBy', [false]) };
  const calls = [];
  const submitter = { callEVM: async (c) => { calls.push(c); return { txHash: '0xfeed' }; }, confirm: async () => ({}) };
  const errs = [];
  const r = await approvePass({ routes: [base, bsc], origin: async (x) => (x.name === 'base' ? limited : free), zp, submitter, me: '0x' + 'cc'.repeat(20), ism: '0x' + 'ab'.repeat(20),
    zetaphy: ZETAPHY, state: {}, onRouteError: (x) => errs.push(x.name) });
  assert.deepEqual(r.failed.map((f) => f.route), ['base']);
  assert.deepEqual(errs, ['base'], 'main is told, so it turns to the next RPC of that chain');
  assert.equal(r.state.routes.base.next, 100, 'base resumes where it stopped');
  assert.deepEqual(read, [100, 1100], 'bsc was still read');
  assert.equal(calls.length, 1, 'and its message approved');
  assert.equal(r.state.routes.bsc.next, 1501);
});

test('pq-inbound-ism proposal: the timelock schedules setInterchainSecurityModule(PQAndIsm) on each vault, 48 h', async () => {
  const { build, vaultsOf, VAULT: VI } = await import('../scripts/pq-inbound-ism.js');
  const { TIMELOCK } = await import('../src/timelock.js');
  const g = vaultsOf();
  assert.equal(g.timelock, '0x9fC29E85005e37b3C2e1CA31B3D89521A5C4f9cA');
  assert.deepEqual(g.vaults.map((v) => v.name).sort(), ['base', 'bsc']);
  const and = { base: '0x' + '0b'.repeat(20), bsc: '0x' + '0c'.repeat(20) };
  const { proposal, ops } = build(g, and);
  assert.equal(proposal.messages.length, 2);
  assert.match(proposal.summary, /BOTH the Hyperlane ECDSA .* AND an approval from a native ML-DSA-44 account/);
  for (const [i, x] of ops.entries()) {
    const m = proposal.messages[i];
    assert.equal(m.To, g.timelock);
    const s = TIMELOCK.decodeFunctionData('schedule', '0x' + Buffer.from(m.Data, 'base64').toString('hex'));
    assert.equal(getAddress(s[0]), getAddress(g.vaults.find((v) => v.name === x.route).vault));
    assert.equal(VI.decodeFunctionData('setInterchainSecurityModule', s[2])[0], getAddress(and[x.route]));
    assert.equal(s[5], 172800n);
  }
  assert.throws(() => build(g, { base: and.base }), /no PQAndIsm for bsc/);
});
