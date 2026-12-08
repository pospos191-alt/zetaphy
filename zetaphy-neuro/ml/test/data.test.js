// Data plumbing: synthetic generator labels, public importer helpers (offline), vote import.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSample, SCAM_FAMILIES, BENIGN_FAMILIES, sourceFile, BLACKLIST_VARIANTS, DORMANT_FEE_VARIANTS } from '../data/solgen.js';
import { permissiveLicense, csvColumn, spread, SOURCES } from '../data/import-public.js';
import { voteItems } from '../data/votes.js';
import { dispatchRows } from '../data/synth-dispatch.js';
import { syntheticMarket } from '../data/market.js';
import { loadRows, split, isReal, REAL_FROM } from '../train/train.js';
import { FEATURES } from '../features.js';
import { rng } from '../lib/rng.js';

test('generator: labels follow the family, deterministic source, one file compiles them all', () => {
  const R1 = rng('g'); const R2 = rng('g');
  for (const f of [...SCAM_FAMILIES, ...BENIGN_FAMILIES]) {
    const a = makeSample(R1, { id: f, family: f });
    const b = makeSample(R2, { id: f, family: f });
    assert.equal(a.source, b.source, f);
    assert.equal(a.label, SCAM_FAMILIES.includes(f) ? 1 : 0, f);
  }
  const t = makeSample(rng('x'), { id: 'x', family: 'plain', mutations: ['timebomb'], label: 1 });
  assert.equal(t.label, 1, 'a trap on a benign family is labelled by the caller');
  assert.throws(() => makeSample(rng('x'), { id: 'y', family: 'nope' }));
  assert.match(sourceFile([t]), /pragma solidity 0\.8\.26/);
});

test('tests-10k rows: labelled, weighted low, all features known names', () => {
  const rows = dispatchRows(40, 'dt');
  assert.equal(rows.length, 40);
  for (const r of rows) {
    assert.equal(r.src, 'tests-10k');
    assert.equal(r.weight, 0.3);
    for (const k of Object.keys(r.f)) assert.ok(FEATURES.includes(k), k);
  }
  assert.ok(rows.some((r) => r.label === 1) && rows.some((r) => r.label === 0));
  assert.deepEqual(dispatchRows(5, 'dt'), dispatchRows(5, 'dt'));
});

test('licence check accepts permissive licences only', () => {
  assert.equal(permissiveLicense('MIT License\n\nCopyright (c) 2022 Forta Foundation'), 'MIT');
  assert.equal(permissiveLicense('                                 Apache License\n                           Version 2.0, January 2004'), 'Apache-2.0');
  assert.equal(permissiveLicense('                    GNU GENERAL PUBLIC LICENSE\n                       Version 3, 29 June 2007'), null);
  assert.equal(permissiveLicense(''), null);
  for (const s of SOURCES) assert.ok(s.expectLicense && s.licenseUrl && s.note, s.key);
});

test('CSV column + deterministic spread', () => {
  const csv = 'contract_address,contract_tag\n0xAbC0000000000000000000000000000000000001,x\nnot-an-address,y\n0xabc0000000000000000000000000000000000001,dup\n';
  assert.deepEqual(csvColumn(csv, 'contract_address'), ['0xabc0000000000000000000000000000000000001']);
  assert.deepEqual(csvColumn(csv, 'missing'), []);
  assert.deepEqual(spread(['c', 'a', 'b'], 5), ['a', 'b', 'c']);
  assert.deepEqual(spread(Array.from({ length: 10 }, (_, i) => String(i)), 3), ['0', '3', '6']);
});

test('vote import keeps decided jobs only', () => {
  const items = voteItems([
    { chain: 'bsc', address: '0x' + '1'.repeat(40), flagged: true },
    { chain: 'bsc', address: '0x' + '2'.repeat(40), flagged: false },
    { chain: 'bsc', address: '0x' + '3'.repeat(40) },
    { address: 'bad', flagged: true },
  ]);
  assert.deepEqual(items.map((i) => i.label), [1, 0]);
});

test('synthetic market: sometimes absent, values in range', () => {
  const R = rng('m');
  let none = 0;
  for (let i = 0; i < 200; i++) {
    const m = syntheticMarket(R, i % 2);
    if (!m) { none++; continue; }
    if (m.topHolderShare != null) assert.ok(m.topHolderShare >= 0 && m.topHolderShare <= 1);
  }
  assert.ok(none > 20 && none < 140);
});

test('split is by id hash: stable, and disjoint', () => {
  const rows = Array.from({ length: 300 }, (_, i) => ({ id: `r${i}`, label: i % 2, f: {} }));
  const a = split(rows); const b = split([...rows].reverse());
  assert.deepEqual(a.test.map((r) => r.id).sort(), b.test.map((r) => r.id).sort());
  const ids = new Set();
  for (const part of [a.train, a.calib, a.test]) for (const r of part) { assert.ok(!ids.has(r.id)); ids.add(r.id); }
  assert.equal(ids.size, 300);
  assert.deepEqual(loadRows(['/nonexistent.jsonl']), []);
});

test('real test (NEURO-NEXT step 1): rows from real chains, set aside, never trained, calibrated or in the synthetic test', () => {
  const synth = Array.from({ length: 300 }, (_, i) => ({ id: `s${i}`, label: i % 2, src: 'synthetic-sol', f: {} }));
  const pub = Array.from({ length: 300 }, (_, i) => ({ id: `pub-x-${i}`, label: i % 2, src: i % 3 ? 'public:forta-malicious' : 'public:ethereum-lists-tokens', f: {} }));
  const votes = Array.from({ length: 60 }, (_, i) => ({ id: `vote-bsc-${i}`, label: i % 2, src: 'votes', f: {} }));
  const all = [...synth, ...pub, ...votes];
  assert.equal(isReal(pub[0]), true); assert.equal(isReal(votes[0]), true); assert.equal(isReal(synth[0]), false);
  const s = split(all);
  assert.ok(s.real.length > 60 && s.real.length < 160, `about 30% of the real rows: ${s.real.length}`);
  assert.ok(s.real.every(isReal), 'only real rows');
  const real = new Set(s.real.map((r) => r.id));
  for (const part of [s.train, s.calib, s.test]) for (const r of part) assert.ok(!real.has(r.id), `${r.id} also outside the real test`);
  assert.equal(s.train.length + s.calib.length + s.test.length + s.real.length, all.length);
  assert.equal(s.test.filter(isReal).length, 0, 'every real row past calibration is in the real test');
  // synthetic rows split exactly as before (the real test takes nothing from them)
  const before = split(synth);
  assert.deepEqual(s.train.filter((r) => !isReal(r)).map((r) => r.id), before.train.map((r) => r.id));
  assert.deepEqual(s.test.filter((r) => !isReal(r)).map((r) => r.id), before.test.map((r) => r.id));
  assert.equal(REAL_FROM, 70);
});

test('weak families (NEURO-NEXT step 2): every blacklist-trap and dormant-fee variant is generated, labelled scam, with its mechanism', () => {
  const marks = {
    'blacklist-trap': { setter: /_bl\[a\] = b/, batch: /address\[\] calldata a/, 'whitelist-mode': /_wlm \|\| t != _lp/, 'auto-mark': /_bl\[t\] = true/, 'delayed-setter': /block\.timestamp >= _t1/ },
    'dormant-fee': { setter: /_sf = x/, switch: /if \(_fo &&/, 'per-wallet': /_wf\[f\]/, time: /block\.timestamp > _t0 \+ \d+ days/, block: /block\.number > _b0 \+ \d+/ },
  };
  assert.deepEqual(Object.keys(marks['blacklist-trap']), BLACKLIST_VARIANTS);
  assert.deepEqual(Object.keys(marks['dormant-fee']), DORMANT_FEE_VARIANTS);
  for (const [family, vs] of Object.entries(marks)) {
    for (const [variant, re] of Object.entries(vs)) {
      const a = makeSample(rng(`v:${variant}`), { id: `${family}-${variant}`, family, variant });
      assert.equal(a.label, 1, `${family}/${variant}`);
      assert.match(a.source, re, `${family}/${variant}`);
    }
    assert.throws(() => makeSample(rng('x'), { id: 'x', family, variant: 'nope' }), /unknown .* variant nope/);
  }
  // without spec.variant the generator spreads over all of them
  const seen = new Set();
  for (let i = 0; i < 80; i++) {
    const a = makeSample(rng(`spread:${i}`), { id: `d${i}`, family: 'dormant-fee' });
    for (const [v, re] of Object.entries(marks['dormant-fee'])) if (re.test(a.source)) seen.add(v);
  }
  assert.deepEqual([...seen].sort(), [...DORMANT_FEE_VARIANTS].sort());
});
