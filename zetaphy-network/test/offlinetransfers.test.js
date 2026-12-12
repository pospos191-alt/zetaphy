// ZetaphyOfflineTransfers: any coin with no internet, fee in ZTPHY, 3 steps (fill, sign offline, send), quantum-safe
// (ML-DSA-44 only; helpers/precompiles.js runs FIPS 204 at 0x…0900 like the chain). The JS side: src/qsafe/offline.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChain, ZETA } from './helpers/evm.js';
import { PRECOMPILES, mldsaKey } from './helpers/precompiles.js';
import { kit } from './helpers/saphankits.js';
import {
  pqKeyHash, pqTransferDigest, signPQTransfer, checkPQTransfer, pqSendArgs, pqSendBatchArgs, pqTransferTuple,
  encodePQTransfer, decodePQTransfer, NATIVE,
} from '../src/qsafe/offline.js';

const CHAIN_ID = 1; // the in-memory EVM's block.chainid
const HOUR = 3600n;
const alice = mldsaKey(), mallory = mldsaKey();
const K = kit('TokenKit.sol');

async function world({ flags = false } = {}) {
  const c = await createChain(['funder', 'shop', 'relayer', 'bob'], {}, { precompiles: PRECOMPILES });
  const a = (n) => c.acct[n].toString();
  const reg = flags ? await c.deployRaw(K.KitFlags, [], 'funder') : null;
  const ot = await c.deploy('ZetaphyOfflineTransfers', [reg ? reg.address : NATIVE], 'funder');
  const usd = await c.deployRaw(K.KitToken, ['Dollar', 'USD', 6], 'funder');
  await usd.send('funder', 'mint', [a('funder'), 1_000_000n]);
  await usd.send('funder', 'approve', [ot.address, 2n ** 256n - 1n]);
  const ctx = { chainId: CHAIN_ID, contract: ot.address };
  const sign = (t, key = alice) => signPQTransfer(key, ctx, { deadline: c.now() + HOUR, ...t });
  return { c, a, ot, usd, reg, ctx, sign, key: pqKeyHash(alice.publicKey) };
}

test('3 steps: fill a token + ZTPHY, sign offline, anyone sends; the receiver gets the token, the sender of the tx the ZTPHY fee', async () => {
  const { c, a, ot, usd, ctx, sign, key } = await world();
  // 1. fill (online, once): 5 ZTPHY for fees and 1000 USD
  const ev = await ot.send('funder', 'fill', [alice.publicKey, usd.address, 1000n], 5n * ZETA);
  assert.equal(ev.find((e) => e?.name === 'VaultKey').args.publicKey, alice.publicKey, 'the key is published once');
  assert.equal(await ot.call('held', [key, NATIVE]), 5n * ZETA);
  assert.equal(await ot.call('held', [key, usd.address]), 1000n);

  // 2. sign (offline): 250 USD to the shop, 0.1 ZTPHY fee; it travels as text
  const s = sign({ token: usd.address, to: a('shop'), amount: 250n, fee: ZETA / 10n, nonce: 7n });
  assert.equal(await ot.call('transferDigest', [pqTransferTuple(s.transfer)]), pqTransferDigest(ctx, s.transfer), 'JS digest = contract digest');
  const text = encodePQTransfer(s);
  assert.ok(text.startsWith('ZOTX1:'));
  const got = decodePQTransfer(text);
  assert.deepEqual(got, s);
  // the shop checks it offline against the vault it last saw
  assert.equal(checkPQTransfer(got, { vault: { ztphy: 5n * ZETA, token: 1000n }, now: c.now(), ...ctx }).ok, true);
  assert.equal(checkPQTransfer(got, { vault: { ztphy: 5n * ZETA, token: 100n }, now: c.now() }).reason, 'not enough of the token in the vault');
  assert.equal(checkPQTransfer({ ...got, transfer: { ...got.transfer, amount: 251n } }, { now: c.now() }).reason, 'bad signature');
  assert.equal(checkPQTransfer(got, { chainId: 77390 }).reason, 'another chain');
  assert.equal(await ot.call('check', pqSendArgs(got)), 0n);

  // 3. send (whoever is online): a relayer earns the fee
  const r0 = await c.balance('relayer');
  const evs = await ot.send('relayer', 'send', pqSendArgs(got));
  const sent = evs.find((e) => e?.name === 'Sent');
  assert.equal(sent.args.amount, 250n);
  assert.equal(await usd.call('balanceOf', [a('shop')]), 250n);
  assert.ok(await c.balance('relayer') > r0, 'fee minus gas: the relayer is paid in ZTPHY');
  assert.equal(await ot.call('held', [key, NATIVE]), 5n * ZETA - ZETA / 10n);
  assert.equal(await ot.call('held', [key, usd.address]), 750n);
  assert.equal(await ot.call('isNonceUsed', [key, 7n]), true);
  await assert.rejects(ot.send('bob', 'send', pqSendArgs(got)), /NonceUsed/, 'replay refused');
  assert.equal(await ot.call('check', pqSendArgs(got)), 2n);
});

test('native ZTPHY: amount + fee come from the vault; sent by someone else it waits for claim(); taking money out is the same step to your own address (paid at once)', async () => {
  const { c, a, ot, sign, key } = await world();
  await ot.send('funder', 'fill', [alice.publicKey, NATIVE, 0n], 3n * ZETA);
  // a relayer sends it: the shop's ZTPHY waits in owed and claim() pays it (ZTPHY only ever goes to the caller)
  await ot.send('relayer', 'send', pqSendArgs(sign({ to: a('shop'), amount: 2n * ZETA, fee: ZETA / 2n, nonce: 1n })));
  assert.equal(await ot.call('owed', [a('shop')]), 2n * ZETA);
  const shop0 = await c.balance('shop');
  await ot.send('shop', 'claim');
  assert.ok(await c.balance('shop') - shop0 > 2n * ZETA - ZETA / 100n, 'claimed (minus gas)');
  assert.equal(await ot.call('owed', [a('shop')]), 0n);
  await assert.rejects(ot.send('shop', 'claim'), /NothingOwed/);
  assert.equal(await ot.call('held', [key, NATIVE]), ZETA / 2n);
  // too much: amount + fee above the vault
  const big = sign({ to: a('bob'), amount: ZETA / 2n, fee: 1n, nonce: 2n });
  assert.equal(await ot.call('check', pqSendArgs(big)), 5n);
  await assert.rejects(ot.send('relayer', 'send', pqSendArgs(big)), /NotEnough/);
  // withdraw = a signed transfer to yourself, sent by yourself, fee 0
  const bob0 = await c.balance('bob');
  await ot.send('bob', 'send', pqSendArgs(sign({ to: a('bob'), amount: ZETA / 2n, fee: 0n, nonce: 2n })));
  assert.ok(await c.balance('bob') - bob0 > ZETA / 2n - ZETA / 100n, 'paid at once when the receiver sends it');
  assert.equal(await ot.call('owed', [a('bob')]), 0n);
  assert.equal(await ot.call('held', [key, NATIVE]), 0n);
});

test('quantum-safe: only the vault\'s ML-DSA key moves it; wrong key, tampering, another contract all refused', async () => {
  const { c, a, ot, usd, ctx, sign, key } = await world();
  await ot.send('funder', 'fill', [alice.publicKey, usd.address, 100n], ZETA);
  const good = sign({ token: usd.address, to: a('shop'), amount: 10n, fee: 0n, nonce: 1n });
  // mallory signs for alice's vault with her own key: key hash mismatch
  const forged = signPQTransfer(mallory, ctx, { ...good.transfer });
  assert.notEqual(forged.transfer.key, key);
  const asAlice = { ...forged, transfer: { ...forged.transfer, key } };
  await assert.rejects(ot.send('relayer', 'send', pqSendArgs(asAlice)), /BadKey/);
  await assert.rejects(ot.send('relayer', 'send', [pqTransferTuple(good.transfer), mallory.publicKey, good.sig]), /BadKey/);
  // alice's public key with mallory's signature
  await assert.rejects(ot.send('relayer', 'send', [pqTransferTuple(good.transfer), alice.publicKey, forged.sig]), /BadSignature/);
  // the relayer changes the receiver or the fee
  for (const change of [{ to: a('relayer') }, { fee: 1n }, { amount: 11n }, { nonce: 2n }]) {
    await assert.rejects(ot.send('relayer', 'send', [pqTransferTuple({ ...good.transfer, ...change }), good.publicKey, good.sig]), /BadSignature/);
  }
  assert.equal(await ot.call('check', [pqTransferTuple({ ...good.transfer, to: a('relayer') }), good.publicKey, good.sig]), 3n);
  // signed for another deployment
  const other = await c.deploy('ZetaphyOfflineTransfers', [NATIVE], 'funder');
  await usd.send('funder', 'approve', [other.address, 100n]);
  await other.send('funder', 'fill', [alice.publicKey, usd.address, 100n], ZETA);
  await assert.rejects(other.send('relayer', 'send', pqSendArgs(good)), /BadSignature/);
  // a truncated public key
  await assert.rejects(ot.send('funder', 'fill', [alice.publicKey.slice(0, 100), NATIVE, 0n], 1n), /BadKey/);
  await ot.send('relayer', 'send', pqSendArgs(good));
  assert.equal(await usd.call('balanceOf', [a('shop')]), 10n);
});

test('cancel: sign another transfer with the same nonce and send it first; expiry; bad shapes', async () => {
  const { c, a, ot, sign } = await world();
  await ot.send('funder', 'fill', [alice.publicKey, NATIVE, 0n], 2n * ZETA);
  const promise = sign({ to: a('shop'), amount: ZETA, fee: 0n, nonce: 9n });
  await ot.send('bob', 'send', pqSendArgs(sign({ to: a('bob'), amount: 1n, fee: 0n, nonce: 9n })));
  await assert.rejects(ot.send('relayer', 'send', pqSendArgs(promise)), /NonceUsed/);
  const late = sign({ to: a('shop'), amount: 1n, fee: 0n, nonce: 10n, deadline: c.now() + 60n });
  c.advance(120);
  await assert.rejects(ot.send('relayer', 'send', pqSendArgs(late)), /Expired/);
  assert.equal(await ot.call('check', pqSendArgs(late)), 1n);
  assert.equal(checkPQTransfer(late, { now: c.now() }).reason, 'expired');
  assert.throws(() => sign({ to: a('shop'), amount: 0n, nonce: 11n }), /amount/);
  assert.throws(() => sign({ to: NATIVE, amount: 1n, nonce: 11n }), /to/);
  await assert.rejects(ot.send('funder', 'fill', [alice.publicKey, NATIVE, 0n], 0n), /BadTransfer/);
});

test('batch: a shop sends everything it collected at once, all or nothing', async () => {
  const { c, a, ot, usd, sign } = await world();
  await ot.send('funder', 'fill', [alice.publicKey, usd.address, 100n], ZETA);
  const list = [1n, 2n, 3n].map((n) => sign({ token: usd.address, to: a('shop'), amount: 10n * n, fee: ZETA / 100n, nonce: n }));
  const bad = sign({ token: usd.address, to: a('shop'), amount: 1000n, fee: 0n, nonce: 4n });
  await assert.rejects(ot.send('shop', 'sendBatch', pqSendBatchArgs([...list, bad])), /NotEnough/);
  assert.equal(await usd.call('balanceOf', [a('shop')]), 0n, 'nothing moved');
  await ot.send('shop', 'sendBatch', pqSendBatchArgs(list));
  assert.equal(await usd.call('balanceOf', [a('shop')]), 60n);
  await assert.rejects(ot.send('shop', 'sendBatch', [[], [], []]), /BadTransfer/);
});

test('any coin: a no-return token (USDT-style) works; a fee-on-transfer token is refused at fill, nothing credited', async () => {
  const { a, ot, sign, key, c } = await world();
  const nrt = await c.deployRaw(K.KitNoReturnToken, [], 'funder');
  await nrt.send('funder', 'mint', [a('funder'), 500n]);
  await nrt.send('funder', 'approve', [ot.address, 500n]);
  await ot.send('funder', 'fill', [alice.publicKey, nrt.address, 500n], ZETA);
  await ot.send('relayer', 'send', pqSendArgs(sign({ token: nrt.address, to: a('shop'), amount: 200n, fee: 0n, nonce: 1n })));
  assert.equal(await nrt.call('balanceOf', [a('shop')]), 200n);

  const fee = await c.deployRaw(K.KitFeeToken, [], 'funder');
  await fee.send('funder', 'mint', [a('funder'), 1000n]);
  await fee.send('funder', 'approve', [ot.address, 1000n]);
  await assert.rejects(ot.send('funder', 'fill', [alice.publicKey, fee.address, 1000n]), /FeeOnTransfer/);
  assert.equal(await ot.call('held', [key, fee.address]), 0n);
  assert.equal(await fee.call('balanceOf', [a('funder')]), 1000n);
});

test('Neuro: a token flagged in the ThreatRegistry is refused at fill and at send', async () => {
  const { a, ot, usd, reg, sign } = await world({ flags: true });
  await ot.send('funder', 'fill', [alice.publicKey, usd.address, 100n], ZETA);
  const s = sign({ token: usd.address, to: a('shop'), amount: 10n, fee: 0n, nonce: 1n });
  await reg.send('funder', 'setFlagged', [usd.address, true]);
  assert.equal(await ot.call('check', pqSendArgs(s)), 7n);
  await assert.rejects(ot.send('relayer', 'send', pqSendArgs(s)), /TokenFlagged/);
  await assert.rejects(ot.send('funder', 'fill', [alice.publicKey, usd.address, 1n]), /TokenFlagged/);
  // native ZTPHY is never checked; clearing the flag lets the same signed transfer through
  await reg.send('funder', 'setFlagged', [usd.address, false]);
  await ot.send('relayer', 'send', pqSendArgs(s));
  assert.equal(await usd.call('balanceOf', [a('shop')]), 10n);
});

test('the CLI\'s step 2 (offline, no provider) signs what the contract sends; decimals are required for a token', async () => {
  const { buildTransfer, THREAT_REGISTRY, MAINNET } = await import('../scripts/offline-transfers.js');
  assert.equal(THREAT_REGISTRY[MAINNET], '0xaACfc7Cf7148b7AE530c2Ab891D4220E648A2139');
  const { c, a, ot, usd, ctx } = await world();
  await ot.send('funder', 'fill', [alice.publicKey, usd.address, 1_000_000n], ZETA);
  const now = Number(c.now());
  assert.throws(() => buildTransfer(alice, ctx, { to: a('shop'), amount: '1', token: usd.address }, { now }), /--decimals/);
  const s = buildTransfer(alice, ctx, { to: a('shop'), amount: '0.75', token: usd.address, decimals: '6', fee: '0.02', hours: '1' }, { now });
  assert.equal(s.transfer.amount, 750_000n);
  assert.equal(s.transfer.fee, ZETA / 50n);
  assert.equal(s.transfer.deadline, BigInt(now + 3600));
  const back = decodePQTransfer(encodePQTransfer(s));
  await ot.send('relayer', 'send', pqSendArgs(back));
  assert.equal(await usd.call('balanceOf', [a('shop')]), 750_000n);
  const z = buildTransfer(alice, ctx, { to: a('bob'), amount: '0.5' }, { now });
  assert.equal(z.transfer.token, NATIVE);
  assert.equal(z.transfer.amount, ZETA / 2n);
});

test('a receiver that refuses ZTPHY (a contract with no receive) blocks nobody: its ZTPHY waits in owed', async () => {
  const { a, ot, usd, sign } = await world();
  await ot.send('funder', 'fill', [alice.publicKey, NATIVE, 0n], 2n * ZETA);
  const refusing = usd.address; // a token contract: no receive(), no claim()
  const list = [sign({ to: refusing, amount: ZETA / 2n, fee: 0n, nonce: 1n }), sign({ to: a('shop'), amount: ZETA / 2n, fee: 0n, nonce: 2n })];
  await ot.send('relayer', 'sendBatch', pqSendBatchArgs(list));
  assert.equal(await ot.call('owed', [refusing]), ZETA / 2n);
  assert.equal(await ot.call('owed', [a('shop')]), ZETA / 2n);
});
