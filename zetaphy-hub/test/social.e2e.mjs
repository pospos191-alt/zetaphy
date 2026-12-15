// Browser test: social.html on a built dist/ with the site's CSP, ZETAPHY mainnet's RPC (and Saphan's other ends)
// mocked. The four kinds of post; live numbers only from what the chain answered (and none when it does not answer);
// the picture drawn (not blank) and downloadable; share links carrying the text; the X counter; your own edits kept;
// 8 languages; 390 px with no sideways scroll; and the Social tab in the hub (its frame, the hub look).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NETWORKS } from '../network.js';
import { UI, POST } from '../social-i18n.js';
import { HUB_PAGES } from '../seo.mjs';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH || undefined;
const NET = NETWORKS.mainnet;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const HEIGHT = 1234567;

test('social.html: four kinds of post, live numbers from the chain only, picture, share, edits kept, 8 languages, the hub tab', { timeout: 240_000 }, async () => {
  assert.ok(HUB_PAGES.includes('/social.html'), 'in the sitemap');
  const dist = build();
  const site = await serve(dist, { headers: { 'Content-Security-Policy': CSP } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    const go = async ({ answer = true, path = 'social.html?lang=en', width = 1280 } = {}) => {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy/.test(m.text())) errors.push(m.text()); });
      const asked = [];
      // every https host but this site: ZETAPHY's RPC and CometBFT, and the RPCs of Saphan's other ends
      await page.route((u) => u.protocol === 'https:', async (route) => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, GET' } });
        asked.push(req.url());
        if (!answer) return route.abort();
        const hdr = { 'access-control-allow-origin': '*' };
        if (req.url().startsWith(`${NET.comet}/validators`)) return route.fulfill({ status: 200, contentType: 'application/json', headers: hdr, body: JSON.stringify({ result: { total: '1', validators: [{}] } }) });
        const b = JSON.parse(req.postData() ?? '{}');
        let result = null;
        if (b.method === 'eth_getBlockByNumber') {
          const n = b.params[0] === 'latest' ? HEIGHT : Number(BigInt(b.params[0]));
          result = { number: `0x${n.toString(16)}`, timestamp: `0x${(1_800_000_000 + n * 5).toString(16)}` };
        } else if (b.method === 'eth_call') result = `0x${'0'.repeat(64)}`; // paused() = false
        return route.fulfill({ status: 200, contentType: 'application/json', headers: hdr, body: JSON.stringify({ jsonrpc: '2.0', id: b.id, result }) });
      });
      await page.goto(`${site.url}${path}`);
      return { ctx, page, errors, asked };
    };
    const val = (page, id) => page.$eval(`#${id}`, (e) => e.value);

    {
      const { ctx, page, errors, asked } = await go();
      await page.waitForFunction(() => document.getElementById('text').value.length > 0);
      // one capability (the default): its status and the honest line; then the live numbers arrive
      await page.click('#kinds [data-kind="live"]');
      await page.waitForFunction((h) => document.getElementById('text').value.includes(`Block ${h.toLocaleString('en-US')}`), HEIGHT);
      let t = await val(page, 'text');
      assert.match(t, /1 validator\b/);
      assert.match(t, /5\.0 s per block/);
      assert.match(t, /Saphan: ZTPHY ↔ BNB Chain \/ Base open/);
      assert.ok(t.includes(POST.en.honest));
      assert.ok(asked.some((u) => u.startsWith(`${NET.comet}/validators`)) && asked.some((u) => u.startsWith(NET.rpc)));
      // one system
      await page.click('#kinds [data-kind="group"]');
      await page.selectOption('#group', 'crosschain');
      t = await val(page, 'text');
      assert.match(t, /^Cross-chain\n/);
      assert.match(t, /#CrossChain/);
      // all systems
      await page.click('#kinds [data-kind="all"]');
      assert.match(await val(page, 'text'), /^Everything you can do on ZETAPHY/);
      // one capability: Saphan's ZTPHY mode, with its live state
      await page.click('#kinds [data-kind="item"]');
      await page.selectOption('#group', 'crosschain');
      await page.selectOption('#item', 'saphan.ztphy');
      t = await val(page, 'text');
      assert.match(t, /^Saphan · ZTPHY ↔ BNB \/ Base\n✅ Live on ZETAPHY mainnet/);
      assert.match(t, /https:\/\/app\.sawasdeecoin\.com\/\?tab=saphan/);
      // X: fits and the counter says so
      await page.selectOption('#platform', 'x');
      assert.match(await page.textContent('#count'), /^\d+ \/ 280 characters$/);
      assert.equal(await page.$eval('#count', (e) => e.classList.contains('bad')), false);
      // the picture is drawn (not one flat colour) at the chosen size
      const px = await page.$eval('#card', (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const s = new Set(); for (let i = 0; i < d.length; i += 4 * 997) s.add(d[i] * 65536 + d[i + 1] * 256 + d[i + 2]); return { w: c.width, h: c.height, colours: s.size }; });
      assert.deepEqual([px.w, px.h], [1200, 675]);
      assert.ok(px.colours > 20, `drawn: ${px.colours} colours`);
      await page.click('#aspects [data-aspect="square"]');
      assert.deepEqual(await page.$eval('#card', (c) => [c.width, c.height]), [1080, 1080]);
      // your own edits stay (and the share links carry them) until "write again"
      await page.fill('#text', 'My own words #ZETAPHY https://app.sawasdeecoin.com/?tab=saphan');
      assert.ok((await page.$eval('#nets a[data-net="x"]', (a) => decodeURIComponent(new URL(a.href).searchParams.get('text')))).startsWith('My own words'));
      await page.click('#regen');
      await page.waitForFunction(() => document.getElementById('text').value.startsWith('Saphan'));
      // download the picture
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
      assert.match(dl.suggestedFilename(), /^zetaphy-item-saphan-ztphy-square\.png$/);
      // copy
      await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.url });
      await page.click('#copy');
      await page.waitForFunction(() => /Copied/.test(document.getElementById('shareState').textContent));
      // the post's language (Thai) apart from the page's
      await page.selectOption('#postLang', 'th');
      assert.match(await val(page, 'text'), /ใช้งานได้แล้วบน ZETAPHY mainnet/);
      // 8 languages of the page
      for (const l of Object.keys(UI)) {
        await page.selectOption('#lang', l);
        assert.equal(await page.textContent('h1'), UI[l].title, l);
        assert.equal(await page.textContent('[data-t="step3"]'), UI[l].step3, l);
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }

    {
      // the chain does not answer: no live numbers, and the page says so
      const { ctx, page, errors } = await go({ answer: false });
      await page.waitForFunction(() => document.getElementById('liveState').textContent.length > 0);
      assert.equal(await page.textContent('#liveState'), UI.en.noLive);
      await page.click('#kinds [data-kind="live"]');
      assert.doesNotMatch(await val(page, 'text'), /⛓️|🖥️|per block|systems open/, 'no live number when the chain did not answer');
      assert.deepEqual(errors, []);
      await ctx.close();
    }

    {
      // a phone: one column, nothing wider than the screen
      const { ctx, page, errors } = await go({ width: 390, path: 'social.html?lang=th' });
      await page.waitForFunction(() => document.getElementById('text').value.length > 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      assert.deepEqual(errors, []);
      await ctx.close();
    }

    {
      // the hub's Social tab: the page in a frame with the hub look (its own title and language picker hidden)
      const { ctx, page, errors } = await go({ path: '?tab=social' });
      await page.waitForFunction(() => [...document.querySelectorAll('#frames iframe')].some((f) => !f.hidden && f.getAttribute('src') === 'social.html' && f.style.visibility !== 'hidden'));
      const fr = page.frames().find((f) => f.url().endsWith('/social.html'));
      await fr.waitForFunction(() => document.documentElement.classList.contains('hub-embed') && document.documentElement.dataset.app === 'social');
      assert.equal(await fr.$eval('h1', (h) => getComputedStyle(h).display), 'none');
      assert.equal(await fr.$eval('#lang', (h) => getComputedStyle(h).display), 'none');
      assert.ok(await page.$('.tab[data-tab="social"]'));
      assert.deepEqual(errors.filter((e) => !/sslip|rpc\.sawasdeecoin/.test(e)), []);
      await ctx.close();
    }
  } finally {
    await browser.close();
    site.close();
  }
});
