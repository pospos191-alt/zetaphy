// Fuzzing of Neuro's parsers of untrusted input: contract bytecode (scanBytecode, the proxy and metadata readers),
// ABI return values (a token's name, symbol, decimals: written by whoever deployed it), receipt logs and bech32
// addresses. Random and mutated inputs; each property says what must hold for ANY input (no crash other than a
// plain Error where an error is allowed, bounded output, round trips). Seeded: a failure prints its seed, and
// FUZZ_SEED=<seed> replays it; FUZZ_ITERS=<n> runs longer (the weekly job uses more).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { scanBytecode, hexToBytes, codeLengthWithoutMetadata, minimalProxyTarget } from '../src/bytecode.js';
import { decodeAddress, decodeUint, decodeString, cleanText } from '../src/abi.js';
import { decodeLogs } from '../src/tx.js';
import { bech32Decode, bech32Encode } from '../src/bech32.js';

const ITERS = Number(process.env.FUZZ_ITERS ?? 1500);
const SEED = Number(process.env.FUZZ_SEED ?? 20261217);

function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (n) => Math.floor(next() * n);
  const bytes = (n) => Uint8Array.from({ length: n }, () => int(256));
  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  const pick = (xs) => xs[int(xs.length)];
  /** a mutated copy of `s`: flip, insert, delete or overwrite a few characters from `alphabet` */
  const mutate = (s, alphabet) => {
    let x = s;
    for (let k = 1 + int(4); k > 0; k--) {
      const i = int(x.length + 1);
      const c = alphabet[int(alphabet.length)];
      const m = int(3);
      x = m === 0 ? x.slice(0, i) + c + x.slice(i) : m === 1 ? x.slice(0, i) + x.slice(i + 1) : x.slice(0, i) + c + x.slice(i + 1);
    }
    return x;
  };
  return { next, int, bytes, hex, pick, mutate };
}

/** Runs `body(r, i)` ITERS times; on a failure, says which seed and iteration replays it. */
function fuzz(name, body, iters = ITERS) {
  test(name, () => {
    const r = rng(SEED ^ [...name].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261));
    for (let i = 0; i < iters; i++) {
      try { body(r, i); } catch (e) { e.message = `[FUZZ_SEED=${SEED} iteration ${i}] ${e.message}`; throw e; }
    }
  });
}

/** A thrown value must be a plain Error with a message (never a crash of another kind, never a non-Error). */
const onlyError = (fn) => { try { return { ok: true, v: fn() }; } catch (e) { assert.ok(e instanceof Error && e.message, `threw ${e}`); return { ok: false, e }; } };

const realCode = (() => {
  const out = [];
  for (const dir of ['../../zetaphy-create/artifacts/']) {
    try { for (const f of readdirSync(new URL(dir, import.meta.url))) { const j = JSON.parse(readFileSync(new URL(dir + f, import.meta.url), 'utf8')); if (j.deployedBytecode?.length > 10) out.push(j.deployedBytecode.replace(/^0x/, '')); } } catch { /* not there */ }
  }
  return out.length ? out : ['6080604052348015600f57600080fd5b50'];
})();

fuzz('scanBytecode: any bytes, and mutated real contracts, give a bounded, consistent result', (r) => {
  const code = r.next() < 0.5 ? r.hex(r.bytes(r.int(600))) : r.mutate(r.pick(realCode), '0123456789abcdef').replace(/^(.)((..)*)$/, '$2'); // keep even length
  if (code.length % 2) return;
  const s = scanBytecode(`0x${code}`);
  assert.equal(s.size, code.length / 2);
  assert.ok(s.selectors.every((x) => /^[0-9a-f]{8}$/.test(x)));
  assert.ok(s.unknownSelectors.every((x) => s.selectors.includes(x)));
  assert.ok(s.functions.length <= s.size);
  const b = hexToBytes(code);
  const end = codeLengthWithoutMetadata(b);
  assert.ok(end >= 0 && end <= b.length);
  const p = minimalProxyTarget(b);
  assert.ok(p === null || /^0x[0-9a-f]{40}$/.test(p));
});

fuzz('hexToBytes: odd length or a non-hex character is refused with an Error, never mis-read', (r) => {
  const s = r.mutate(r.hex(r.bytes(r.int(40))), '0123456789abcdefABCDEFxg -');
  const got = onlyError(() => hexToBytes(s));
  const clean = s.replace(/^0x/i, '');
  assert.equal(got.ok, clean.length % 2 === 0 && /^[0-9a-fA-F]*$/.test(clean));
  if (got.ok) assert.equal(r.hex(got.v), clean.toLowerCase());
});

fuzz('ABI decoders: any return data gives a value, null, or a plain Error; text is cleaned and bounded', (r) => {
  const kind = r.int(4);
  let h;
  if (kind === 0) h = r.hex(r.bytes(r.int(200)));
  else if (kind === 1) { // a well-formed string with a random offset / length (a hostile token)
    const off = r.next() < 0.7 ? 32 : r.int(2 ** 31);
    const len = r.next() < 0.7 ? r.int(80) : r.int(2 ** 31);
    h = off.toString(16).padStart(64, '0') + len.toString(16).padStart(64, '0') + r.hex(r.bytes(r.int(160)));
  } else if (kind === 2) h = r.mutate(r.hex(r.bytes(64)), '0123456789abcdefxz');
  else h = 'f'.repeat(64) + r.hex(r.bytes(r.int(100)));
  const s = onlyError(() => decodeString(`0x${h}`));
  if (s.ok && s.v != null) {
    assert.equal(typeof s.v, 'string');
    assert.ok(s.v.length <= 4096);
    const c = cleanText(s.v);
    assert.ok(c.length <= 65);
    assert.ok(!/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(c), 'control or bidi character left in');
  }
  const u = onlyError(() => decodeUint(`0x${h}`));
  if (u.ok && u.v != null) assert.ok(u.v >= 0n && u.v < 2n ** 256n);
  const a = onlyError(() => decodeAddress(`0x${h}`));
  if (a.ok && a.v != null) assert.equal(a.v.length, 42);
});

fuzz('decodeLogs: any receipt logs decode to well-formed events or throw a plain Error', (r) => {
  const T = ['ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', '8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925',
    '17307eab39ab6107e8899845ad3d59bd9653f200f220920489ca2b5937696c31', 'c3d58168c5ae7397731d063d5bbf3d657854427343f4c083240f7aacaa2d0f62'];
  const word = () => (r.next() < 0.85 ? `0x${r.hex(r.bytes(32))}` : r.mutate(`0x${r.hex(r.bytes(32))}`, '0123456789abcdefxz'));
  const logs = Array.from({ length: r.int(5) }, () => ({
    address: `0x${r.hex(r.bytes(20))}`,
    topics: [`0x${r.pick(T)}`, ...Array.from({ length: r.int(4) }, word)],
    data: r.next() < 0.8 ? `0x${r.hex(r.bytes(r.int(4) * 32))}` : r.mutate('0x00', '0123456789abcdefxz'),
  }));
  const got = onlyError(() => decodeLogs(logs));
  if (got.ok) for (const e of got.v) {
    assert.ok(['token', 'nft', 'approve', 'approveAll'].includes(e.kind));
    for (const k of ['from', 'to', 'owner', 'spender', 'operator']) if (k in e) assert.match(e[k], /^0x[0-9a-f]{40}$/);
  }
});

fuzz('bech32: encode then decode returns the same bytes; a changed character is refused', (r) => {
  const hrp = r.pick(['osmo', 'cosmos', 'zetaphy', 'inj', 'a']);
  const bytes = r.bytes(r.pick([20, 32]));
  const s = bech32Encode(hrp, bytes);
  const d = bech32Decode(s);
  assert.equal(d.hrp, hrp);
  assert.deepEqual([...d.bytes], [...bytes]);
  const i = hrp.length + 1 + r.int(s.length - hrp.length - 1);
  const c = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'[r.int(32)];
  const bad = s.slice(0, i) + c + s.slice(i + 1);
  if (bad !== s) assert.ok(!onlyError(() => bech32Decode(bad)).ok, `a one-character change was accepted: ${bad}`);
});

test('decodeLogs regression: a topic word with a non-hex character is skipped, not read as an address', () => {
  const bad = '0x000000000000000000000000' + '2e76499f1d5c4exbc3189ec1d2c0ec4f3e3c5855';
  const ok = '0x000000000000000000000000' + '11'.repeat(20);
  const logs = [{ address: '0x' + '22'.repeat(20), topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', bad, ok], data: '0x' + '0'.repeat(63) + '1' }];
  assert.deepEqual(decodeLogs(logs), []);
  logs[0].topics[1] = ok;
  assert.equal(decodeLogs(logs).length, 1);
});
