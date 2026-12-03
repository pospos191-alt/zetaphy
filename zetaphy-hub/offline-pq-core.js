// The Offline tab's post-quantum side, no page and no network (offline.js draws it; test/offline-pq.test.mjs checks it
// against ethers and zetaphy-network/src/qsafe/offline.js, the CLI's twin):
//   1. cheques on ZetaphyPQCheques: the channel's offline key is an ML-DSA-44 key (FIPS 204), not secp256k1;
//   2. swap orders on ZetaphyPQOfflineOrders: the maker's wallet registers keccak256(ML-DSA public key) once
//      (setPQKey, online), then this device signs orders offline with that key.
// Both contracts check the signature with the ML-DSA precompile (0x…0900), never ecrecover, so a quantum computer
// that breaks secp256k1 cannot forge a cheque or an order.
// Payloads are the CLI's (ZPQC1: / ZPQO1:, base64url JSON); a cheque from this page also carries the signer's public
// key ("p") so the payee can check it offline and cash it. An ML-DSA signature is 2420 bytes: too big for one QR code,
// so these travel as text or a file. keccak-256 and ml_dsa44 are passed in (the wallet's vendor/pqwallet.js).
import { isAddr, lc, hexToBytes, bytesToHex, orderHash, ORDER_FIELDS, NATIVE, CHALLENGE_SECONDS } from './offline-core.js';

export const PQ_CHEQUE_PREFIX = 'ZPQC1:';
export const PQ_ORDER_PREFIX = 'ZPQO1:';
export const PK_BYTES = 1312;
export const SIG_BYTES = 2420;
export const MAX_PQ_PAYLOAD = 16000;
export const CHEQUE_TAG = 'ZETAPHY PQCheques cheque v1';
export const ORDER_TAG = 'ZETAPHY PQOfflineOrders order v1';
const U256 = 2n ** 256n;

/** keccak256 of each signature, first 4 bytes (checked against ethers in test/offline-pq.test.mjs). */
export const PQSEL = {
  open: '0xe2e9c14e', cash: '0x1bbc89e1', fill: '0x62dffcd0', setPQKey: '0xcb3a03ee', pqKeyOf: '0xd5f2cc95',
  // the same signatures as the classic contracts
  startClose: '0xd7937fce', withdraw: '0x2e1a7d4d', channels: '0xe5949b5d', cancel: '0x40e58ee5', isNonceUsed: '0xcab7e8eb',
};
/** topic0 of ZetaphyPQCheques.ChannelOpened(uint256 indexed, address indexed, address indexed, address, uint256, uint64, bytes32). */
export const PQ_CHANNEL_OPENED_TOPIC = '0x573113dd544c6384cbbc923a1b7aa02e516338ae7b4918c81303a65d043ec698';

const H32 = /^0x[0-9a-f]{64}$/;
const word = (n) => { const v = BigInt(n); if (v < 0n || v >= U256) throw new Error('uint'); return v.toString(16).padStart(64, '0'); };
const aw = (a) => { if (!isAddr(a)) throw new Error('address'); return a.slice(2).toLowerCase().padStart(64, '0'); };
const utf8 = (s) => new TextEncoder().encode(s);
/** ABI tail of a `bytes`/`string`: length word, then the data right-padded to 32 bytes. */
const tail = (hex) => { const h = String(hex).replace(/^0x/, '').toLowerCase(); return word(h.length / 2) + h.padEnd(Math.ceil(h.length / 64) * 64, '0'); };
const hexOf = (b) => bytesToHex(b).slice(2);
/** Bytes or 0x-hex in, bytes out. */
const bytesOf = (v) => (v instanceof Uint8Array ? v : hexToBytes(v));
const pkHex = (pk) => (typeof pk === 'string' ? lc(pk) : bytesToHex(pk));

/** keccak256 of an ML-DSA public key: the channel's signerKey, the maker's pqKeyOf. */
export const pqKeyHash = (keccak, publicKey) => bytesToHex(keccak(bytesOf(publicKey)));
/** A short id for a key (shown on the page, and the AAD of its encrypted backup): the hash's first 20 bytes. */
export const keyIdOf = (keyHash) => lc(keyHash).slice(0, 42);

/** ZetaphyPQCheques.chequeDigest: keccak256(abi.encode("ZETAPHY PQCheques cheque v1", chainid, this, id, cumulative)). */
export function pqChequeDigest(keccak, { chainId, contract, channelId, cumulative }) {
  return keccak(hexToBytes(word(5 * 32) + word(chainId) + aw(contract) + word(channelId) + word(cumulative) + tail(hexOf(utf8(CHEQUE_TAG)))));
}
/** ZetaphyPQOfflineOrders.digest: keccak256(abi.encode("ZETAPHY PQOfflineOrders order v1", chainid, this, orderHash)). */
export function pqOrderDigest(keccak, { chainId, contract, order }) {
  return keccak(hexToBytes(word(4 * 32) + word(chainId) + aw(contract) + hexOf(orderHash(keccak, order)) + tail(hexOf(utf8(ORDER_TAG)))));
}

// ---------------------------------------------------------------- keys (ml: the ml_dsa44 object of @noble/post-quantum 0.6)

/** An ML-DSA-44 key from a 32-byte seed: { seed, publicKey, secretKey, keyHash, keyId }. */
export function pqKeyFromSeed(ml, keccak, seed) {
  if (!(seed instanceof Uint8Array) || seed.length !== 32) throw new Error('seed');
  const { publicKey, secretKey } = ml.keygen(seed);
  const keyHash = pqKeyHash(keccak, publicKey);
  return { seed, publicKey, secretKey, keyHash, keyId: keyIdOf(keyHash) };
}
export const newPQKey = (ml, keccak, random = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))) => pqKeyFromSeed(ml, keccak, random(32));
export const pqSign = (ml, digest, secretKey) => bytesToHex(ml.sign(digest, secretKey));
/** ML-DSA-44 verify of a 32-byte digest; false on any malformed input (as the precompile answers). */
export function pqVerify(ml, digest, publicKey, sig) {
  try {
    const pk = bytesOf(publicKey), s = bytesOf(sig);
    if (pk.length !== PK_BYTES || s.length !== SIG_BYTES) return false;
    return ml.verify(s, digest, pk) === true;
  } catch { return false; }
}

// ---------------------------------------------------------------- payloads (text or a file)

const b64u = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const UINT = /^\d{1,78}$/;
const fmt = () => new Error('format');
const hexLen = (v, n) => { if (typeof v !== 'string' || !new RegExp(`^0x[0-9a-fA-F]{${n * 2}}$`).test(v)) throw fmt(); return lc(v); };
const uintOf = (v) => { const s = typeof v === 'number' && Number.isSafeInteger(v) ? String(v) : v; if (typeof s !== 'string' || !UINT.test(s) || BigInt(s) >= U256) throw fmt(); return s; };
const addrOf = (v) => { if (!isAddr(v)) throw fmt(); return lc(v); };
function body(text, prefix) {
  const t = String(text ?? '').trim();
  if (t.length > MAX_PQ_PAYLOAD || !t.startsWith(prefix)) throw fmt();
  const raw = t.slice(prefix.length);
  if (!/^[A-Za-z0-9_-]+$/.test(raw)) throw fmt();
  try { const j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(unb64u(raw))); if (!j || typeof j !== 'object') throw fmt(); return j; } catch { throw fmt(); }
}
const chainOf = (v) => { const c = Number(uintOf(v)); if (!Number.isSafeInteger(c) || c <= 0) throw fmt(); return c; };

/** { chainId, contract, channelId, cumulative, sig, publicKey? } -> 'ZPQC1:…' (the CLI's format, plus "p"). */
export function encodePQCheque({ chainId, contract, channelId, cumulative, sig, publicKey }) {
  const j = { c: String(chainId), k: lc(contract), i: String(channelId), a: String(cumulative), s: lc(sig) };
  if (publicKey) j.p = pkHex(publicKey);
  return PQ_CHEQUE_PREFIX + b64u(utf8(JSON.stringify(j)));
}
/** Text -> { chainId, contract, channelId, cumulative, sig, publicKey|null }; throws Error('format'). */
export function decodePQCheque(text) {
  const j = body(text, PQ_CHEQUE_PREFIX);
  return { chainId: chainOf(j.c), contract: addrOf(j.k), channelId: uintOf(j.i), cumulative: uintOf(j.a), sig: hexLen(j.s, SIG_BYTES),
    publicKey: j.p == null ? null : hexLen(j.p, PK_BYTES) };
}
/** { chainId, contract, order, publicKey, sig } -> 'ZPQO1:…' (the CLI's format: the order as a tuple). */
export function encodePQOrder({ chainId, contract, order, publicKey, sig }) {
  const o = ORDER_FIELDS.map(({ name, type }) => (type === 'address' ? lc(order[name]) : String(order[name])));
  return PQ_ORDER_PREFIX + b64u(utf8(JSON.stringify({ c: String(chainId), k: lc(contract), o, p: pkHex(publicKey), s: lc(sig) })));
}
export function decodePQOrder(text) {
  const j = body(text, PQ_ORDER_PREFIX);
  if (!Array.isArray(j.o) || j.o.length !== ORDER_FIELDS.length) throw fmt();
  const order = Object.fromEntries(ORDER_FIELDS.map(({ name, type }, i) => [name, type === 'address' ? addrOf(j.o[i]) : uintOf(j.o[i])]));
  return { chainId: chainOf(j.c), contract: addrOf(j.k), order, publicKey: hexLen(j.p, PK_BYTES), sig: hexLen(j.s, SIG_BYTES) };
}

// ---------------------------------------------------------------- checks with no network (the same answers as offline-core's)

/**
 * The payee's offline check of an ML-DSA cheque. snapshot: the channel as last synced ({ payee, signerKey, deposit, paid,
 * expiry, closeAt, done, syncedAt }); the public key comes with the cheque (or from `publicKey`). Returns
 * { ok, problems, newAmount, covered, expiresIn, asOf, signer } like offline-core.verifyCheque (signer: the key's id).
 */
export function verifyPQCheque(ch, { snapshot, lastSeen = 0n, me = null, now = Math.floor(Date.now() / 1000), keccak, ml, contract, chainId, publicKey = null }) {
  const problems = [];
  const bad = (code) => problems.push({ code, level: 'bad' });
  const warn = (code) => problems.push({ code, level: 'warn' });
  if (Number(ch.chainId) !== Number(chainId)) bad('wrongChain');
  if (contract && lc(ch.contract) !== lc(contract)) bad('wrongContract');
  const pk = ch.publicKey ?? publicKey;
  const cum = BigInt(ch.cumulative);
  const kh = pk ? pqKeyHash(keccak, pk) : null;
  const out = { ok: false, problems, newAmount: 0n, covered: 0n, expiresIn: null, asOf: snapshot?.syncedAt ?? null, signer: kh ? keyIdOf(kh) : null };
  if (!pk) bad('noPublicKey');
  else if (!pqVerify(ml, pqChequeDigest(keccak, { chainId: ch.chainId, contract: ch.contract, channelId: ch.channelId, cumulative: cum }), pk, ch.sig)) bad('badSignature');
  if (!snapshot) { bad('unknownChannel'); return out; }
  if (kh && lc(kh) !== lc(snapshot.signerKey)) bad('wrongSigner');
  if (snapshot.done || Number(snapshot.closeAt) !== 0) bad('closing');
  if (me && lc(me) !== lc(snapshot.payee)) warn('notYourChannel');
  const deposit = BigInt(snapshot.deposit), paid = BigInt(snapshot.paid ?? 0), seen = BigInt(lastSeen ?? 0);
  const floor = seen > paid ? seen : paid;
  if (cum <= seen) bad('notNewer');
  out.newAmount = cum > floor ? cum - floor : 0n;
  const top = cum < deposit ? cum : deposit;
  out.covered = top > floor ? top - floor : 0n;
  if (cum > deposit) { if (out.covered === 0n) bad('nothingCovered'); else warn('overDeposit'); }
  out.expiresIn = Number(snapshot.expiry) - now;
  if (out.expiresIn <= 0) warn('expired'); else if (out.expiresIn < 3600) warn('expiresSoon');
  if (snapshot.syncedAt && now - Number(snapshot.syncedAt) > 24 * 3600) warn('staleSync');
  out.ok = !problems.some((p) => p.level === 'bad') && out.covered > 0n;
  return out;
}
export const cashBy = (snapshot) => Number(snapshot.expiry) + CHALLENGE_SECONDS;

/**
 * The relayer's offline check of an ML-DSA order: chain, contract, the signature over the order with the key it carries,
 * the deadline, the shape. Whether that key is the maker's (pqKeyOf) is read online (makerKeyHash, when known).
 */
export function verifyPQOrder(p, { keccak, ml, now = Math.floor(Date.now() / 1000), contract, chainId, makerKeyHash = null }) {
  const problems = [];
  const bad = (code) => problems.push({ code, level: 'bad' });
  const o = p.order;
  if (Number(p.chainId) !== Number(chainId)) bad('wrongChain');
  if (contract && lc(p.contract) !== lc(contract)) bad('wrongContract');
  if (!pqVerify(ml, pqOrderDigest(keccak, { chainId: p.chainId, contract: p.contract, order: o }), p.publicKey, p.sig)) bad('badSignature');
  const kh = pqKeyHash(keccak, p.publicKey);
  if (makerKeyHash != null) {
    if (/^0x0{64}$/i.test(String(makerKeyHash))) bad('makerNoKey');
    else if (lc(makerKeyHash) !== lc(kh)) bad('notMakerKey');
  }
  if (Number(o.deadline) < now) bad('expired');
  if (BigInt(o.amountIn) === 0n || lc(o.tokenIn) === NATIVE || lc(o.tokenIn) === lc(o.tokenOut)) bad('badOrder');
  return { ok: !problems.length, problems, signer: keyIdOf(kh), keyHash: kh, expiresIn: Number(o.deadline) - now };
}

// ---------------------------------------------------------------- calldata and answers

/** open(payee, token, amount, expiry, signerKey): signerKey is the 1312-byte public key. */
export const encodePQOpen = (payee, token, amount, expiry, publicKey) =>
  `${PQSEL.open}${aw(payee)}${aw(token)}${word(amount)}${word(expiry)}${word(5 * 32)}${tail(pkHex(publicKey))}`;
/** cash(id, cumulative, pk, sig). */
export function encodePQCash(id, cumulative, publicKey, sig) {
  const pk = tail(pkHex(publicKey));
  return `${PQSEL.cash}${word(id)}${word(cumulative)}${word(4 * 32)}${word(4 * 32 + pk.length / 2)}${pk}${tail(sig)}`;
}
/** fill(order, pk, sig, path): the order tuple is static (8 words), then the offsets of pk, sig and path. */
export function encodePQFill(order, publicKey, sig, path = []) {
  const head = ORDER_FIELDS.map(({ name, type }) => (type === 'address' ? aw(order[name]) : word(order[name]))).join('');
  const pk = tail(pkHex(publicKey)), sg = tail(sig);
  const pathPart = word(path.length) + path.map(aw).join('');
  const off = 32 * 11;
  return `${PQSEL.fill}${head}${word(off)}${word(off + pk.length / 2)}${word(off + (pk.length + sg.length) / 2)}${pk}${sg}${pathPart}`;
}
export const encodeSetPQKey = (keyHash) => { if (!H32.test(lc(keyHash))) throw new Error('keyHash'); return `${PQSEL.setPQKey}${lc(keyHash).slice(2)}`; };
export const encodePQKeyOf = (who) => `${PQSEL.pqKeyOf}${aw(who)}`;

/** channels(id)'s answer on ZetaphyPQCheques -> the channel (null if there is none); signerKey is a bytes32. */
export function decodePQChannel(hex) {
  const h = String(hex).replace(/^0x/, '');
  if (h.length < 64 * 9) throw new Error('short answer');
  const w = (i) => h.slice(i * 64, (i + 1) * 64);
  const u = (i) => BigInt(`0x${w(i)}`);
  const ad = (i) => `0x${w(i).slice(24)}`;
  const c = { payer: ad(0), expiry: Number(u(1)), closeAt: Number(u(2)), payee: ad(3), token: ad(4), signerKey: `0x${w(5)}`, deposit: u(6).toString(), paid: u(7).toString(), done: u(8) !== 0n };
  return /^0x0{40}$/.test(c.payer) ? null : c;
}
