// Browser test: inside the hub every tab uses the whole width (embed.css). At 1920 px the app in a tab's frame has no
// centred column with empty sides, and the one-column apps (wallet, airdrop, offline transfers, Saphan) put their
// cards side by side so a tab fits on fewer screens. At 390 px they stay one column. Nothing reaches past the edge,
// also with a wide font (a post-page checkbox label that did not wrap did, on CI's fonts). Before the change the wallet,
// the airdrop, Saphan and offline transfers were a 640 px column in the middle of a 1700 px tab.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';

// the built dist/ (npm run test:e2e builds it first), as layout.e2e.mjs: not build() here, which renames dist/ away for a
// moment and can make another test's frame miss embed.css
const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const exe = process.env.CHROMIUM_PATH || undefined;
const FRAMED = { wallet: 'wallet/', saphan: 'saphan-bridge.html', offline: 'offline-transfers.html', drop: 'airdrop-service.html', nft: 'nft/', explorer: 'explorer/', neuro: 'neuro/web/', social: 'social.html' };
const GRID = ['wallet', 'saphan', 'offline', 'drop'];

async function frameOf(page, src) {
  await page.waitForFunction((s) => [...document.querySelectorAll('#frames iframe')].some((f) => !f.hidden && f.getAttribute('src') === s && f.style.visibility !== 'hidden'), src);
  const h = await page.$(`#frames iframe[src="${src}"]`);
  const f = await h.contentFrame();
  await f.waitForSelector('html.hub-embed');
  await f.waitForFunction(() => [...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href.endsWith('/embed.css') && l.sheet));
  return f;
}

test('every tab uses the whole width inside the hub; one-column apps become a grid on a wide screen, not on a phone', { timeout: 180_000 }, async () => {
  const site = await serve(DIST);
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    for (const width of [1920, 390]) {
      const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 1080 } });
      await ctx.route((u) => !u.href.startsWith(site.url), (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' }));
      await ctx.routeWebSocket(/.*/, (ws) => ws.close());
      const page = await ctx.newPage();
      for (const [tab, src] of Object.entries(FRAMED)) {
        await page.goto(`${site.url}?tab=${tab}`);
        const f = await frameOf(page, src);
        const r = await f.evaluate(() => {
          const m = document.querySelector('main'); const rc = m.getBoundingClientRect();
          return { W: document.documentElement.clientWidth, w: rc.width, cols: getComputedStyle(m).gridTemplateColumns.split(' ').filter(Boolean).length, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, wide: [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 4).map((e) => `${e.tagName}#${e.id}.${e.className} ${Math.round(e.getBoundingClientRect().left)}-${Math.round(e.getBoundingClientRect().right)}`).join(' | ') };
        });
        assert.ok(r.w >= r.W - 2, `${tab} at ${width}: main ${r.w} of ${r.W}`);
        assert.equal(r.sideways, false, `${tab} at ${width}: no sideways scroll (${r.wide})`);
        if (width >= 1000) {
          // with no empty sides, a card's content that does not wrap reaches the page's edge: a wide font (as on a machine
          // without the page's fonts) must still not push anything past it
          const wide = await f.evaluate(() => {
            const s = document.createElement('style'); s.id = 'wide-font';
            s.textContent = '* { font-family: "DejaVu Sans Mono", monospace !important; letter-spacing: .12em !important; }';
            document.head.append(s);
            const W = document.documentElement.clientWidth;
            const out = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > W + 1).slice(0, 4).map((e) => `${e.tagName}#${e.id}.${e.className}`);
            s.remove();
            return out.join(' | ');
          });
          assert.equal(wide, '', `${tab} at ${width} with a wide font: nothing past the edge`);
        }
        if (GRID.includes(tab)) {
          if (width >= 1000) assert.ok(r.cols >= 3, `${tab} at ${width}: cards side by side (${r.cols} columns)`);
          else assert.ok(r.cols <= 1, `${tab} at ${width}: one column on a phone (${r.cols})`);
        }
      }
      await ctx.close();
    }
  } finally { await browser.close(); site.close(); }
});
