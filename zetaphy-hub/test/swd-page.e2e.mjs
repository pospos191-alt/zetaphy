// Browser test: swd.html ("SWD, the SAWASDEE coin") on a built dist/ with the site's CSP: the mint on the page and in
// every link is exactly the SDK's official SWD mint, every link is https and opens without the opener, "Copy" puts that
// mint on the clipboard, the safety rules are shown, the page makes no network call and asks no wallet anything,
// 8 languages with every text key, linked from the hub menu, no sideways scroll on a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { SW } from '../swd-i18n.js';
import { HUB_PAGES } from '../seo.mjs';
import { SWD } from '../../zetaphy-sdk/swd.js';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const ONLY_IN_JS = new Set(['copied']);

test('swd.html: the official mint, official links, safety rules, copy, no network call, 8 languages, phone width', { timeout: 120_000 }, async () => {
  assert.ok(HUB_PAGES.includes('/swd.html'), 'in the sitemap');
  for (const l of Object.keys(SW)) assert.deepEqual(Object.keys(SW[l]).sort(), Object.keys(SW.en).sort(), l);
  assert.match(readFileSync(join(HERE, 'hub.js'), 'utf8'), /href: 'swd\.html', id: 'nav-swd'/, 'linked from the hub menu');
  const site = await serve(build(), { headers: { 'Content-Security-Policy': CSP } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.url.replace(/\/$/, '') });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const offsite = [];
    page.on('request', (r) => { if (!r.url().startsWith(site.url)) offsite.push(r.url()); });
    await page.addInitScript(() => {
      window.__calls = [];
      window.ethereum = { isMetaMask: true, request: async (a) => { window.__calls.push(a); throw new Error('must never be called'); } };
      window.solana = { isPhantom: true, connect: async () => { window.__calls.push('solana.connect'); throw new Error('must never be called'); } };
    });
    await page.goto(`${site.url}swd.html?lang=en`);
    await page.waitForFunction(() => document.querySelector('[data-t="lede"]').textContent.length > 0);
    assert.equal(await page.textContent('h1'), SW.en.title);
    assert.equal((await page.textContent('#mint')).trim(), SWD.mint, 'the page shows the SDK\'s official mint');
    // every link: https (or this site), new tabs without the opener; links that name a mint name only the official one
    const links = await page.$$eval('a[href]', (as) => as.map((a) => ({ href: a.href, target: a.target, rel: a.rel })));
    for (const a of links) {
      const u = new URL(a.href);
      assert.ok(u.protocol === 'https:' || a.href.startsWith(site.url), a.href);
      if (a.target === '_blank') assert.match(a.rel, /noopener/, a.href);
      const mints = a.href.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? [];
      for (const m of mints) assert.equal(m, SWD.mint, `${a.href} names only the official mint`);
    }
    const hrefs = links.map((a) => a.href);
    for (const k of ['site', 'explorer', 'swap', 'neuro', 'audit']) assert.ok(hrefs.includes(new URL(SWD.links[k]).href), `the SDK's ${k} link is on the page`);
    assert.equal(await page.getAttribute('a[data-t="holdLink"]', 'href'), 'airdrop-link.html');
    for (const k of Object.keys(SW.en).filter((k) => !ONLY_IN_JS.has(k))) {
      assert.ok((await page.$$eval(`[data-t="${k}"]`, (els) => els.length)) > 0, `text ${k} is used on the page`);
    }
    assert.ok(await page.isVisible('.safety'), 'the safety rules are shown');
    await page.click('#copy');
    await page.waitForFunction((t) => document.getElementById('copyState').textContent === t, SW.en.copied);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), SWD.mint, 'Copy gives exactly the mint');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
    for (const l of Object.keys(SW)) {
      await page.selectOption('#lang', l);
      assert.equal(await page.textContent('h1'), SW[l].title, l);
      assert.equal(await page.getAttribute('html', 'lang'), l);
      assert.equal(await page.textContent('#copyState'), '', 'the "copied" note is cleared on a language change');
    }
    assert.deepEqual(await page.evaluate(() => window.__calls), [], 'no wallet call');
    assert.deepEqual(offsite, [], 'no request leaves the site');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); site.close(); }
});
