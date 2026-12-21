// Browser test: scan.html on a built dist/ with the site's CSP. The workflow file is shown and the copy button puts
// exactly that text on the clipboard; 8 languages (also inside the file's comments); no request leaves the site; phone
// width with no sideways scroll; the Neuro and Audit tabs of the hub link here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { SCAN } from '../scan-i18n.js';
import { ACTION_SHA, workflowYaml } from '../scan-page.js';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;

test('scan.html: the workflow to copy, 8 languages, CSP, phone width, linked from the Neuro and Audit tabs', { timeout: 120_000 }, async () => {
  const dist = build();
  const site = await serve(dist, { headers: { 'Content-Security-Policy': CSP } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.url.replace(/\/$/, '') });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const offsite = [];
    page.on('request', (r) => { if (!r.url().startsWith(site.url)) offsite.push(r.url()); });

    await page.goto(`${site.url}scan.html?lang=en`);
    assert.equal(await page.textContent('h1'), SCAN.en.title);
    assert.equal(await page.textContent('#yaml'), workflowYaml(SCAN.en));
    assert.equal(await page.textContent('#pin'), ACTION_SHA);
    assert.match(await page.getAttribute('#docLink', 'href'), /audit-as-a-service\.md$/);
    await page.click('#copy');
    await page.waitForFunction((t) => document.getElementById('copied').textContent === t, SCAN.en.copied);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), workflowYaml(SCAN.en));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll at 360px');

    for (const l of Object.keys(SCAN)) {
      await page.selectOption('#lang', l);
      assert.equal(await page.textContent('h1'), SCAN[l].title, l);
      assert.equal(await page.getAttribute('html', 'lang'), l);
      assert.ok((await page.textContent('#yaml')).includes(SCAN[l].yPath), `${l}: comments in the language`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${l}: no sideways scroll`);
    }
    assert.match(await page.getAttribute('#docLink', 'href'), /audit-as-a-service\.md$/);
    await page.selectOption('#lang', 'th');
    assert.match(await page.getAttribute('#docLink', 'href'), /audit-as-a-service\.th\.md$/);
    assert.deepEqual(errors, [], 'no errors under the CSP');
    assert.deepEqual(offsite, [], 'no request leaves the site');

    // the hub's Neuro and Audit tabs: a "Scan code for bugs" chip in the strip leads here
    const hub = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    for (const tab of ['neuro', 'audit']) {
      await hub.goto(`${site.url}?tab=${tab}&lang=en`);
      const chip = hub.locator('.how-next a.chip[href="scan.html"]');
      await chip.waitFor();
      assert.match(await chip.textContent(), /Scan code for bugs/, tab);
    }
    await hub.close();
  } finally { await browser.close(); site.close(); }
});
