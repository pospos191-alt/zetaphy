// The Offline tab's post-quantum side (offline-pq-core.js) against ethers and the contracts' ABIs: the digests
// ZetaphyPQCheques.chequeDigest and ZetaphyPQOfflineOrders.digest compute, ML-DSA-44 signing and checking, the payloads
// (the CLI's ZPQC1 / ZPQO1 format, zetaphy-network/src/qsafe/offline.js), the offline checks a payee and a relayer run,
// the calldata, channels(id); and the page's store keeps both kinds and drops junk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AbiCoder, Interface, keccak256, id, getAddress, encodeBase64, toUtf8Bytes } from 'ethers';
import * as pq from '../offline-pq-core.js';
import * as core from '../offline-core.js';
import { cleanState, anyCheque, anyOrder, textKind, isPQText } from '../offline.js';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const { keccak_256: keccak, ml_dsa44: ml } = await import('../../zetaphy-wallet/vendor/pqwallet.js');
const art = (n) => new Interface(JSON.parse(readFileSync(join(HERE, '..', 'zetaphy-network', 'artifacts', `${n}.json`), 'utf8')).abi);
const CHQ_I = art('ZetaphyPQCheques'), ORD_I = art('ZetaphyPQOfflineOrders');
const abi = AbiCoder.defaultAbiCoder();
const hex = (b) => `0x${Buffer.from(b).toString('hex')}`;
const CHQ = '0x60cd6e469ee465add58cd4da6b35132b0b0933e3', ORD = '0x92ade9b8a8c4380cc37a92b5fa3b126557ef5788';
const KEY = pq.pqKeyFromSeed(ml, keccak, new Uint8Array(32).fill(7));
const OTHER = pq.pqKeyFromSeed(ml, keccak, new Uint8Array(32).fill(9));
const PK = hex(KEY.publicKey);
const NOW = 1_800_000_000;
const ORDER = { maker: '0x' + '33'.repeat(20), tokenIn: '0x' + '44'.repeat(20), tokenOut: '0x' + '00'.repeat(20), amountIn: '100', minAmountOut: '90', deadline: String(NOW + 3600), nonce: '42', relayerFee: '1' };
const snap = (over = {}) => ({ payer: '0x' + '0a'.repeat(20), payee: '0x' + '0b'.repeat(20), signerKey: KEY.keyHash, deposit: '1000', paid: '0', expiry: NOW + 86400, closeAt: 0, done: false, syncedAt: NOW, ...over });

test('selectors and the ChannelOpened topic match the artifacts', () => {
  for (const f of ['open', 'cash', 'fill', 'setPQKey', 'pqKeyOf', 'startClose', 'withdraw', 'channels', 'cancel', 'isNonceUsed']) {
    const i = [CHQ_I, ORD_I].find((x) => x.getFunction(f));
    assert.equal(pq.PQSEL[f], i.getFunction(f).selector, f);
  }
  assert.equal(pq.PQ_CHANNEL_OPENED_TOPIC, CHQ_I.getEvent('ChannelOpened').topicHash);
  assert.equal(pq.PQSEL.channels, core.SEL.channels, 'channels(id) is the same call on both cheque contracts');
});

test('digests: what the contracts compute (abi.encode of the tag, chain id, contract and the cheque / order hash)', () => {
  const d = pq.pqChequeDigest(keccak, { chainId: 3659, contract: CHQ, channelId: 5, cumulative: 123n });
  assert.equal(hex(d), keccak256(abi.encode(['string', 'uint256', 'address', 'uint256', 'uint256'], [pq.CHEQUE_TAG, 3659, CHQ, 5, 123])));
  const oh = keccak256(abi.encode(['bytes32', 'address', 'address', 'address', 'uint256', 'uint256', 'uint256', 'uint256', 'uint256'],
    [id('Order(address maker,address tokenIn,address tokenOut,uint256 amountIn,uint256 minAmountOut,uint256 deadline,uint256 nonce,uint256 relayerFee)'), ...Object.values(ORDER)]));
  assert.equal(hex(core.orderHash(keccak, ORDER)), oh, 'the same struct hash as the classic contract');
  assert.equal(hex(pq.pqOrderDigest(keccak, { chainId: 3659, contract: ORD, order: ORDER })), keccak256(abi.encode(['string', 'uint256', 'address', 'bytes32'], [pq.ORDER_TAG, 3659, ORD, oh])));
});

test('keys: one seed, one key; the hash is keccak256 of the public key; sign and verify; tampering fails', () => {
  assert.equal(KEY.publicKey.length, pq.PK_BYTES);
  assert.equal(KEY.keyHash, keccak256(PK));
  assert.equal(KEY.keyId, KEY.keyHash.slice(0, 42));
  assert.equal(pq.pqKeyFromSeed(ml, keccak, new Uint8Array(32).fill(7)).keyHash, KEY.keyHash);
  assert.throws(() => pq.pqKeyFromSeed(ml, keccak, new Uint8Array(31)));
  const d = pq.pqChequeDigest(keccak, { chainId: 3659, contract: CHQ, channelId: 1, cumulative: 1n });
  const sig = pq.pqSign(ml, d, KEY.secretKey);
  assert.equal((sig.length - 2) / 2, pq.SIG_BYTES);
  assert.ok(pq.pqVerify(ml, d, PK, sig));
  assert.ok(pq.pqVerify(ml, d, KEY.publicKey, sig), 'bytes or hex');
  assert.ok(!pq.pqVerify(ml, d, hex(OTHER.publicKey), sig), 'another key');
  const d2 = pq.pqChequeDigest(keccak, { chainId: 3659, contract: CHQ, channelId: 1, cumulative: 2n });
  assert.ok(!pq.pqVerify(ml, d2, PK, sig), 'another amount');
  assert.ok(!pq.pqVerify(ml, d, PK, sig.slice(0, -2)), 'short signature');
  assert.ok(!pq.pqVerify(ml, d, PK, 'junk'));
});

/** The CLI's encoder (zetaphy-network/src/qsafe/offline.js): bigints as strings, base64url without padding. */
const cliText = (prefix, j) => prefix + encodeBase64(toUtf8Bytes(JSON.stringify(j))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

test('cheques: the page writes, the payee checks offline; the CLI\'s cheques read the same; every bad case refused', () => {
  const w = { chainId: 3659, contract: CHQ, channelId: '7', cumulative: 300n };
  const sig = pq.pqSign(ml, pq.pqChequeDigest(keccak, w), KEY.secretKey);
  const text = pq.encodePQCheque({ ...w, sig, publicKey: KEY.publicKey });
  assert.ok(text.startsWith('ZPQC1:') && text.length < pq.MAX_PQ_PAYLOAD);
  const c = pq.decodePQCheque(text);
  assert.deepEqual({ ...c, sig: undefined }, { chainId: 3659, contract: CHQ, channelId: '7', cumulative: '300', sig: undefined, publicKey: PK });
  const opts = { snapshot: snap(), keccak, ml, contract: CHQ, chainId: 3659, now: NOW };
  let v = pq.verifyPQCheque(c, opts);
  assert.equal(v.ok, true, JSON.stringify(v.problems));
  assert.equal(v.covered, 300n);
  assert.equal(v.signer, KEY.keyId);
  // the CLI's cheque (no "p"): needs the key from elsewhere
  const cli = cliText('ZPQC1:', { c: '3659', k: getAddress(CHQ), i: '7', a: '300', s: sig });
  const cc = pq.decodePQCheque(cli);
  assert.equal(cc.publicKey, null);
  assert.deepEqual(pq.verifyPQCheque(cc, opts).problems.map((p) => p.code), ['noPublicKey']);
  assert.equal(pq.verifyPQCheque(cc, { ...opts, publicKey: PK }).ok, true);
  const codes = (o) => pq.verifyPQCheque(c, { ...opts, ...o }).problems.map((p) => p.code);
  assert.deepEqual(codes({ chainId: 77390 }), ['wrongChain']);
  assert.deepEqual(codes({ contract: ORD }), ['wrongContract']);
  assert.deepEqual(codes({ snapshot: snap({ signerKey: OTHER.keyHash }) }), ['wrongSigner']);
  assert.deepEqual(codes({ snapshot: null }), ['unknownChannel']);
  assert.deepEqual(codes({ snapshot: snap({ closeAt: NOW + 10 }) }), ['closing']);
  assert.deepEqual(codes({ lastSeen: 300n }), ['notNewer']);
  assert.deepEqual(codes({ snapshot: snap({ deposit: '200' }) }), ['overDeposit']);
  assert.deepEqual(codes({ snapshot: snap({ deposit: '200', paid: '200' }) }), ['nothingCovered']);
  // another key's signature over the same cheque, with that key attached: signed fine, but not the channel's key
  const forged = pq.encodePQCheque({ ...w, sig: pq.pqSign(ml, pq.pqChequeDigest(keccak, w), OTHER.secretKey), publicKey: OTHER.publicKey });
  assert.deepEqual(pq.verifyPQCheque(pq.decodePQCheque(forged), opts).problems.map((p) => p.code), ['wrongSigner']);
  // a changed amount
  const changed = pq.decodePQCheque(pq.encodePQCheque({ ...w, cumulative: 301n, sig, publicKey: KEY.publicKey }));
  assert.ok(pq.verifyPQCheque(changed, opts).problems.some((p) => p.code === 'badSignature'));
  for (const bad of ['', 'ZPQC1:', 'ZPQC1:@@', 'ZCHQ1:abc', text.slice(0, 200), cliText('ZPQC1:', { c: '3659', k: CHQ, i: '-1', a: '1', s: sig }),
    cliText('ZPQC1:', { c: '3659', k: CHQ, i: '1', a: '1', s: '0x12' }), 'ZPQC1:' + 'A'.repeat(pq.MAX_PQ_PAYLOAD)]) assert.throws(() => pq.decodePQCheque(bad), /format/, bad.slice(0, 20));
});

test('orders: signed with the key the maker linked; the relayer\'s checks; the CLI\'s tuple format', () => {
  const where = { chainId: 3659, contract: ORD, order: ORDER };
  const sig = pq.pqSign(ml, pq.pqOrderDigest(keccak, where), KEY.secretKey);
  const text = pq.encodePQOrder({ ...where, publicKey: KEY.publicKey, sig });
  const p = pq.decodePQOrder(text);
  assert.deepEqual(p.order, ORDER);
  const cli = cliText('ZPQO1:', { c: '3659', k: getAddress(ORD), o: Object.values(ORDER).map((x) => (/^0x/.test(x) ? getAddress(x) : x)), p: PK, s: sig });
  assert.deepEqual(pq.decodePQOrder(cli), p, 'the CLI\'s order reads the same');
  const opts = { keccak, ml, contract: ORD, chainId: 3659, now: NOW };
  assert.equal(pq.verifyPQOrder(p, opts).ok, true);
  assert.equal(pq.verifyPQOrder(p, { ...opts, makerKeyHash: KEY.keyHash }).ok, true);
  const codes = (o, q = p) => pq.verifyPQOrder(q, { ...opts, ...o }).problems.map((x) => x.code);
  assert.deepEqual(codes({ makerKeyHash: '0x' + '0'.repeat(64) }), ['makerNoKey']);
  assert.deepEqual(codes({ makerKeyHash: OTHER.keyHash }), ['notMakerKey']);
  assert.deepEqual(codes({ now: NOW + 7200 }), ['expired']);
  assert.deepEqual(codes({ chainId: 1 }), ['wrongChain']);
  assert.deepEqual(codes({}, { ...p, order: { ...ORDER, minAmountOut: '1' } }), ['badSignature']);
  assert.deepEqual(codes({}, { ...p, publicKey: hex(OTHER.publicKey) }), ['badSignature']);
  assert.throws(() => pq.decodePQOrder(cliText('ZPQO1:', { c: '3659', k: ORD, o: [1, 2], p: PK, s: sig })), /format/);
});

test('calldata equals the ABI encoding; channels(id) decodes', () => {
  const payee = '0x' + '22'.repeat(20), path = ['0x' + '44'.repeat(20), '0x' + '55'.repeat(20)];
  const sig = pq.pqSign(ml, pq.pqOrderDigest(keccak, { chainId: 3659, contract: ORD, order: ORDER }), KEY.secretKey);
  assert.equal(pq.encodePQOpen(payee, core.NATIVE, 10n, 99999, KEY.publicKey), CHQ_I.encodeFunctionData('open', [payee, core.NATIVE, 10n, 99999, PK]));
  assert.equal(pq.encodePQOpen(payee, core.NATIVE, 10n, 99999, PK), CHQ_I.encodeFunctionData('open', [payee, core.NATIVE, 10n, 99999, PK]));
  assert.equal(pq.encodePQCash(5, 123n, PK, sig), CHQ_I.encodeFunctionData('cash', [5, 123n, PK, sig]));
  assert.equal(pq.encodePQFill(ORDER, PK, sig, path), ORD_I.encodeFunctionData('fill', [Object.values(ORDER), PK, sig, path]));
  assert.equal(pq.encodePQFill(ORDER, PK, sig), ORD_I.encodeFunctionData('fill', [Object.values(ORDER), PK, sig, []]));
  assert.equal(pq.encodeSetPQKey(KEY.keyHash), ORD_I.encodeFunctionData('setPQKey', [KEY.keyHash]));
  assert.throws(() => pq.encodeSetPQKey('0x12'));
  assert.equal(pq.encodePQKeyOf(ORDER.maker), ORD_I.encodeFunctionData('pqKeyOf', [ORDER.maker]));
  const ch = [snap().payer, NOW, 0, snap().payee, core.NATIVE, KEY.keyHash, 1000n, 5n, false];
  assert.deepEqual(pq.decodePQChannel(CHQ_I.encodeFunctionResult('channels', ch)),
    { payer: snap().payer, expiry: NOW, closeAt: 0, payee: snap().payee, token: core.NATIVE, signerKey: KEY.keyHash, deposit: '1000', paid: '5', done: false });
  assert.equal(pq.decodePQChannel('0x' + '0'.repeat(64 * 9)), null);
  assert.throws(() => pq.decodePQChannel('0x12'));
});

test('the page\'s store: both kinds of key, channel, cheque and order kept; junk dropped', () => {
  const w = { chainId: 3659, contract: CHQ, channelId: '1', cumulative: 5n };
  const text = pq.encodePQCheque({ ...w, sig: pq.pqSign(ml, pq.pqChequeDigest(keccak, w), KEY.secretKey), publicKey: PK });
  const blob = { v: 1, kdf: 'PBKDF2-SHA256', iter: 600000, salt: 'x', iv: 'y', ct: 'z', address: KEY.keyId, pk: PK, kh: KEY.keyHash };
  const s = cleanState({
    pqKey: blob, pqMaker: ORDER.maker.toUpperCase().replace('0X', '0x'),
    channels: { [`${CHQ}:1`]: { ...snap(), signerKey: KEY.keyHash }, [`${CHQ}:2`]: { ...snap(), signerKey: '0x12' }, [`${CHQ}:3`]: { ...snap(), signerKey: undefined, signer: '0x' + '0c'.repeat(20) } },
    cheques: { [`${CHQ}:1`]: { text, at: 1 }, [`${CHQ}:2`]: { text: 'ZPQC1:junk' } },
    orders: [{ text: pq.encodePQOrder({ chainId: 3659, contract: ORD, order: ORDER, publicKey: PK, sig: '0x' + '11'.repeat(pq.SIG_BYTES) }), at: 1 }, { text: 'ZPQO1:x' }],
  });
  assert.deepEqual(s.pqKey, blob);
  assert.equal(s.pqMaker, ORDER.maker);
  assert.deepEqual(Object.keys(s.channels), [`${CHQ}:1`, `${CHQ}:3`]);
  assert.equal(s.channels[`${CHQ}:1`].signerKey, KEY.keyHash);
  assert.equal(s.channels[`${CHQ}:3`].signerKey, undefined);
  assert.deepEqual(Object.keys(s.cheques), [`${CHQ}:1`]);
  assert.equal(s.cheques[`${CHQ}:1`].cumulative, '5');
  assert.equal(s.orders.length, 1);
  for (const bad of [{ ...blob, kh: OTHER.keyHash }, { ...blob, pk: '0x12' }, { ...blob, address: '0x' + '00'.repeat(20) }, { ...blob, v: 2 }]) assert.equal(cleanState({ pqKey: bad }).pqKey, null);
  assert.equal(textKind(text), 'cheque');
  assert.equal(textKind(s.orders[0].text), 'order');
  assert.equal(textKind('ZCHQ1:x'), 'cheque');
  assert.equal(textKind('hello'), null);
  assert.ok(isPQText(text) && !isPQText('ZCHQ1:x'));
  assert.equal(anyCheque(text).publicKey, PK);
  assert.equal(anyOrder(s.orders[0].text).order.nonce, '42');
});
