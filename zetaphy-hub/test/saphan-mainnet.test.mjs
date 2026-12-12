// ZETAPHY Saphan on mainnet, the pure part (saphan-mainnet-core.js): calldata and message ids against ethers'
// ABI coder and keccak, the Sent event, the payout states and the send checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AbiCoder, Interface, keccak256 as ethKeccak, id as ethId, getBytes } from 'ethers';
import { keccak256 } from '../../zetaphy-neuro/src/keccak.js';
import { NATIVE_TOKEN, SIG, mainnetRoutes, callData, messageBody, messageId, ends, sentFrom, sentTopic, transferId, decodePending,
  payoutState, sendProblem, cleanSaved } from '../saphan-mainnet-core.js';

const k = keccak256;
const ROUTE = { key: 'bsc', displayName: 'BNB Smart Chain', chainId: 56, rpc: ['https://bsc.drpc.org'], explorer: 'https://bscscan.com/',
  vault: '0xFA8F7a89A1f870bDFC03740FbF687e931B0b384A', synthetic: '0x68aa0f0144605024eCe1aDccFCC1626352779569', gasSymbol: 'BNB' };
const ME = '0xf9526e78a1b2c3d4e5f60718293a4b5c6d7e8b32';
const coder = AbiCoder.defaultAbiCoder();

test('calldata: the same bytes as ethers for every call the page sends or reads', () => {
  const i = new Interface(Object.values(SIG).map((s) => `function ${s}`));
  const id = `0x${'ab'.repeat(32)}`;
  const cases = [['lock', [ME, 5n * 10n ** 18n]], ['sendBack', [ME, 1n]], ['claim', [id]], ['quote', [ME, 7n]], ['approve', [ROUTE.vault, 2n ** 256n - 1n]],
    ['allowance', [ME, ROUTE.vault]], ['balanceOf', [ME]], ['pending', [id]], ['paused', []], ['remainingToday', []], ['lockCap', []]];
  for (const [name, args] of cases) assert.equal(callData(k, name, args), i.encodeFunctionData(SIG[name].split('(')[0], args), name);
});

test('the message id is keccak256 of the body the contract encodes (abi.encode of the nine fields)', () => {
  const f = { ...ends(ROUTE, 'out'), nonce: 12n, sender: ME, to: ME, amount: 1000n * 10n ** 18n };
  const body = messageBody(f);
  const want = coder.encode(['uint256', 'address', 'uint256', 'address', 'address', 'uint256', 'uint256', 'address', 'address'],
    [3659, ROUTE.vault, 12, ME, ME, 1000n * 10n ** 18n, 56, ROUTE.synthetic, NATIVE_TOKEN]);
  assert.equal(body, want);
  assert.equal(getBytes(body).length, 288, 'BODY_LENGTH');
  assert.equal(messageId(k, body), ethKeccak(want));
  const back = ends(ROUTE, 'back');
  assert.deepEqual([back.srcChainId, back.srcContract, back.dstChainId, back.dstContract], [56, ROUTE.synthetic, 3659, ROUTE.vault]);
  assert.throws(() => ends(ROUTE, 'sideways'));
});

test('Sent: read from the receipt of the source contract only, and turned into the id on the other end', () => {
  assert.equal(sentTopic(k), ethId('Sent(uint256,address,address,uint256,bytes32)'));
  const mid = `0x${'cd'.repeat(32)}`;
  const log = { address: ROUTE.vault.toLowerCase(), topics: [sentTopic(k), coder.encode(['uint256'], [41]), coder.encode(['address'], [ME]), coder.encode(['address'], [ME])],
    data: coder.encode(['uint256', 'bytes32'], [3n * 10n ** 18n, mid]) };
  const other = { ...log, address: ROUTE.synthetic };
  const s = sentFrom(k, { logs: [other, log] }, ROUTE.vault);
  assert.deepEqual(s, { nonce: 41n, sender: ME, to: ME, amount: 3n * 10n ** 18n, messageId: mid });
  assert.equal(sentFrom(k, { logs: [other] }, ROUTE.vault), null, 'another contract\'s Sent is not ours');
  assert.equal(sentFrom(k, { logs: [] }, ROUTE.vault), null);
  assert.equal(transferId(k, ROUTE, 'out', s), ethKeccak(coder.encode(['uint256', 'address', 'uint256', 'address', 'address', 'uint256', 'uint256', 'address', 'address'],
    [3659, ROUTE.vault, 41, ME, ME, 3n * 10n ** 18n, 56, ROUTE.synthetic, NATIVE_TOKEN])));
});

test('pending(id) and what each state means', () => {
  const hex = coder.encode(['address', 'uint64', 'bool', 'bool', 'uint256'], [ME, 1000, false, false, 5n]);
  const p = decodePending(hex);
  assert.deepEqual(p, { to: ME, readyAt: 1000, done: false, vetoed: false, amount: 5n });
  assert.equal(payoutState(null), 'unknown');
  assert.equal(payoutState({ ...p, readyAt: 0 }), 'notArrived');
  assert.equal(payoutState(p, { now: 999 }), 'waiting');
  assert.equal(payoutState(p, { now: 1000 }), 'ready');
  assert.equal(payoutState(p, { now: 1000, paused: true }), 'paused');
  assert.equal(payoutState({ ...p, vetoed: true }, { now: 5000 }), 'vetoed');
  assert.equal(payoutState({ ...p, done: true, vetoed: true }, { now: 5000 }), 'done');
});

test('send checks: amount, pauses, balance, the lock cap going out, one day\'s limit on the paying end', () => {
  const base = { dir: 'out', amount: 10n, balance: 100n, srcPaused: false, dstPaused: false, locked: 0n, lockCap: 1000n, dailyLimit: 50n };
  assert.equal(sendProblem(base), null);
  assert.equal(sendProblem({ ...base, amount: 0n }), 'amount');
  assert.equal(sendProblem({ ...base, amount: null }), 'amount');
  assert.equal(sendProblem({ ...base, srcPaused: true }), 'srcPaused');
  assert.equal(sendProblem({ ...base, dstPaused: true }), 'dstPaused');
  assert.equal(sendProblem({ ...base, amount: 101n }), 'balance');
  assert.equal(sendProblem({ ...base, locked: 995n }), 'lockCap');
  assert.equal(sendProblem({ ...base, dir: 'back', locked: 995n }), null, 'the lock cap is for going out');
  assert.equal(sendProblem({ ...base, amount: 60n }), 'dailyLimit');
  assert.equal(sendProblem({ ...base, balance: null, dailyLimit: null }), null, 'unread values do not block');
});

test('routes from the build are checked; saved transfers are checked', () => {
  const r = mainnetRoutes({ routes: [ROUTE, { ...ROUTE, key: 'x', chainId: 3659 }, { ...ROUTE, key: 'y', rpc: ['http://plain'] }, { ...ROUTE, key: 'z', vault: '0x1' }, null] });
  assert.deepEqual(r.map((x) => x.key), ['bsc']);
  assert.equal(r[0].explorer, 'https://bscscan.com', 'trailing slash dropped');
  assert.deepEqual(mainnetRoutes(null), []);
  const good = { dir: 'out', route: 'bsc', id: `0x${'1'.repeat(64)}`, hash: `0x${'2'.repeat(64)}`, to: ME, amount: '5' };
  assert.deepEqual(cleanSaved([good, { ...good, dir: 'up' }, { ...good, id: '0x1' }, { ...good, amount: '-1' }, 'x']), [good]);
  assert.deepEqual(cleanSaved('nope'), []);
});
