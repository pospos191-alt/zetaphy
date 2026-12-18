// Neuro fix benchmark (audit/bench/fix): every case is attacked on a local EVM before and after the rule-based fix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBench } from '../scripts/fix-bench.js';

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
  // no owner to restrict to: the rule must not invent one
  const jar = b.results.find((r) => /no owner at all/.test(r.name));
  assert.equal(jar.proposed, false);
});
