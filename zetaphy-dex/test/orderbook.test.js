// ZetaphyOrderBook on the in-memory EVM: person-to-person swaps of any two ERC-20s, no pool. Escrow in, full and partial
// fills at the maker's fixed price (rounded for the maker), taker-only orders, expiry, cancel (the rest back, never
// blocked by the registry), refusals (same token, zero, not a contract, too much, minOut, inexact tokens), Neuro's
// enforced flags (refused to offer or fill; cancel still works), and re-entry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupDex, art, ONE } from './helpers/dex.js';

const ZERO = '0x' + '00'.repeat(20);
const MAX = 2n ** 256n - 1n;
const UNLIMITED_MINT = 2;
const EVIDENCE = ['0x' + 'e7'.repeat(32), 'neuro:report'];
const HOUR = 3600;

async function setup({ registry = false } = {}) {
  const d = await setupDex();
  const { c, addr } = d;
  let reg = null; let flag = null;
  if (registry) {
    const runners = await c.deployRaw(art('MockRunners'), [], 'gov');
    for (const w of ['w1', 'w2', 'w3']) await runners.send('gov', 'set', [addr(w), true]);
    reg = await c.deployRaw(art('ThreatRegistry'), [runners.address, 2, 1, addr('gov'), HOUR], 'gov');
    flag = async (token) => { const key = await reg.call('addressKey', [1n, token]); for (const w of ['w1', 'w2']) await reg.send(w, 'vote', [key, true, UNLIMITED_MINT, ...EVIDENCE]); c.advance(HOUR); };
  }
  const book = await c.deployRaw(art('ZetaphyOrderBook'), [reg ? reg.address : ZERO], 'gov');
  for (const t of [d.A, d.B, d.C]) for (const who of ['alice', 'bob']) await t.send(who, 'approve', [book.address, MAX]);
  return { ...d, book, reg, flag };
}
const bal = (t, who) => t.call('balanceOf', [who]);

test('create, partial fill at the fixed price, fill the rest; no owner, no fee', async () => {
  const { book, A, B, addr } = await setup();
  const a0 = await bal(A, addr('alice')); const b0 = await bal(B, addr('alice'));
  // alice sells 1000 A for 250 B (4 A per B)
  await book.send('alice', 'createOrder', [A.address, 1000n * ONE, B.address, 250n * ONE, ZERO, 0]);
  assert.equal(await book.call('orderCount'), 1n);
  assert.equal(await bal(A, book.address), 1000n * ONE, 'escrowed');
  assert.equal(await book.call('quoteFill', [1n, 50n * ONE]), 200n * ONE);
  await book.send('bob', 'fill', [1n, 50n * ONE, 200n * ONE]);
  const o = await book.call('orders', [1n]);
  assert.equal(o.sellRemaining ?? o[4], 800n * ONE);
  assert.equal(o.buyRemaining ?? o[5], 200n * ONE);
  await book.send('bob', 'fill', [1n, 200n * ONE, 800n * ONE]);
  assert.equal((await book.call('orders', [1n]))[0], ZERO, 'gone when filled');
  assert.equal(await bal(A, book.address), 0n, 'the book keeps nothing');
  assert.equal(a0 - (await bal(A, addr('alice'))), 1000n * ONE);
  assert.equal((await bal(B, addr('alice'))) - b0, 250n * ONE, 'the maker got exactly the asked price, no fee');
});

test('rounding favours the maker; a fill that would give 0 or less than minOut is refused', async () => {
  const { book, A, B } = await setup();
  await book.send('alice', 'createOrder', [A.address, 3n, B.address, 2n, ZERO, 0]); // 1.5 A per B in wei
  assert.equal(await book.call('quoteFill', [1n, 1n]), 1n, 'floor(3*1/2): the maker keeps the remainder');
  await assert.rejects(book.send('bob', 'fill', [1n, 1n, 2n]), /ZeroOut/, 'minOut');
  await book.send('bob', 'fill', [1n, 1n, 1n]);
  await assert.rejects(book.send('bob', 'fill', [1n, 2n, 0n]), /BadOrder/, 'more than is left');
  await book.send('bob', 'fill', [1n, 1n, 2n]); // the last unit takes the rest
  assert.equal((await book.call('orders', [1n]))[0], ZERO);
});

test('taker-only orders, expiry, cancel by the maker only', async () => {
  const { book, A, B, c, addr } = await setup();
  await book.send('alice', 'createOrder', [A.address, 10n * ONE, B.address, 10n * ONE, addr('carol'), 0]);
  await assert.rejects(book.send('bob', 'fill', [1n, ONE, 0n]), /NotTheTaker/);
  const exp = c.now() + 100n;
  await book.send('alice', 'createOrder', [A.address, 10n * ONE, B.address, 10n * ONE, ZERO, exp]);
  c.advance(200);
  await assert.rejects(book.send('bob', 'fill', [2n, ONE, 0n]), /Expired/);
  await assert.rejects(book.send('bob', 'cancel', [2n]), /NotYours/);
  const a0 = await bal(A, addr('alice'));
  await book.send('alice', 'cancel', [2n]);
  assert.equal((await bal(A, addr('alice'))) - a0, 10n * ONE, 'the rest back, even after expiry');
  await assert.rejects(book.send('alice', 'cancel', [2n]), /NotFound/);
  await assert.rejects(book.send('alice', 'createOrder', [A.address, ONE, B.address, ONE, ZERO, c.now() - 1n]), /Expired/);
});

test('refused orders: same token, zero amounts, an address without code, fee-on-transfer tokens', async () => {
  const { book, A, B, token, addr } = await setup();
  await assert.rejects(book.send('alice', 'createOrder', [A.address, ONE, A.address, ONE, ZERO, 0]), /BadOrder/);
  await assert.rejects(book.send('alice', 'createOrder', [A.address, 0n, B.address, ONE, ZERO, 0]), /BadOrder/);
  await assert.rejects(book.send('alice', 'createOrder', [A.address, ONE, addr('carol'), ONE, ZERO, 0]), /BadOrder/);
  await assert.rejects(book.send('alice', 'createOrder', [addr('carol'), ONE, B.address, ONE, ZERO, 0]), /BadOrder/, 'an address without code to sell');
  const fot = await token('Taxed', 'TAX', 100); // 1% fee on transfer
  await fot.send('alice', 'approve', [book.address, MAX]);
  await assert.rejects(book.send('alice', 'createOrder', [fot.address, 100n * ONE, B.address, ONE, ZERO, 0]), /InexactTransfer/, 'the book only holds what it can give back');
  await book.send('alice', 'createOrder', [A.address, ONE, fot.address, ONE, ZERO, 0]);
  await fot.send('alice', 'transfer', [addr('bob'), 10n * ONE]);
  await fot.send('bob', 'approve', [book.address, MAX]);
  await assert.rejects(book.send('bob', 'fill', [1n, ONE, 0n]), /InexactTransfer/, 'the maker must get the full price');
});

test('Neuro: an enforced flag stops offering and filling the token; cancel still returns the escrow', async () => {
  const { book, A, B, C, flag, addr } = await setup({ registry: true });
  await book.send('alice', 'createOrder', [A.address, 10n * ONE, B.address, 10n * ONE, ZERO, 0]);
  await flag(B.address);
  await assert.rejects(book.send('bob', 'fill', [1n, ONE, 0n]), /Flagged/);
  await assert.rejects(book.send('alice', 'createOrder', [B.address, ONE, C.address, ONE, ZERO, 0]), /Flagged/);
  const a0 = await bal(A, addr('alice'));
  await book.send('alice', 'cancel', [1n]);
  assert.equal((await bal(A, addr('alice'))) - a0, 10n * ONE, 'never stuck');
  await book.send('alice', 'createOrder', [A.address, ONE, C.address, ONE, ZERO, 0]); // unflagged tokens still trade
});

test('re-entry through a token callback is refused', async () => {
  const { book, B, c } = await setup();
  const evil = await c.deployRaw(art('BookReentrantToken'), [], 'alice');
  await evil.send('alice', 'approve', [book.address, MAX]);
  await evil.send('alice', 'arm', [book.address]);
  // the book refuses the inner call (Reentered), so the token's transferFrom fails and so does the order
  await assert.rejects(book.send('alice', 'createOrder', [evil.address, ONE, B.address, ONE, ZERO, 0]), /TransferFailed/);
  assert.equal(await book.call('orderCount'), 0n);
  await evil.send('alice', 'arm', [ZERO]); // the same order without the callback goes through: the refusal was the re-entry
  await book.send('alice', 'createOrder', [evil.address, ONE, B.address, ONE, ZERO, 0]);
  assert.equal(await book.call('orderCount'), 1n);
});
