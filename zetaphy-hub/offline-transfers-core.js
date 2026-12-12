// Offline transfers (zetaphy-network/contracts/ZetaphyOfflineTransfers.sol, docs/OFFLINE-TRANSFERS.md), the pure part
// of the hub's page (offline-transfers.js): the digest the vault's ML-DSA-44 key signs, the ZOTX1: text (the CLI's
// format: zetaphy-network/src/qsafe/offline.js, so a transfer signed here sends from the CLI and the other way round),
// the offline check a receiver runs, and calldata. No network, no DOM; keccak and ml_dsa44 are passed in.
// test/offline-transfers.test.mjs checks it against ethers and the CLI's module.
//   1 fill(publicKey, token, amount) + ZTPHY as value   online, from any wallet
//   2 sign                                             offline: this file + the key, nothing else
//   3 send(transfer, publicKey, sig)                   by whoever is online first; the fee goes to them
import { encodeArgs, decodeArgs, calldata, keccakHex, fromHex, toHex } from './work-core.js';

export const PREFIX = 'ZOTX1:';
export const TAG = 'ZETAPHY OfflineTransfers v1';
export const NATIVE = `0x${'0'.repeat(40)}`;
export const PK_BYTES = 1312;
export const SIG_BYTES = 2420;
export const MAX_TEXT = 16000;
export const TRANSFER_KEYS = ['key', 'token', 'to', 'amount', 'fee', 'nonce', 'deadline'];
const TUPLE = '(bytes32,address,address,uint256,uint256,uint256,uint256)';
export const SIG = Object.freeze({
  fill: 'fill(bytes,address,uint256)',
  send: `send(${TUPLE},bytes,bytes)`,
  check: `check(${TUPLE},bytes,bytes)`,
  claim: 'claim()',
  held: 'held(bytes32,address)',
  owed: 'owed(address)',
  isNonceUsed: 'isNonceUsed(bytes32,uint256)',
  approve: 'approve(address,uint256)',
  allowance: 'allowance(address,address)',
  decimals: 'decimals()',
  symbol: 'symbol()',
});
/** check()'s codes, as keys of the page's words. */
export const REASONS = ['ok', 'expired', 'used', 'badSig', 'bad', 'noZtphy', 'noToken', 'flagged'];

const ADDR = /^0x[0-9a-fA-F]{40}$/;
const H32 = /^0x[0-9a-fA-F]{64}$/;
const U256 = 2n ** 256n;
export const isAddr = (a) => ADDR.test(String(a ?? ''));
const lc = (s) => String(s).toLowerCase();
const u256 = (v, what) => { const n = BigInt(v); if (n < 0n || n >= U256) throw new Error(what); return n; };
const bytesOf = (x) => (x instanceof Uint8Array ? x : fromHex(String(x)));

/** A transfer, checked and normalised (lower-case hex, BigInt numbers); throws Error(field) on anything wrong. */
export function normTransfer(t) {
  if (!H32.test(String(t?.key))) throw new Error('key');
  const token = t.token == null ? NATIVE : String(t.token);
  if (!isAddr(token)) throw new Error('token');
  if (!isAddr(t.to) || lc(t.to) === NATIVE) throw new Error('to');
  const n = { key: lc(t.key), token: lc(token), to: lc(t.to), amount: u256(t.amount, 'amount'), fee: u256(t.fee ?? 0n, 'fee'),
    nonce: u256(t.nonce, 'nonce'), deadline: u256(t.deadline, 'deadline') };
  if (n.amount === 0n) throw new Error('amount');
  return n;
}
export const tuple = (t) => { const n = normTransfer(t); return TRANSFER_KEYS.map((k) => n[k]); };

/** keccak256 of an ML-DSA-44 public key: the vault's key. */
export const keyHash = (k, publicKey) => keccakHex(k, bytesOf(publicKey));

/** ZetaphyOfflineTransfers.transferDigest(t) on `chainId` at `contract`. */
export function transferDigest(k, { chainId, contract }, t) {
  return keccakHex(k, encodeArgs(['string', 'uint256', 'address', 'bytes32', 'address', 'address', 'uint256', 'uint256', 'uint256', 'uint256'],
    [TAG, BigInt(chainId), contract, ...tuple(t)]));
}

/** Step 2: signs `t` (key taken from the vault key) with `vault` = { publicKey, secretKey } (ml: @noble ml_dsa44). */
export function signTransfer(k, ml, vault, { chainId, contract }, t) {
  const transfer = normTransfer({ ...t, key: keyHash(k, vault.publicKey) });
  const sig = toHex(ml.sign(fromHex(transferDigest(k, { chainId, contract }, transfer)), vault.secretKey));
  return { chainId: BigInt(chainId), contract: lc(contract), transfer, publicKey: toHex(bytesOf(vault.publicKey)), sig };
}

// ZOTX1: + base64url(JSON { c, k, t, p, s }), numbers as decimal strings (the CLI's encodePQTransfer)
const b64url = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64url = (s) => {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('format');
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};
const str = (x) => (typeof x === 'bigint' ? x.toString() : x);

export function encodeTransfer(s) {
  return PREFIX + b64url(JSON.stringify({ c: String(s.chainId), k: s.contract, t: tuple(s.transfer).map(str), p: s.publicKey, s: s.sig }));
}
/** The text back ({ chainId, contract, transfer, publicKey, sig }); throws Error('format') on anything malformed. */
export function decodeTransfer(text) {
  const t = String(text ?? '').trim();
  if (!t.startsWith(PREFIX) || t.length > MAX_TEXT) throw new Error('format');
  let j;
  try { j = JSON.parse(unb64url(t.slice(PREFIX.length))); } catch { throw new Error('format'); }
  if (!j || !Array.isArray(j.t) || j.t.length !== TRANSFER_KEYS.length || !isAddr(j.k) || !/^\d{1,20}$/.test(String(j.c))) throw new Error('format');
  const hex = (x, n) => typeof x === 'string' && new RegExp(`^0x[0-9a-fA-F]{${n * 2}}$`).test(x);
  if (!hex(j.p, PK_BYTES) || !hex(j.s, SIG_BYTES)) throw new Error('format');
  let transfer;
  try { transfer = normTransfer(Object.fromEntries(TRANSFER_KEYS.map((key, i) => [key, j.t[i]]))); } catch { throw new Error('format'); }
  return { chainId: BigInt(j.c), contract: lc(j.k), transfer, publicKey: lc(j.p), sig: lc(j.s) };
}

/**
 * The receiver's check, offline: { ok, reason } with reason one of REASONS or 'chain' / 'contract'. vault (optional,
 * last seen on chain): { ztphy, token } held by the vault; used: whether the nonce is spent, if known.
 * ok offline is a signed promise: the money moves only when the transfer is sent (step 3).
 */
export function checkTransfer(k, ml, s, { chainId, contract, vault, used, now = Math.floor(Date.now() / 1000) } = {}) {
  const no = (reason) => ({ ok: false, reason });
  if (chainId != null && BigInt(chainId) !== BigInt(s.chainId)) return no('chain');
  if (contract && lc(contract) !== lc(s.contract)) return no('contract');
  let t;
  try { t = normTransfer(s.transfer); } catch { return no('bad'); }
  if (BigInt(now) > t.deadline) return no('expired');
  if (used) return no('used');
  if (keyHash(k, s.publicKey) !== t.key) return no('badSig');
  let good = false;
  try { good = ml.verify(fromHex(s.sig), fromHex(transferDigest(k, s, t)), fromHex(s.publicKey)); } catch { good = false; }
  if (!good) return no('badSig');
  if (vault) {
    const z = BigInt(vault.ztphy ?? 0), tok = BigInt(vault.token ?? 0);
    if (t.token === NATIVE ? z < t.fee + t.amount : z < t.fee) return no('noZtphy');
    if (t.token !== NATIVE && tok < t.amount) return no('noToken');
  }
  return { ok: true, reason: 'ok' };
}

// ---------------------------------------------------------------- calldata
export const fillData = (k, publicKey, token = NATIVE, amount = 0n) => calldata(k, SIG.fill, [toHex(bytesOf(publicKey)), token, BigInt(amount)]);
export const sendData = (k, s) => calldata(k, SIG.send, [tuple(s.transfer), s.publicKey, s.sig]);
export const checkData = (k, s) => calldata(k, SIG.check, [tuple(s.transfer), s.publicKey, s.sig]);
export const claimData = (k) => calldata(k, SIG.claim);
export const heldData = (k, key, token = NATIVE) => calldata(k, SIG.held, [key, token]);
export const owedData = (k, who) => calldata(k, SIG.owed, [who]);
export const usedData = (k, key, nonce) => calldata(k, SIG.isNonceUsed, [key, BigInt(nonce)]);
export const callData = (k, name, values = []) => calldata(k, SIG[name], values);
export const u = (hex) => decodeArgs(['uint256'], hex)[0];
export const reasonOf = (hex) => REASONS[Number(u(hex))] ?? 'bad';

/** A random 64-bit nonce (as the CLI uses), from crypto. */
export function newNonce(random = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))) {
  return BigInt(toHex(random(8)));
}
