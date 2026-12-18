// Seeded fuzzing of the hub's parsers: the airdrop list, list file, Merkle proofs, amounts, checksums, the wallet
// finder's CSV / time / SQL / bech32 readers, contract return-data decoders and the campaign link. Each property is
// checked on random and mutated input; several are differential (our code against ethers, or against chainlib).
// Replay a failure with the FUZZ_SEED it prints; run longer with FUZZ_ITERS (e.g. FUZZ_ITERS=20000).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getBytes, keccak256, getAddress, AbiCoder, solidityPackedKeccak256 } from 'ethers';
import * as C from '../airdrop-service-core.js';
import * as W from '../wallet-finder-core.js';
import { toEvm, toBech32 } from '../chainlib.js';
import { keccak256 as neuroKeccak } from '../../zetaphy-neuro/src/keccak.js';

const ITERS = Number(process.env.FUZZ_ITERS ?? 600);
const SEED = Number(process.env.FUZZ_SEED ?? 20261217);
const kec = (b) => getBytes(keccak256(b));

function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (n) => Math.floor(next() * n);
  const bytes = (n) => Uint8Array.from({ length: n }, () => int(256));
  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  const pick = (xs) => xs[int(xs.length)];
  const big = (bits) => { let v = 0n; for (let i = 0; i < bits; i += 8) v = (v << 8n) | BigInt(int(256)); return v; };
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
  const text = (n, alphabet = 'abc0x1,;\t \n#."-_9fFZ\r\u0000\u202e') => Array.from({ length: n }, () => alphabet[int(alphabet.length)]).join('');
  return { next, int, bytes, hex, pick, big, mutate, text };
}

function fuzz(name, body, iters = ITERS) {
  test(name, () => {
    const r = rng(SEED ^ [...name].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261));
    for (let i = 0; i < iters; i++) {
      try { body(r, i); } catch (e) { e.message = `[FUZZ_SEED=${SEED} iteration ${i}] ${e.message}`; throw e; }
    }
  });
}
const onlyError = (fn) => { try { return { ok: true, v: fn() }; } catch (e) { assert.ok(e instanceof Error && e.message, `threw ${e}`); return { ok: false, e }; } };
const CODES = new Set(['bad-address', 'bad-checksum', 'bad-amount', 'duplicate', 'too-many', 'empty']);
const addr = (r) => `0x${r.hex(r.bytes(20))}`;

fuzz('Neuro keccak256 equals ethers keccak256 on any bytes', (r) => {
  const b = r.bytes(r.pick([0, 1, 31, 32, 33, 135, 136, 137, 272, r.int(600)]));
  assert.equal(`0x${Buffer.from(neuroKeccak(b)).toString('hex')}`, keccak256(b));
});

fuzz('checksum equals ethers getAddress; addressOk accepts exactly what ethers accepts (mixed case)', (r) => {
  const a = addr(r);
  assert.equal(C.checksum(kec, a), getAddress(a));
  const good = getAddress(a);
  const bad = r.mutate(good, 'abcdefABCDEF0123456789');
  const ours = C.addressOk(kec, bad);
  // ethers also takes an address without "0x"; ours wants the 0x form only, so compare on that shape.
  if (!/^0x[0-9a-fA-F]{40}$/.test(bad)) { assert.equal(ours, false, `accepted ${bad}`); return; }
  const theirs = (() => { try { getAddress(bad); return true; } catch { return false; } })();
  assert.equal(ours, theirs, `differs on ${bad}`);
});

fuzz('parseAmount / formatAmount round trip; parseAmount never accepts more digits than decimals', (r) => {
  const d = r.int(37);
  const v = 1n + (r.big(r.pick([8, 64, 127])) % (2n ** 128n - 1n));
  const s = C.formatAmount(v, d);
  assert.equal(C.parseAmount(s, d), v, `${v} with ${d} decimals -> ${s}`);
  const junk = r.mutate(s, '0123456789.-e+_ x');
  const p = onlyError(() => C.parseAmount(junk, d));
  assert.ok(p.ok, 'parseAmount threw');
  if (p.v !== null) {
    assert.ok(p.v > 0n && p.v < 2n ** 128n);
    assert.equal(C.parseAmount(C.formatAmount(p.v, d), d), p.v);
  }
});

fuzz('parseList never throws; every row is a valid lower-case, non-zero, unique address with an amount > 0', (r) => {
  const n = r.int(8);
  const lines = Array.from({ length: n }, () => `${r.pick([addr(r), getAddress(addr(r)), r.text(r.int(44))])}${r.pick([',', ';', '\t', ' '])}${r.pick([`${r.int(1000)}`, `${r.int(9)}.${r.int(99)}`, r.text(r.int(6))])}`);
  let text = lines.join(r.pick(['\n', '\r\n']));
  if (r.next() < 0.4) text = r.mutate(text, ',;\t \n#0xX1aF.');
  if (r.next() < 0.2) text = r.text(r.int(300));
  const got = onlyError(() => C.parseList(text, r.int(19), kec));
  assert.ok(got.ok, 'parseList threw');
  const seen = new Set();
  for (const row of got.v.rows) {
    assert.match(row.address, /^0x[0-9a-f]{40}$/);
    assert.notEqual(row.address, C.ZERO);
    assert.ok(!seen.has(row.address)); seen.add(row.address);
    assert.ok(row.amount > 0n);
  }
  for (const e of got.v.errors) assert.ok(CODES.has(e.code), e.code);
});

fuzz('tree: the leaf is the contract leafOf (ethers), every proof leads to the root, the list file reads back', (r) => {
  const rows = [...new Map(Array.from({ length: 1 + r.int(13) }, () => [addr(r), 1n + r.big(r.pick([8, 64, 120]))])).entries()].map(([address, amount]) => ({ address, amount }));
  const tree = C.buildTree(kec, rows);
  const e = r.pick(tree.entries);
  const inner = keccak256(AbiCoder.defaultAbiCoder().encode(['uint256', 'address', 'uint256'], [e.index, e.address, e.amount]));
  assert.equal(C.hex.bytesToHex(C.leafOf(kec, e.index, e.address, e.amount)), solidityPackedKeccak256(['bytes32'], [inner]));
  for (const x of tree.entries) {
    const p = C.proofFor(tree, x.address);
    assert.equal(C.rootOf(kec, p.index, x.address, p.amount, p.proof), tree.root);
    if (tree.count > 1) assert.notEqual(C.rootOf(kec, p.index, x.address, p.amount + 1n, p.proof), tree.root, 'a changed amount proved');
  }
  const back = C.readListFile(kec, C.listFile(tree));
  assert.equal(back.root, tree.root);
  assert.equal(back.total, tree.total);
});

fuzz('readListFile: a changed list file is refused with bad-list or reads to a different, consistent tree', (r) => {
  const rows = Array.from({ length: 1 + r.int(6) }, () => ({ address: addr(r), amount: 1n + r.big(32) }));
  const tree = C.buildTree(kec, rows);
  const text = r.mutate(C.listFile(tree), '0123456789abcdefx,\n');
  const got = onlyError(() => C.readListFile(kec, text));
  if (got.ok) {
    assert.equal(C.listFile(got.v), text.replace(/\r/g, '').replace(/\n*$/, '\n'), 'accepted a file that is not in the exact form listFile writes');
    assert.equal(got.v.root === tree.root, C.listFile(got.v) === C.listFile(tree));
  } else assert.equal(got.e.message, 'bad-list');
});

fuzz('decoders: any return data gives a value or a plain Error; text is cleaned and at most 64 characters', (r) => {
  const kind = r.int(4);
  let h;
  if (kind === 0) h = r.hex(r.bytes(r.int(500)));
  else if (kind === 1) h = (r.next() < 0.6 ? 32 : r.int(2 ** 31)).toString(16).padStart(64, '0') + (r.next() < 0.6 ? r.int(90) : r.int(2 ** 31)).toString(16).padStart(64, '0') + r.hex(r.bytes(r.int(200)));
  else if (kind === 2) h = r.mutate(r.hex(r.bytes(32 * 13)), '0123456789abcdefx');
  else h = r.hex(r.bytes(32));
  const t = onlyError(() => C.decodeText(`0x${h}`));
  if (t.ok) {
    assert.ok(t.v.length <= 64);
    assert.ok(!/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(t.v), 'control or bidi character left in');
  }
  const info = onlyError(() => C.decodeInfo(`0x${h}`));
  if (info.ok) {
    assert.match(info.v.token, /^0x[0-9a-f]{40}$/);
    assert.ok(info.v.uri.length <= 4096 * 3);
  }
  onlyError(() => C.decodeAddresses(`0x${h}`));
  const u = onlyError(() => C.decodeUint(`0x${h}`));
  if (u.ok) assert.ok(u.v >= 0n && u.v < 2n ** 256n);
});

fuzz('readLink: only a positive safe chain id and a 0x address come back', (r) => {
  const q = r.pick([`?chain=${r.pick([r.int(1e6), -1, '1e3', '0x38', 'NaN', 2 ** 60])}&c=${r.pick([addr(r), r.text(r.int(45))])}`, r.text(r.int(80), '?&=chainc0x1abf%2#'), `chain=${r.int(100)}&c=${addr(r)}&c=${addr(r)}`]);
  const got = onlyError(() => C.readLink(q));
  assert.ok(got.ok);
  if (got.v) { assert.ok(Number.isSafeInteger(got.v.chainId) && got.v.chainId > 0); assert.match(got.v.campaign, /^0x[0-9a-f]{40}$/); }
});

fuzz('wallet finder bech32ToHex agrees with chainlib toEvm on valid, mutated and random strings', (r) => {
  const a = addr(r);
  const s = r.pick([toBech32(a, r.pick(['zetaphy', 'cosmos', 'osmo'])), r.mutate(toBech32(a), 'qpzry9x8gf2tvdw0s3jn54khce6mua7l1bio'), r.text(r.int(60), 'qpzry9x8gf2tvdw0s3jn541')]);
  if (s === toBech32(a)) assert.equal(W.bech32ToHex(s), a);
  const ours = onlyError(() => W.bech32ToHex(s));
  assert.ok(ours.ok, 'bech32ToHex threw');
  const theirs = (() => { try { return toEvm(s); } catch { return null; } })();
  assert.equal(ours.v, theirs, `differs on ${s}`);
});

fuzz('parseFinderCsv / parseTime never throw; rows are unique valid addresses, numbers are whole or null', (r) => {
  const header = r.pick(['address,txs,funder,funded_at,funder_txs', 'funder_txs,"address",txs', 'txs,funder', r.text(20)]);
  const body = Array.from({ length: r.int(8) }, () => [r.pick([addr(r), addr(r).toUpperCase(), r.text(10)]), r.pick([`${r.int(9999)}`, '-1', '1.5', '']), r.pick([addr(r), 'x', '']), r.pick(['2026-03-04 05:06:07 UTC', `${1700000000 + r.int(1e7)}`, r.text(12), '']), `${r.int(50)}`].join(','));
  let text = [header, ...body].join('\n');
  if (r.next() < 0.4) text = r.mutate(text, ',"\n\r#0x1aF ');
  const got = onlyError(() => W.parseFinderCsv(text));
  assert.ok(got.ok, 'parseFinderCsv threw');
  const seen = new Set();
  for (const row of got.v.rows) {
    assert.match(row.address, /^0x[0-9a-f]{40}$/);
    assert.ok(!seen.has(row.address)); seen.add(row.address);
    for (const k of ['txs', 'funderTxs']) assert.ok(row[k] === null || (Number.isInteger(row[k]) && row[k] >= 0));
    assert.ok(row.funder === null || /^0x[0-9a-f]{40}$/.test(row.funder));
    assert.ok(row.fundedAt === null || Number.isInteger(row.fundedAt));
  }
  const t = onlyError(() => W.parseTime(r.text(r.int(30), '0123456789-: TUCZ.+')));
  assert.ok(t.ok && (t.v === null || Number.isInteger(t.v)));
});

fuzz('bigQuerySql: a token or number that is not plain is refused; nothing outside the checked values reaches the SQL', (r) => {
  const evil = r.pick(["' OR 1=1 --", '`x`; DROP TABLE t', '0x' + 'a'.repeat(39) + "'", '\n--', r.text(42, "0xabcdef'`;-\n ")]);
  const token = r.pick([null, addr(r), evil]);
  const months = r.pick([r.int(40), '3; SELECT 1', 2.7, -1, '1e1', NaN]);
  const got = onlyError(() => W.bigQuerySql({ token, months }));
  if (got.ok) {
    assert.ok(token === null || /^0x[0-9a-fA-F]{40}$/.test(token));
    if (!W.bigQuerySql({}).includes(evil)) assert.ok(!got.v.includes(evil), 'unchecked text reached the SQL'); // "\n--" is in the SQL's own comments
    for (const m of got.v.matchAll(/INTERVAL (\S+) MONTH/g)) assert.match(m[1], /^\d+$/);
  }
});

test('readListFile regression: an index with a leading zero is refused (the file has exactly one form)', () => {
  const tree = C.buildTree(kec, [{ address: `0x${'11'.repeat(20)}`, amount: 5n }, { address: `0x${'22'.repeat(20)}`, amount: 7n }]);
  assert.throws(() => C.readListFile(kec, C.listFile(tree).replace('\n0,', '\n00,')), /bad-list/);
  assert.equal(C.readListFile(kec, C.listFile(tree)).root, tree.root);
});
