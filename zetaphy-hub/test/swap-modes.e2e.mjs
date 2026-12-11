// Browser test: the hub's Swap tab holds the three ways to swap (hub.js SWAP_MODES), chosen with coin icons:
// the pools (swap/), ZTPHY for any coin (swap-any.html) and person to person (p2p.html), each in its own frame with
// the hub's look, the page's own title and language picker hidden and its long notes folded into "i" icons.
// The choice is in the URL (?mode=) and remembered; the two pages are no longer separate links in the rail. 8 languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { TEXT } from '../i18n.js';

const exe = process.env.CHROMIUM_PATH || undefined;

test('Swap tab: pool / any coin / P2P modes with coin icons, one frame each, hub look, remembered; 8 languages', { timeout: 120_000 }, async () => {
  for (const l of Object.keys(TEXT)) for (const k of ['swapModePool', 'swapModeAny', 'swapModeP2p', 'swapModePoolTip', 'swapModeAnyTip', 'swapModeP2pTip']) assert.ok(TEXT[l][k], `${l}.${k}`);
  assert.equal(Object.keys(TEXT).length, 8);
  const site = await serve(build());
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route((u) => !u.href.startsWith(site.url), (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' }));
    await ctx.routeWebSocket(/.*/, (ws) => ws.close());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${site.url}?tab=swap`);
    await page.waitForSelector('#swap-modes .swap-mode');
    assert.deepEqual(await page.$$eval('#swap-modes .swap-mode', (b) => b.map((x) => [x.dataset.mode, x.getAttribute('aria-pressed'), x.querySelectorAll('.coin').length > 1])),
      [['pool', 'true', true], ['any', 'false', true], ['p2p', 'false', true]]);
    assert.equal(await page.$$eval('#frames iframe:not([hidden])', (f) => f.map((x) => x.getAttribute('src')).join()), 'swap/');
    assert.equal(await page.$('#nav-swap-any'), null);
    assert.equal(await page.$('#nav-p2p'), null);
    // any coin: its own frame, the hub look, no second title or language picker, the notes folded
    await page.click('#swap-modes [data-mode="any"]');
    await page.waitForFunction(() => [...document.querySelectorAll('#frames iframe')].some((f) => !f.hidden && f.getAttribute('src') === 'swap-any.html' && f.style.visibility !== 'hidden'));
    assert.match(page.url(), /[?&]mode=any/);
    const any = page.frames().find((f) => f.url().endsWith('/swap-any.html'));
    await any.waitForSelector('html.hub-embed[data-app="swap-any"]');
    assert.equal(await any.isHidden('h1'), true);
    assert.equal(await any.isHidden('#lang'), true);
    assert.ok(await any.$$eval('.hub-i', (n) => n.length) > 0, 'notes folded into i icons');
    // P2P, then back to the pools: the frames are kept, one shown at a time
    await page.click('#swap-modes [data-mode="p2p"]');
    await page.waitForFunction(() => [...document.querySelectorAll('#frames iframe')].some((f) => !f.hidden && f.getAttribute('src') === 'p2p.html'));
    assert.equal(await page.$$eval('#frames iframe:not([hidden])', (f) => f.length), 1);
    // remembered: a fresh visit to the Swap tab opens P2P
    await page.goto(`${site.url}?tab=swap`);
    await page.waitForSelector('#swap-modes [data-mode="p2p"][aria-pressed="true"]');
    // another tab: no mode bar
    await page.goto(`${site.url}?tab=wallet`);
    await page.waitForSelector('#frames iframe');
    assert.equal(await page.$eval('#swap-modes', (b) => b.hidden).catch(() => true), true);
    // the labels in every language
    for (const l of Object.keys(TEXT)) {
      await page.goto(`${site.url}?tab=swap`);
      await page.selectOption('#lang', l);
      await page.waitForFunction((t) => document.querySelector('#swap-modes [data-mode="any"] .mode-label')?.textContent === t, TEXT[l].swapModeAny);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'no sideways scroll at 390 px');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); site.close(); }
});
