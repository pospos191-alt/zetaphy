// Saphan guard (docs/SAPHAN-GUARD.md), items 8-11: SaphanPanic, SaphanPreflight, SaphanImmune, SaphanPassportToken.
// TESTNET ONLY, not audited. ML-DSA-44 runs at 0x…0900 in the test EVM (helpers/precompiles.js), like the chain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Interface, Wallet, keccak256 } from 'ethers';
import { Address } from '@ethereumjs/util';
import { createChain } from './helpers/evm.js';
import { PRECOMPILES, mldsaKey } from './helpers/precompiles.js';
import { saphanWorld, pr5Kit, withAbi, artifact, SEPOLIA, ZETAPHY, DELAY, E, ZERO, CHAIN, Q, TOKEN } from './helpers/saphanroute.js';
import * as A from '../src/saphanaccounts.js';
import * as G from '../src/saphanguard.js';

const NAMES = ['gov', 'guardian', 'alice', 'bob', 'carol', 'attacker', 'relayer', 'lane2', 'odeploy', 'gdeploy', 'executor', 'fdeploy', 'gw', 'bridge'];
const ZGW = new Interface(withAbi('ZetaphyGateway', 'BridgeAirlock', 'BridgeGuard').abi);
const PANIC = new Interface(artifact('SaphanPanic').abi);
const ACCOUNT = new Interface(artifact('SaphanAccount').abi);
const wallets = (n) => Array.from({ length: n }, () => Wallet.createRandom());

// ------------------------------------------------------------------ 8 panic
test('8 panic: one pre-signed ML-DSA message cuts the operator off every chain; rescue, recover and re-arm', async () => {
  const c = await createChain(NAMES, {}, { precompiles: PRECOMPILES });
  const a = (n) => c.acct[n].toString();
  const w = await saphanWorld(c);
  const r = await w.route(SEPOLIA, { zetaphyChainId: BigInt(ZETAPHY) });
  const factory = await c.deploy('SaphanAccountFactory', [ZETAPHY, r.sgw.address], 'fdeploy');
  const key = mldsaKey();
  const panic = await c.deploy('SaphanPanic', [key.keyHash, a('alice'), a('carol')], 'alice');
  const ctx = { chainId: CHAIN, contract: panic.address };
  const account = A.accountAddress(factory.address, panic.address, artifact('SaphanAccount').bytecode);
  await factory.send('bob', 'deploy', [panic.address]);
  const k = pr5Kit();
  const t = await c.deployRaw(k.KitAccountTarget, [], 'carol');
  const T = new Interface(k.KitAccountTarget.abi);
  await w.bridgeIn(r, 'alice', 4n * E);
  assert.ok((await r.tok('alice', 'transfer', [panic.address, 4n * E])).ok);

  /** The calls (from the SaphanPanic) that send `amount` to the account on Sepolia with `calls` for it to run. */
  const quote = (amount) => r.zgw.call('quoteWithdraw', [amount]);
  const viaGateway = async (calls, amount) => [
    { target: r.token, data: TOKEN.encodeFunctionData('approve', [r.zgw.address, amount]) },
    { target: r.zgw.address, value: await quote(amount), data: ZGW.encodeFunctionData('withdrawAndCall', A.controlArgs({ account, calls, amount })) },
  ];
  /** Delivers ZETAPHY's last out-call on Sepolia (relay, delay, claim, execute). */
  async function deliver(logs) {
    const log = logs.find((l) => l.address.toLowerCase() === r.zgw.address.toLowerCase() && ZGW.parseLog(l)?.name === 'OutCallSent');
    const oc = ZGW.parseLog(log).args.call.toArray(true);
    await w.relayOut(r);
    const id = await w.lastRelease();
    c.advance(DELAY);
    await r.lockbox.send('relayer', 'claim', [id]);
    return r.sgw.send('executor', 'execute', [oc]);
  }
  const run = async (from, fn, args, value = 0n) => {
    const res = await c.rawTx(from, panic.address, PANIC.encodeFunctionData(fn, args), value);
    assert.ok(res.ok, `${fn} reverted`);
    return res.logs;
  };

  // everyday: the operator (alice, an ECDSA wallet) runs calls on the account on Sepolia through the Gateway
  const calls1 = await viaGateway([{ target: t.address, data: T.encodeFunctionData('poke', [11n]) }], 2n * E);
  const fee1 = calls1[1].value;
  await assert.rejects(panic.send('bob', 'execute', [G.panicCalls(calls1)], fee1), /NotOperator/);
  const ev1 = await deliver(await run('alice', 'execute', [G.panicCalls(calls1)], fee1));
  assert.ok(ev1.find((e) => e?.name === 'Executed'));
  assert.equal(await t.call('x'), 11n);
  assert.equal(await c.balance(Address.fromString(account)), 2n * E, 'the account on Sepolia holds 2 ETH');

  // the panic message, signed once offline and kept as text (paper / QR)
  const text = G.encodePanic(G.signPanic(key, ctx));
  assert.ok(text.startsWith('ZPANIC1:'));
  const p = G.decodePanic(text);
  assert.equal(await panic.call('panicDigest'), G.panicDigest(ctx));
  const other = G.signPanic(mldsaKey(), ctx);
  await assert.rejects(panic.send('bob', 'panic', [other.publicKey, other.sig]), /BadSignature/, 'another key');
  await assert.rejects(panic.send('bob', 'rescue', [[ZERO]]), /NotPanicked/);

  // the operator key is stolen: ANYONE submits the panic message; the operator is gone on every chain at once
  const ev = await panic.send('bob', 'panic', [p.publicKey, p.sig]);
  assert.equal(ev.find((e) => e?.name === 'Panicked').args.oldOperator.toLowerCase(), a('alice').toLowerCase());
  assert.equal(await panic.call('operator'), ZERO);
  const stolen = await viaGateway([{ target: a('attacker'), value: 2n * E }], E);
  await assert.rejects(panic.send('alice', 'execute', [G.panicCalls(stolen)], stolen[1].value), /NotOperator/, 'the thief has nothing to sign with');
  await assert.rejects(panic.send('bob', 'panic', [p.publicKey, p.sig]), /AlreadyPanicked/);
  // the account on Sepolia only obeys this contract from ZETAPHY: the thief's own key does nothing there either
  await assert.rejects(c.sendTo('attacker', account, ACCOUNT, 'execute', [[]]), /NotOwner/);

  // recover: the ML-DSA key's own calls (anyone submits them): sweep the Sepolia account to the safe address
  const sweep = await viaGateway([{ target: a('carol'), value: 2n * E }], E);
  const n0 = await panic.call('pqNonce');
  const rsig = key.sign(G.recoverDigest(ctx, sweep, n0));
  assert.equal(await panic.call('recoverDigest', [G.panicCalls(sweep), n0]), G.recoverDigest(ctx, sweep, n0));
  const carol0 = await c.balance('carol');
  await deliver(await run('bob', 'recover', [G.panicCalls(sweep), key.publicKey, rsig], sweep[1].value));
  assert.equal((await c.balance('carol')) - carol0, 2n * E, 'the Sepolia account was swept to the safe');
  await assert.rejects(panic.send('bob', 'recover', [G.panicCalls(sweep), key.publicKey, rsig], sweep[1].value), /BadSignature/, 'no replay');

  // rescue: anyone sends what the contract itself holds to the safe address (native and tokens)
  await c.transfer('bob', panic.address, E);
  const carolTok = await r.bal('carol');
  const carol1 = await c.balance('carol');
  await panic.send('bob', 'rescue', [[ZERO, r.token]]);
  assert.equal((await r.bal('carol')) - carolTok, E, 'the last bridged ETH');
  assert.equal((await c.balance('carol')) - carol1, E);

  // re-arm: the ML-DSA key hands control to a new wallet (bob) and ends the panic
  const n1 = await panic.call('pqNonce');
  await assert.rejects(panic.send('bob', 'rearm', [a('bob'), key.publicKey, key.sign(G.rearmDigest(ctx, a('attacker'), n1))]), /BadSignature/);
  await panic.send('carol', 'rearm', [a('bob'), key.publicKey, key.sign(G.rearmDigest(ctx, a('bob'), n1))]);
  assert.equal((await panic.call('operator')).toLowerCase(), a('bob').toLowerCase());
  assert.equal(await panic.call('panicked'), false);
  await panic.send('bob', 'execute', [G.panicCalls([{ target: t.address, data: T.encodeFunctionData('poke', [12n]) }])]);
  assert.equal(await t.call('x'), 12n);
  // and the safe address moves only with the ML-DSA key
  const n2 = await panic.call('pqNonce');
  await panic.send('bob', 'setSafe', [a('guardian'), key.publicKey, key.sign(G.safeDigest(ctx, a('guardian'), n2))]);
  assert.equal((await panic.call('safe')).toLowerCase(), a('guardian').toLowerCase());
});

// ------------------------------------------------------------------ 9 pre-flight
test('9 pre-flight: a delivered call waits for k-of-n simulators; safe runs under the cap, unsafe and late are refunded', async () => {
  const c = await createChain(NAMES);
  const a = (n) => c.acct[n].toString();
  const pf = await c.deploy('SaphanPreflight', [a('gw'), ZETAPHY, a('gov'), 2, 3600], 'gov');
  const ctx = { chainId: CHAIN, contract: pf.address };
  const sims = wallets(3);
  for (const s of sims) await pf.send('gov', 'setSimulator', [s.address, true]);
  const k = pr5Kit();
  const t = await c.deployRaw(k.KitAccountTarget, [], 'carol');
  const T = new Interface(k.KitAccountTarget.abi);
  const sim = (data) => (call) => c.staticCall(a('relayer'), pf.address, call);
  const deliver = async (data, value) => {
    const ev = await pf.send('gw', 'onSaphanCall', [ZETAPHY, a('alice'), data], value);
    return ev.find((e) => e?.name === 'Queued').args.id;
  };

  const good = G.preflightData({ refundTo: a('alice'), calls: [{ target: t.address, value: E / 2n, data: T.encodeFunctionData('poke', [5n]) }, { target: a('bob'), value: E / 2n }] });
  await assert.rejects(pf.send('attacker', 'onSaphanCall', [ZETAPHY, a('alice'), good], E), /NotGateway/);
  await assert.rejects(pf.send('gw', 'onSaphanCall', [SEPOLIA, a('alice'), good], E), /NotGateway/, 'only from ZETAPHY');
  const id = await deliver(good, 2n * E);

  // each simulator dry-runs it (eth_call): the outcome, and nothing changed
  const s1 = await G.simulateItem(sim(good), id, good);
  assert.deepEqual([s1.ok, s1.ethOut], [true, E]);
  assert.equal(await t.call('x'), 0n, 'the dry run changed nothing');
  const j = G.judge(s1, { data: good, value: 2n * E, allowTargets: [t.address, a('bob')] });
  assert.deepEqual([j.verdict, j.cap, j.reasons], [G.SAFE, E, []]);
  const d = G.verdictDigest(ctx, id, good, G.SAFE, j.cap);
  assert.equal(await pf.call('verdictDigest', [id, good, G.SAFE, j.cap]), d);

  await assert.rejects(pf.send('relayer', 'execute', [id, good, j.cap, G.signQuorum([sims[0].privateKey], d)]), /BadVerdict/, 'one is not a quorum');
  await assert.rejects(pf.send('relayer', 'execute', [id, good, j.cap, G.signQuorum([sims[0].privateKey, sims[0].privateKey], d)]), /BadVerdict/, 'the same one twice');
  await assert.rejects(pf.send('relayer', 'execute', [id, good, j.cap, G.signQuorum([sims[0].privateKey, Wallet.createRandom().privateKey], d)]), /BadVerdict/, 'not a simulator');
  const bob0 = await c.balance('bob');
  const alice0 = await c.balance('alice');
  await pf.send('relayer', 'execute', [id, good, j.cap, G.signQuorum([sims[0].privateKey, sims[2].privateKey], d)]);
  assert.equal(await pf.call('owed', [a('alice')]), E, 'the unspent ETH is owed back');
  await pf.send('alice', 'withdraw', []);
  await assert.rejects(pf.send('alice', 'withdraw', []), /NotPending/, 'nothing left');
  assert.equal(await t.call('x'), 5n);
  assert.equal((await c.balance('bob')) - bob0, E / 2n);
  assert.equal((await c.balance('alice')) - alice0, E, 'the unspent ETH went back');
  await assert.rejects(pf.send('relayer', 'execute', [id, good, j.cap, G.signQuorum([sims[0].privateKey, sims[2].privateKey], d)]), /NotPending/);

  // a drain: simulators see ETH going to a target the policy does not allow -> UNSAFE -> nothing runs, refunded
  const drain = G.preflightData({ refundTo: a('alice'), calls: [{ target: a('attacker'), value: 2n * E }] });
  const id2 = await deliver(drain, 2n * E);
  const s2 = await G.simulateItem(sim(drain), id2, drain);
  const j2 = G.judge(s2, { data: drain, value: 2n * E, allowTargets: [t.address, a('bob')] });
  assert.equal(j2.verdict, G.UNSAFE);
  assert.match(j2.reasons.join(), /not allowed/);
  const att0 = await c.balance('attacker');
  const alice1 = await c.balance('alice');
  await pf.send('relayer', 'reject', [id2, drain, G.signQuorum([sims[1].privateKey, sims[2].privateKey], G.verdictDigest(ctx, id2, drain, G.UNSAFE))]);
  await pf.send('alice', 'withdraw', []);
  assert.equal(await c.balance('attacker'), att0);
  assert.equal((await c.balance('alice')) - alice1, 2n * E);

  // the cap is enforced on chain: a SAFE verdict for less ETH than the calls spend does not run
  const id3 = await deliver(good, 2n * E);
  const low = G.verdictDigest(ctx, id3, good, G.SAFE, E / 2n);
  await assert.rejects(pf.send('relayer', 'execute', [id3, good, E / 2n, G.signQuorum([sims[0].privateKey, sims[1].privateKey], low)]), /OverCap/);
  // a call that fails: the dry run says so; with no quorum it is refunded after the timeout (anyone)
  const failing = G.preflightData({ refundTo: a('alice'), calls: [{ target: t.address, data: T.encodeFunctionData('nope') }] });
  const id4 = await deliver(failing, E);
  const s4 = await G.simulateItem(sim(failing), id4, failing);
  assert.deepEqual([s4.ok, s4.failedIndex], [false, 0n]);
  assert.equal(G.judge(s4, { data: failing, value: E }).verdict, G.UNSAFE);
  await assert.rejects(pf.send('bob', 'refund', [id4, failing]), /TooEarly/);
  c.advance(3600);
  const alice2 = await c.balance('alice');
  await pf.send('bob', 'refund', [id4, failing]);
  await pf.send('alice', 'withdraw', []);
  assert.equal((await c.balance('alice')) - alice2, E);
  await assert.rejects(pf.send('bob', 'refund', [id3, drain]), /NotPending/, 'the data must be the delivered data');
});

// ------------------------------------------------------------------ 10 immune
test('10 immune: a fingerprint of a hack on another bridge holds a copycat transfer in quarantine; honest ones pass', async () => {
  const c = await createChain(NAMES);
  const a = (n) => c.acct[n].toString();
  const w = await saphanWorld(c);
  const r = await w.route(SEPOLIA);
  const im = await c.deploy('SaphanImmune', [r.airlock.address, a('gov'), 2], 'gov');
  const ctx = { chainId: CHAIN, contract: im.address };
  await r.airlock.send('gov', 'setChallenger', [im.address]);
  const reporters = wallets(3);
  for (const x of reporters) await im.send('gov', 'setReporter', [x.address, true]);
  const k = pr5Kit();

  // the exploit elsewhere: a drainer contract took 100 ETH from another bridge
  const drainerElsewhere = await c.deployRaw(k.KitAccountTarget, [], 'attacker');
  const code = keccak256(await c.getCode(drainerElsewhere.address));
  const fp = G.fingerprintFromExploit({ receiver: drainerElsewhere.address, receiverCodeHash: code, amount: 100n * E }, { keep: ['code'], floorShare: 0.01 });
  assert.equal(fp.minAmount, E);
  const rid = G.ruleId(fp);
  assert.equal(await im.call('ruleId', [G.fingerprintTuple(fp)]), rid);
  const until = BigInt(c.now()) + 86400n;
  const dg = G.reportDigest(ctx, rid, until);
  assert.equal(await im.call('reportDigest', [rid, until]), dg);
  await assert.rejects(im.send('bob', 'activate', [G.fingerprintTuple(fp), until, G.signQuorum([reporters[0].privateKey], dg)]), /BadReport/);
  await assert.rejects(im.send('bob', 'activate', [G.fingerprintTuple(fp), BigInt(c.now()) + 4n * 86400n, G.signQuorum([reporters[0].privateKey, reporters[1].privateKey], G.reportDigest(ctx, rid, BigInt(c.now()) + 4n * 86400n))]), /TooLong/);
  const onlyFloor = G.fingerprintTuple({ minAmount: E });
  await assert.rejects(im.send('bob', 'activate', [onlyFloor, until, []]), /EmptyFingerprint/);
  await im.send('bob', 'activate', [G.fingerprintTuple(fp), until, G.signQuorum([reporters[0].privateKey, reporters[2].privateKey], dg)]);
  assert.equal(await im.call('activeCount'), 1n);

  // the copycat: the same drainer code redeployed here, bridging 2 ETH in to it
  const copycat = await c.deployRaw(k.KitAccountTarget, [], 'attacker');
  const lockTo = async (who, to, amount) => {
    const fee = await r.lockbox.call('quoteLock', [to, amount]);
    await r.lockbox.send(who, 'lock', [to, amount], amount + fee);
    const n = (await r.lockbox.call('nonce')) - 1n;
    await w.relayIn(r.mailbox);
    const tr = [CHAIN, r.lockbox.address, n, a(who), to, amount];
    await r.airlock.send('lane2', 'attest', tr);
    return tr;
  };
  const bad = await lockTo('attacker', copycat.address, 2n * E);
  const honest = await lockTo('alice', a('alice'), 2n * E);
  const small = await lockTo('attacker', copycat.address, E / 2n);
  await assert.rejects(im.send('bob', 'screen', honest), /NoMatch/);
  await assert.rejects(im.send('bob', 'screen', small), /NoMatch/, 'under the amount floor');
  const ev = await im.send('bob', 'screen', bad);
  const scr = ev.find((e) => e?.name === 'Screened').args;
  assert.equal(scr.ruleId, rid);
  assert.equal(scr.transferId, await r.airlock.call('transferId', bad), 'the same id as the airlock');
  c.advance(Q);
  await assert.rejects(r.airlock.send('relayer', 'release', bad), /Blocked/, 'held in quarantine');
  await r.airlock.send('relayer', 'release', honest);
  await r.airlock.send('relayer', 'release', small);
  // while the fingerprint is active nobody can lift the hold; once governance revokes it (or it expires) anyone can
  await assert.rejects(im.send('bob', 'clear', bad), /StillMatches/);
  await assert.rejects(im.send('bob', 'clear', honest), /NotHeld/);
  await assert.rejects(im.send('bob', 'revoke', [rid]), /NotGovernance/);
  await im.send('gov', 'revoke', [rid]);
  await assert.rejects(im.send('bob', 'activate', [G.fingerprintTuple(fp), until, G.signQuorum([reporters[0].privateKey, reporters[2].privateKey], dg)]), /BadReport/, 'revoked stays revoked');
  await im.send('bob', 'clear', bad);
  await r.airlock.send('relayer', 'release', bad);
  assert.equal(await r.bal(copycat.address), 2n * E + E / 2n, 'a false alarm only cost time (plus the small one under the floor)');

  // expiry: an address fingerprint (the attacker's key) ends by itself
  const fp2 = G.fingerprintFromExploit({ sender: a('attacker'), amount: 0n }, { keep: ['sender'] });
  const until2 = BigInt(c.now()) + 3600n;
  await im.send('bob', 'activate', [G.fingerprintTuple(fp2), until2, G.signQuorum([reporters[1].privateKey, reporters[2].privateKey], G.reportDigest(ctx, G.ruleId(fp2), until2))]);
  const bad2 = await lockTo('attacker', a('attacker'), E);
  await im.send('bob', 'screen', bad2);
  await assert.rejects(im.send('bob', 'clear', bad2), /StillMatches/);
  c.advance(3600);
  await im.send('bob', 'clear', bad2);
  await r.airlock.send('relayer', 'release', bad2);
  assert.equal(await im.call('activeCount'), 0n);
});

// ------------------------------------------------------------------ 11 passport
test('11 passport: daily limit, delay and recall, loosening waits; the policy travels with the token to another chain', async () => {
  const c = await createChain(NAMES);
  const a = (n) => c.acct[n].toString();
  const P = await c.deploy('SaphanPassportToken', ['Saphan ETH (testnet)', 'sETH', 18, a('gov')], 'gov'); // on chain X
  const Q2 = await c.deploy('SaphanPassportToken', ['Saphan ETH (testnet)', 'sETH', 18, a('gov')], 'gov'); // on chain Y
  for (const t of [P, Q2]) await t.send('gov', 'setBridge', [a('bridge')]);
  const none = G.policyTuple({});
  await assert.rejects(P.send('alice', 'bridgeMint', [a('alice'), 1000n, none]), /NotBridge/);
  await P.send('bridge', 'bridgeMint', [a('alice'), 1000n, none]);

  const pol = { dailyLimit: 100n, delay: 3600, recaller: a('guardian') };
  await assert.rejects(P.send('alice', 'setPolicy', [G.policyTuple({ dailyLimit: 100n, delay: 0, recaller: a('guardian') })]), /BadPolicy/);
  await P.send('alice', 'setPolicy', [G.policyTuple(pol)]); // tighter than none: now
  assert.equal((await P.call('policyOf', [a('alice')])).dailyLimit, 100n);

  await P.send('alice', 'transfer', [a('bob'), 60n]);
  assert.equal(await P.call('balanceOf', [a('bob')]), 60n, 'within the limit: at once');
  const q = (await P.send('alice', 'transfer', [a('bob'), 60n])).find((e) => e?.name === 'Queued').args;
  assert.equal(await P.call('balanceOf', [a('bob')]), 60n, 'over the limit: waits');
  await assert.rejects(P.send('bob', 'recall', [q.id]), /NotRecaller/);
  await P.send('guardian', 'recall', [q.id]);
  assert.equal(await P.call('balanceOf', [a('alice')]), 940n, 'pulled back');
  const q2 = (await P.send('alice', 'transfer', [a('carol'), 50n])).find((e) => e?.name === 'Queued').args;
  await assert.rejects(P.send('carol', 'complete', [q2.id]), /TooEarly/);
  c.advance(3600);
  await assert.rejects(P.send('guardian', 'recall', [q2.id]), /TooEarly/);
  await P.send('carol', 'complete', [q2.id]);
  assert.equal(await P.call('balanceOf', [a('carol')]), 50n);

  // a thief with alice's key cannot switch the policy off: loosening waits, the recaller cancels it
  await P.send('alice', 'setPolicy', [none]);
  assert.equal((await P.call('policyOf', [a('alice')])).dailyLimit, 100n);
  await assert.rejects(P.send('alice', 'applyPolicy', [a('alice')]), /TooEarly/);
  await P.send('guardian', 'cancelPolicy', [a('alice')]);
  await assert.rejects(P.send('alice', 'applyPolicy', [a('alice')]), /NoSchedule/);

  // bridging out counts against the day's limit, and carries the policy when alice bridges to herself
  c.advance(86400);
  await P.send('alice', 'approve', [a('bridge'), 2n ** 256n - 1n]);
  await assert.rejects(P.send('bridge', 'bridgeBurn', [a('alice'), a('alice'), 101n]), /OverLimit/);
  const out = (await P.send('bridge', 'bridgeBurn', [a('alice'), a('alice'), 80n])).find((e) => e?.name === 'BridgedOut').args;
  const carried = { dailyLimit: out.policy.dailyLimit, delay: Number(out.policy.delay), recaller: out.policy.recaller };
  assert.deepEqual({ ...carried, recaller: carried.recaller.toLowerCase() }, { dailyLimit: 100n, delay: 3600, recaller: a('guardian').toLowerCase() });
  assert.deepEqual(G.decodePolicy(G.encodePolicy(carried)), carried, 'as it goes in the message');
  const toBob = (await P.send('bridge', 'bridgeBurn', [a('alice'), a('bob'), 10n])).find((e) => e?.name === 'BridgedOut').args;
  assert.equal(toBob.policy.dailyLimit, 0n, 'another receiver gets no policy');

  // on chain Y: minted with the policy; the same recaller (e.g. her SaphanAccount, one address on every chain)
  await Q2.send('bridge', 'bridgeMint', [a('alice'), 80n, G.policyTuple(carried)]);
  await Q2.send('bridge', 'bridgeMint', [a('alice'), 70n, none]); // another deposit, no policy in it: hers still holds
  assert.equal((await Q2.call('policyOf', [a('alice')])).recaller.toLowerCase(), a('guardian').toLowerCase());
  await Q2.send('alice', 'transfer', [a('attacker'), 150n]).then(async (ev) => {
    const id = ev.find((e) => e?.name === 'Queued').args.id;
    await Q2.send('guardian', 'recall', [id]);
  });
  assert.equal(await Q2.call('balanceOf', [a('attacker')]), 0n, 'the thief got nothing on the other chain either');
  // a carried policy only tightens one already set there
  await Q2.send('bob', 'setPolicy', [G.policyTuple({ dailyLimit: 50n, delay: 7200, recaller: a('carol') })]);
  await Q2.send('bridge', 'bridgeMint', [a('bob'), 10n, G.policyTuple(carried)]);
  const pb = await Q2.call('policyOf', [a('bob')]);
  assert.deepEqual([pb.dailyLimit, Number(pb.delay), pb.recaller.toLowerCase()], [50n, 7200, a('carol').toLowerCase()]);
});
