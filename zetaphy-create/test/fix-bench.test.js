// Neuro fix benchmark (audit/bench/fix): every case is attacked on a local EVM before and after the rule-based fix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBench } from '../scripts/fix-bench.js';
import { CASES } from '../../audit/bench/fix/cases.js';
import { ruleFix } from '../../audit/lib/autofix.js';

test('Neuro fix benchmark: originals are exploitable, fixes block the attack and keep normal use working', { timeout: 600_000 }, async () => {
  const b = await runBench();
  for (const r of b.results) {
    assert.equal(r.error, undefined, `${r.name}: ${r.error}`);
    // the benchmark checks itself: an attack case that does not work on the original code proves nothing
    if (!/already safe|returns nothing/.test(r.name)) assert.equal(r.originalExploitable, true, `original of "${r.name}" must be exploitable`);
  }
  assert.equal(b.broke, 0, `a proposed fix broke the code: ${b.results.filter((r) => r.compiles === false || (r.compiles && r.worksAfter !== true)).map((r) => r.name).join('; ')}`);
  const base = b.results.filter((r) => r.set === 'base');
  const held = b.results.filter((r) => r.set === 'held-out');
  assert.deepEqual(base.filter((r) => !r.fixed).map((r) => r.name), [], 'every base case is fixed');
  assert.ok(held.filter((r) => r.fixed).length >= 6, `held-out: ${held.filter((r) => r.fixed).length}/${held.length}`);
  const inc = b.results.filter((r) => r.set === 'incident');
  assert.equal(inc.length, 7);
  assert.deepEqual(inc.filter((r) => !r.fixed).map((r) => r.name), [], 'every incident case is fixed');
  const w2 = b.results.filter((r) => r.set === 'wave2');
  assert.deepEqual(w2.filter((r) => !r.fixed).map((r) => r.name), [], 'every wave-2 case is fixed');
  const w2h = b.results.filter((r) => r.set === 'wave2-held-out');
  assert.ok(w2h.filter((r) => r.fixed).length >= 4, `wave-2 held-out: ${w2h.filter((r) => r.fixed).length}/${w2h.length}`);
  assert.equal(b.results.find((r) => /delegatecall in a contract with no owner/.test(r.name)).proposed, false, 'no owner: nothing to restrict to');
  for (const set of ['wave3', 'wave3-held-out']) {
    const w = b.results.filter((r) => r.set === set);
    assert.deepEqual(w.filter((r) => !r.fixed).map((r) => r.name), [], `every ${set} case is fixed`);
  }
  // no owner to restrict to: the rule must not invent one
  const jar = b.results.find((r) => /no owner at all/.test(r.name));
  assert.equal(jar.proposed, false);
});

test('Neuro AI path of the benchmark: a change that does not compile is sent back with the compiler error', { timeout: 120_000 }, async () => {
  const c = CASES.find((x) => /\^ used as a power/.test(x.name));
  const lines = c.source.split('\n');
  const line = lines.findIndex((l) => l.includes('@bench-finding')) + 1;
  const good = ruleFix({ rule: c.finding.rule, tool: c.finding.tool, line, file: 'c/Case.sol' }, lines).newText;
  const asked = [];
  const complete = async (req) => {
    asked.push(req.user);
    const replacement = asked.length === 1 ? lines[line - 1].replace('=', '= = ') : good; // the first answer does not compile
    return { text: JSON.stringify({ fixable: true, explanation: 'power, not xor', startLine: line, endLine: line, replacement }) };
  };
  const b = await runBench({ complete, aiOnly: true, cases: [c] });
  const r = b.results[0];
  assert.equal(asked.length, 2);
  assert.match(asked[1], /the build failed with this change: .*(ParserError|Expected)/s);
  assert.equal(r.source, 'neuro-ai'); assert.equal(r.round, 2); assert.equal(r.fixed, true);
});

test('Neuro fix benchmark, slither-style lines: slither findings reported at the function line still get the right fix', { timeout: 600_000 }, async () => {
  const b = await runBench({ slitherLines: true });
  assert.equal(b.broke, 0);
  assert.ok(b.fixed >= 44, `fixed ${b.fixed}/${b.total} when slither findings point at the function line`);
});
