// Browser test: ai.html ("Use ZETAPHY AI") on a built dist/ with the site's CSP: 8 languages, every text key in every
// language, the code samples name the real mainnet addresses (ThreatRegistry, the AI precompile) and the MCP package,
// the page makes no network call and asks no wallet anything, links back to build.html, no sideways scroll on a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { AT } from '../ai-i18n.js';
import { HUB_PAGES } from '../seo.mjs';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const contracts = JSON.parse(readFileSync(join(HERE, '..', 'zetaphy-launch', 'state', '3659.contracts.json'), 'utf8')).contracts;

test('ai.html: every way to use Neuro, real addresses, no network call, 8 languages, phone width', { timeout: 120_000 }, async () => {
  assert.ok(HUB_PAGES.includes('/ai.html'), 'in the sitemap');
  for (const l of Object.keys(AT)) assert.deepEqual(Object.keys(AT[l]).sort(), Object.keys(AT.en).sort(), l);
  const site = await serve(build(), { headers: { 'Content-Security-Policy': CSP } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const offsite = [];
    page.on('request', (r) => { if (!r.url().startsWith(site.url)) offsite.push(r.url()); });
    await page.addInitScript(() => {
      window.__calls = [];
      window.ethereum = { isMetaMask: true, request: async (a) => { window.__calls.push(a); throw new Error('must never be called'); } };
    });
    await page.goto(`${site.url}ai.html?lang=en`);
    await page.waitForFunction(() => document.querySelector('h1').textContent.length > 0 && document.querySelector('[data-t="lede"]').textContent.length > 0);
    assert.equal(await page.textContent('h1'), AT.en.title);
    const text = await page.textContent('main');
    for (const s of [contracts.threatRegistry, '0x0000000000000000000000000000000000000902', '@zetaphy/mcp', '@zetaphy/sdk', 'summary.json', 'feed.xml']) assert.ok(text.includes(s), s);
    assert.equal(contracts.threatRegistry, '0xaACfc7Cf7148b7AE530c2Ab891D4220E648A2139', 'the page shows the mainnet ThreatRegistry');
    for (const k of Object.keys(AT.en)) {
      const n = await page.$$eval(`[data-t="${k}"]`, (els) => els.length);
      assert.ok(n > 0, `text ${k} is used on the page`);
    }
    assert.equal(await page.getAttribute('a[data-t="build"]', 'href'), 'build.html');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
    for (const l of Object.keys(AT)) {
      await page.selectOption('#lang', l);
      assert.equal(await page.textContent('h1'), AT[l].title, l);
      assert.equal(await page.getAttribute('html', 'lang'), l);
    }
    assert.deepEqual(await page.evaluate(() => window.__calls), [], 'no wallet call');
    assert.deepEqual(offsite, [], 'no request leaves the site');
    assert.deepEqual(errors, []);
    await ctx.close();
    // build.html links here
    const p2 = await browser.newPage();
    await p2.goto(`${site.url}build.html?lang=th`);
    assert.equal(await p2.getAttribute('a[data-t="aiLink"]', 'href'), 'ai.html');
    await p2.close();
  } finally { await browser.close(); site.close(); }
});
