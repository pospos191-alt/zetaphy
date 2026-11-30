// Browser test: neuro-accuracy.html on a built dist/ with the site's CSP. The numbers on the page are exactly the ones
// in zetaphy-neuro/ml/metrics.json (through build.mjs neuroAccuracy, which copies, never computes); families below 90%
// recall are marked; the training's caveat is shown; without neuro-accuracy.json the page says so and shows no numbers;
// no request leaves the site; 8 languages; phone width.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build, neuroAccuracy } from '../build.mjs';
import { NA } from '../neuro-accuracy-i18n.js';
import { HUB_PAGES } from '../seo.mjs';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const metrics = JSON.parse(readFileSync(join(HERE, '..', 'zetaphy-neuro', 'ml', 'metrics.json'), 'utf8'));
const pct = (x) => `${(Math.round(x * 1000) / 10).toFixed(1)}%`;

test('neuroAccuracy copies the training metrics as they are', () => {
  const a = neuroAccuracy();
  assert.equal(a.modelId, metrics.modelId);
  assert.equal(a.heldOut.auc, metrics.heldOut.model.auc);
  assert.equal(a.heldOut.recallAt1Fpr, metrics.heldOut.model.recallAt1Fpr);
  assert.equal(a.alarm.rules.fpr, metrics.heldOut.alarm.rules.fpr);
  assert.deepEqual(a.families.map((f) => f.name), Object.keys(metrics.leaveFamilyOut));
  for (const f of a.families) assert.equal(f.recallAt1Fpr, metrics.leaveFamilyOut[f.name].recallAt1Fpr, f.name);
  assert.equal(a.caveat, metrics.caveat);
  assert.equal(neuroAccuracy('/nonexistent.json'), null);
});

test('neuro-accuracy.html: the training numbers, weak spots marked, caveat, 8 languages, phone width', { timeout: 120_000 }, async () => {
  assert.ok(HUB_PAGES.includes('/neuro-accuracy.html'), 'in the sitemap');
  for (const l of Object.keys(NA)) assert.deepEqual(Object.keys(NA[l]).sort(), Object.keys(NA.en).sort(), l);
  const dist = build();
  const site = await serve(dist, { headers: { 'Content-Security-Policy': CSP } });
  const none = await serve(dist, { headers: { 'Content-Security-Policy': CSP }, files: { '/neuro-accuracy.json': null } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const offsite = [];
    page.on('request', (r) => { if (!r.url().startsWith(site.url)) offsite.push(r.url()); });
    await page.goto(`${site.url}neuro-accuracy.html?lang=en`);
    await page.waitForFunction(() => !document.getElementById('body').hidden);
    assert.equal(await page.textContent('h1'), NA.en.title);
    assert.ok((await page.textContent('#modelBody')).includes(metrics.modelId));
    const held = await page.textContent('#heldRows');
    assert.ok(held.includes(pct(metrics.heldOut.model.recallAt1Fpr)), 'held-out recall');
    const fam = await page.$$eval('#famRows tr', (rows) => rows.map((r) => ({ name: r.cells[0].textContent, recall: r.cells[2].textContent, weak: r.cells[2].classList.contains('weak') })));
    assert.equal(fam.length, Object.keys(metrics.leaveFamilyOut).length);
    for (const f of fam) {
      const r = metrics.leaveFamilyOut[f.name].recallAt1Fpr;
      assert.equal(f.recall, pct(r), f.name);
      assert.equal(f.weak, r < 0.9, `${f.name} marked weak only below 90%`);
    }
    assert.ok(fam.some((f) => f.weak), 'the weaker families are shown, not hidden');
    const alarm = await page.textContent('#alarmRows');
    assert.ok(alarm.includes(pct(metrics.heldOut.alarm.rules.fpr)), 'the false-alarm rate is shown');
    assert.equal(await page.textContent('#caveat'), metrics.caveat);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
    for (const l of Object.keys(NA)) {
      await page.selectOption('#lang', l);
      assert.equal(await page.textContent('h1'), NA[l].title, l);
    }
    assert.deepEqual(offsite, [], 'no request leaves the site');
    assert.deepEqual(errors, []);
    await ctx.close();
    // no metrics file: says so, shows no numbers
    const p2 = await browser.newPage();
    await p2.goto(`${none.url}neuro-accuracy.html?lang=en`);
    await p2.waitForFunction((txt) => document.getElementById('state').textContent === txt, NA.en.noData);
    assert.equal(await p2.isVisible('#body'), false);
    await p2.close();
    // ai.html links here
    const p3 = await browser.newPage();
    await p3.goto(`${site.url}ai.html?lang=en`);
    assert.equal(await p3.getAttribute('a[data-t="accLink"]', 'href'), 'neuro-accuracy.html');
    await p3.close();
  } finally { await browser.close(); site.close(); none.close(); }
});
