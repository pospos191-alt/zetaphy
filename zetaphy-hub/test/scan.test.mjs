// scan.html (the free code scan): the 8 languages are complete; the workflow it hands out pins a full commit of this
// repository that has the action, uses only inputs the action has, and pins the same checkout as the docs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANG_CODES } from '../i18n.js';
import { SCAN } from '../scan-i18n.js';
import { ACTION_SHA, workflowYaml } from '../scan-page.js';
import { HUB_PAGES } from '../seo.mjs';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(HERE, '..');
const action = readFileSync(join(ROOT, '.github/actions/zetaphy-audit/action.yml'), 'utf8');
const inputs = [...action.slice(action.indexOf('\ninputs:'), action.indexOf('\noutputs:')).matchAll(/^ {2}([a-z-]+):$/gm)].map((m) => m[1]);

test('scan.html words in all 8 languages, the same keys, none empty', () => {
  assert.deepEqual(Object.keys(SCAN).sort(), [...LANG_CODES].sort());
  const keys = Object.keys(SCAN.en).sort();
  for (const l of LANG_CODES) {
    assert.deepEqual(Object.keys(SCAN[l]).sort(), keys, l);
    for (const k of keys) assert.ok(String(SCAN[l][k]).trim(), `${l}.${k}`);
    assert.ok(!/\n/.test(SCAN[l].yComment + SCAN[l].yPath + SCAN[l].yTier + SCAN[l].yFail + SCAN[l].yFix), `${l}: YAML comments on one line`);
  }
  const html = readFileSync(join(HERE, 'scan.html'), 'utf8');
  for (const [, k] of html.matchAll(/data-t="([A-Za-z0-9]+)"/g)) assert.ok(k in SCAN.en, `scan.html uses ${k}`);
  assert.ok(HUB_PAGES.includes('/scan.html'), 'in the sitemap');
});

test('the workflow it hands out: a full commit, inputs the action has, the docs\' checkout pin', () => {
  assert.match(ACTION_SHA, /^[0-9a-f]{40}$/);
  for (const l of LANG_CODES) {
    const y = workflowYaml(SCAN[l]);
    assert.ok(y.includes(`pospos191-alt/zetaphy/.github/actions/zetaphy-audit@${ACTION_SHA}`), l);
    assert.ok(!/\t/.test(y), `${l}: no tabs in YAML`);
    const used = [...y.slice(y.indexOf('        with:\n          ')).matchAll(/^ {10}([a-z-]+):/gm)].map((m) => m[1]);
    assert.deepEqual(used, ['path', 'tier', 'fail-on', 'neuro-fix'], l);
    for (const u of used) assert.ok(inputs.includes(u), `input ${u}`);
    // every comment is after "# " and nothing else follows a value on the same line
    for (const line of y.split('\n')) if (line.includes('#')) assert.match(line, /^(#| +[^#]*\S +# |\s+- uses: [^#]+ # )/, line);
  }
  const docs = readFileSync(join(ROOT, 'docs/future/audit-as-a-service.md'), 'utf8');
  const pin = workflowYaml(SCAN.en).match(/actions\/checkout@([0-9a-f]{40})/)[1];
  assert.ok(docs.includes(`actions/checkout@${pin}`), 'same checkout pin as the docs');
});

test('the pinned commit has the action (when the history is here)', (t) => {
  let has;
  try { execFileSync('git', ['-C', ROOT, 'cat-file', '-e', `${ACTION_SHA}^{commit}`], { stdio: 'ignore' }); has = true; } catch { has = false; }
  if (!has) { t.skip('commit not in this (shallow) clone'); return; }
  const a = execFileSync('git', ['-C', ROOT, 'show', `${ACTION_SHA}:.github/actions/zetaphy-audit/action.yml`], { encoding: 'utf8' });
  for (const u of ['path', 'tier', 'fail-on', 'neuro-fix']) assert.match(a, new RegExp(`^  ${u}:$`, 'm'), u);
});
