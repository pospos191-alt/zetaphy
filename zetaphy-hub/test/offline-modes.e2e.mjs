// Browser test: the hub's Offline tab holds both ways to pay offline (hub.js OFFLINE_MODES), chosen with icons like the
// Swap tab: Transfers (offline-transfers.html, in a frame with the hub's look, its own title and language picker hidden)
// and Cheques & cash (the tab's own page, offline.js). The choice is in the URL (?mode=) and remembered; offline
// transfers are no longer a separate link in the rail. The Saphan tab likewise: ZTPHY to BNB Chain / Base
// (saphan-bridge.html) and IBC (the tab's own page). 8 languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { TEXT } from '../i18n.js';

const exe = process.env.CHROMIUM_PATH || undefined;

test('Offline tab: Transfers / Cheques & cash modes; Saphan tab: ZTPHY / IBC modes; one tab each, hub look, remembered; 8 languages', { timeout: 120_000 }, async () => {
  for (const l of Object.keys(TEXT)) for (const k of ['offlineModeTransfers', 'offlineModeCheques', 'offlineModeTransfersTip', 'offlineModeChequesTip', 'saphanModeZtphy', 'saphanModeIbc', 'saphanModeZtphyTip', 'saphanModeIbcTip']) assert.ok(TEXT[l][k], `${l}.${k}`);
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
    await page.goto(`${site.url}?tab=offline`);
    await page.waitForSelector('#swap-modes[data-tab="offline"] .swap-mode');
    assert.deepEqual(await page.$$eval('#swap-modes .swap-mode', (b) => b.map((x) => [x.dataset.mode, x.getAttribute('aria-pressed')])),
      [['transfers', 'true'], ['cheques', 'false']]);
    assert.equal(await page.$('#nav-offline-transfers'), null, 'no second Offline link in the rail');
    assert.equal(await page.$('#nav-saphan-bridge'), null, 'no second Saphan link in the rail');
    assert.equal(await page.$$eval('.tab[data-tab="offline"]', (t) => t.length) > 0, true);
    // Transfers: its own frame, the hub look, no second title or language picker
    await page.waitForFunction(() => [...document.querySelectorAll('#frames iframe')].some((f) => !f.hidden && f.getAttribute('src') === 'offline-transfers.html' && f.style.visibility !== 'hidden'));
    const ot = page.frames().find((f) => f.url().endsWith('/offline-transfers.html'));
    await ot.waitForSelector('html.hub-embed[data-app="offline-transfers"]');
    assert.equal(await ot.isHidden('h1'), true);
    assert.equal(await ot.isHidden('#lang'), true);
    assert.equal(await page.isVisible('.panel[data-page="offline"]'), false, 'the cheques page is not shown under Transfers');
    // Cheques & cash: the tab's own page below the mode bar, no frame
    await page.click('#swap-modes [data-mode="cheques"]');
    await page.waitForSelector('.panel[data-page="offline"]:not([hidden])');
    assert.match(page.url(), /[?&]mode=cheques/);
    assert.equal(await page.$$eval('#frames iframe:not([hidden])', (f) => f.length), 0);
    const [barBottom, panelTop] = await page.evaluate(() => [document.getElementById('swap-modes').getBoundingClientRect().bottom, document.querySelector('.panel[data-page="offline"]').getBoundingClientRect().top]);
    assert.ok(panelTop >= barBottom - 1, `the page starts below the mode bar (${panelTop} < ${barBottom})`);
    // remembered: a fresh visit opens Cheques & cash; the Swap tab keeps its own choice
    await page.goto(`${site.url}?tab=offline`);
    await page.waitForSelector('#swap-modes [data-mode="cheques"][aria-pressed="true"]');
    await page.goto(`${site.url}?tab=swap`);
    await page.waitForSelector('#swap-modes[data-tab="swap"] [data-mode="pool"][aria-pressed="true"]');
    assert.equal(await page.isVisible('.panel[data-page="offline"]'), false);
    // the Saphan tab: ZTPHY to BNB Chain / Base (saphan-bridge.html, the hub look) first, then IBC (the tab's own page)
    await page.goto(`${site.url}?tab=saphan`);
    await page.waitForSelector('#swap-modes[data-tab="saphan"] .swap-mode');
    assert.deepEqual(await page.$$eval('#swap-modes .swap-mode', (b) => b.map((x) => [x.dataset.mode, x.getAttribute('aria-pressed')])), [['ztphy', 'true'], ['ibc', 'false']]);
    await page.waitForFunction(() => [...document.querySelectorAll('#frames iframe')].some((f) => !f.hidden && f.getAttribute('src') === 'saphan-bridge.html' && f.style.visibility !== 'hidden'));
    const sb = page.frames().find((f) => f.url().endsWith('/saphan-bridge.html'));
    await sb.waitForSelector('html.hub-embed[data-app="saphan-bridge"]');
    assert.equal(await sb.isHidden('h1'), true);
    assert.equal(await sb.isHidden('#lang'), true);
    await page.click('#swap-modes [data-mode="ibc"]');
    await page.waitForFunction(() => document.querySelector('.panel[data-page="saphan"]:not([hidden]), #panel-gate:not([hidden])'));
    assert.equal(await page.$$eval('#frames iframe:not([hidden])', (f) => f.length), 0);
    // the labels in every language
    for (const l of Object.keys(TEXT)) {
      await page.goto(`${site.url}?tab=offline`);
      await page.selectOption('#lang', l);
      await page.waitForFunction((t) => document.querySelector('#swap-modes [data-mode="transfers"] .mode-label')?.textContent === t, TEXT[l].offlineModeTransfers);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'no sideways scroll at 390 px');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); site.close(); }
});

test('a language picked while hub-config.json is still loading is kept (regression: the pick was lost on slow loads)', { timeout: 60_000 }, async () => {
  const site = await serve(build());
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route((u) => !u.href.startsWith(site.url), (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' }));
    await ctx.routeWebSocket(/.*/, (ws) => ws.close());
    let release;
    const held = new Promise((r) => { release = r; });
    await ctx.route((u) => u.pathname.endsWith('/hub-config.json'), async (r) => { await held; await r.continue(); });
    const page = await ctx.newPage();
    await page.goto(`${site.url}?tab=offline`);
    await page.waitForFunction(() => document.querySelectorAll('#lang option').length === 8);
    await page.selectOption('#lang', 'ja');
    release();
    await page.waitForFunction((t) => document.querySelector('#swap-modes [data-mode="transfers"] .mode-label')?.textContent === t, TEXT.ja.offlineModeTransfers, { timeout: 15_000 });
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'ja');
    await ctx.close();
  } finally { await browser.close(); site.close(); }
});
