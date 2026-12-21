// Browser test: the Social Post Studio (social.html) on a built dist/ with the site's CSP. ZETAPHY mainnet's RPC,
// CometBFT, the gov REST, Saphan's other ends, Telegram's Bot API and a Discord webhook are all mocked.
//   Create post: a capability's post and picture, live numbers only from the chain, the X counter, edits saved,
//     "choices changed" and "rewrite as chosen", a live value {{height}} filled when it goes out, download
//   Channels: a bad token refused, Telegram and Discord connected (kept in this browser only)
//   Post now: Telegram gets the picture with the text, Discord the text and the picture, X becomes a "ready" share link
//   Schedule and Automations: the clock runs them (a scheduled post, an hourly automation that posts by itself)
//   News & events: a passed proposal and the updates, "write about" a proposal
//   My posts: the states; no answer from the chain; 8 languages; a phone; the hub's Social tab
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NETWORKS } from '../network.js';
import { POST } from '../social-i18n.js';
import { UI } from '../social-ui.js';
import { HUB_PAGES } from '../seo.mjs';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH || undefined;
const NET = NETWORKS.mainnet;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const HEIGHT = 1234567;
// a stand-in token, built here so it is not a token-shaped string in the repo
const TG_TOKEN = ['123456789', 'TEST' + 'x'.repeat(31)].join(':');
const HOOK = 'https://discord.com/api/webhooks/1234567/abcDEF_9';

test('social.html: the SWD-style studio — create, channels, post, schedule, automations, news, my posts, 8 languages, the hub tab', { timeout: 300_000 }, async () => {
  assert.ok(HUB_PAGES.includes('/social.html'), 'in the sitemap');
  const dist = build();
  const site = await serve(dist, { headers: { 'Content-Security-Policy': CSP } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    const go = async ({ answer = true, path = 'social.html?lang=en', width = 1440, clock = false } = {}) => {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
      const page = await ctx.newPage();
      if (clock) await page.clock.install();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy/.test(m.text())) errors.push(m.text()); });
      const asked = [];
      const sent = { telegram: [], discord: [] };
      await page.route((u) => u.protocol === 'https:', async (route) => {
        const req = route.request();
        const hdr = { 'access-control-allow-origin': '*' };
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...hdr, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, GET' } });
        const url = req.url();
        asked.push(url);
        if (!answer && !/telegram|discord/.test(url)) return route.abort();
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: hdr, body: JSON.stringify(body) });
        if (url.startsWith('https://api.telegram.org/')) {
          const method = url.split('/').pop();
          const body = req.postDataBuffer()?.toString('utf8') ?? '';
          if (!url.includes(TG_TOKEN)) return json({ ok: false, description: 'Unauthorized' }, 401);
          if (method === 'getChat') return json({ ok: true, result: { id: -100, title: 'ZETAPHY News' } });
          sent.telegram.push({ method, body });
          return json({ ok: true, result: { message_id: sent.telegram.length } });
        }
        if (url.startsWith(HOOK)) {
          if (req.method() === 'GET') return json({ id: '1234567', name: 'zetaphy-news' });
          sent.discord.push(req.postDataBuffer()?.toString('utf8') ?? '');
          return json({ id: 'm1' });
        }
        if (url.startsWith(`${NET.comet}/validators`)) return json({ result: { total: '1', validators: [{}] } });
        if (url.startsWith(`${NET.rest}/cosmos/gov/v1/proposals`)) {
          return json({ proposals: [{ id: '13', status: 'PROPOSAL_STATUS_PASSED', title: 'Open the Saphan routes', voting_end_time: '2026-12-15T08:00:00Z' }] });
        }
        const b = JSON.parse(req.postData() ?? '{}');
        let result = null;
        if (b.method === 'eth_getBlockByNumber') {
          const n = b.params[0] === 'latest' ? HEIGHT : Number(BigInt(b.params[0]));
          result = { number: `0x${n.toString(16)}`, timestamp: `0x${(1_800_000_000 + n * 5).toString(16)}` };
        } else if (b.method === 'eth_call') result = `0x${'0'.repeat(64)}`; // paused() = false
        return json({ jsonrpc: '2.0', id: b.id, result });
      });
      await page.goto(`${site.url}${path}`);
      return { ctx, page, errors, asked, sent };
    };
    const val = (page, id) => page.$eval(`#${id}`, (e) => e.value);
    const clickable = async (page, sel) => page.$eval(sel, (b) => b.getAttribute('aria-disabled') !== 'true');

    {
      const { ctx, page, errors, asked, sent } = await go({ clock: true });
      await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.url });
      // five views, Create post first; nothing made yet: the edit card says what to do, posting is locked and says why
      assert.deepEqual(await page.$$eval('#tabs button', (b) => b.map((x) => x.dataset.view)), ['create', 'news', 'auto', 'channels', 'posts']);
      assert.equal(await page.getAttribute('#tabs [data-view="create"]', 'aria-selected'), 'true');
      assert.equal(await page.isVisible('#empty'), true);
      assert.equal(await clickable(page, '#postNow'), false);
      assert.equal(await page.getAttribute('#postNow', 'title'), UI.en.whyPost);
      await page.waitForFunction(() => document.getElementById('liveState').textContent === '');
      assert.ok(asked.some((u) => u.startsWith(`${NET.comet}/validators`)) && asked.some((u) => u.startsWith(NET.rpc)));

      // 1 · what → Create post: Saphan's ZTPHY mode, its live state, the honest line
      await page.selectOption('#group', 'crosschain');
      await page.selectOption('#item', 'saphan.ztphy');
      await page.click('#make');
      await page.waitForSelector('#editor:not([hidden])');
      const t = await val(page, 'text');
      assert.match(t, /^Saphan · ZTPHY ↔ BNB \/ Base\n✅ Live on ZETAPHY mainnet/);
      assert.match(t, /Saphan: ZTPHY ↔ BNB Chain \/ Base open/);
      assert.ok(t.includes(POST.en.honest));
      assert.match(t, /https:\/\/app\.sawasdeecoin\.com\/\?tab=saphan/);
      assert.equal(await val(page, 'headline'), 'Saphan · ZTPHY ↔ BNB / Base');
      // the picture is drawn (not one flat colour), at the chosen size
      const px = await page.$eval('#card', (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const s = new Set(); for (let i = 0; i < d.length; i += 4 * 997) s.add(d[i] * 65536 + d[i + 1] * 256 + d[i + 2]); return { w: c.width, h: c.height, colours: s.size }; });
      assert.deepEqual([px.w, px.h], [1200, 675]);
      assert.ok(px.colours > 20, `drawn: ${px.colours} colours`);
      await page.click('#aspects [data-aspect="square"]');
      assert.deepEqual(await page.$eval('#card', (c) => [c.width, c.height]), [1080, 1080]);
      // text only: no picture
      await page.click('#formats [data-format="text"]');
      assert.equal(await page.isVisible('#picBox'), false);
      await page.click('#formats [data-format="image"]');
      // X: the counter
      await page.selectOption('#platform', 'x');
      assert.match(await page.textContent('#count'), /^X \d+ \/ 280$/);
      // choices changed after the post was made: it says so, and "rewrite as chosen" writes it again (Thai)
      await page.selectOption('#postLang', 'th');
      assert.equal(await page.isVisible('#sync'), true);
      assert.equal(await page.$eval('#rewrite', (b) => b.classList.contains('hot')), true);
      await page.click('#rewrite');
      assert.match(await val(page, 'text'), /ใช้งานได้แล้วบน ZETAPHY mainnet/);
      assert.equal(await page.isVisible('#sync'), false);
      await page.selectOption('#postLang', 'en');
      await page.selectOption('#platform', 'general');
      await page.click('#rewrite');
      // own words with a live value, saved; the value is filled when the text goes out
      await page.fill('#text', 'ZETAPHY at block {{height}} #ZETAPHY https://app.sawasdeecoin.com/?tab=saphan');
      await page.click('#save');
      await page.click('#copyText');
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `ZETAPHY at block ${HEIGHT.toLocaleString('en-US')} #ZETAPHY https://app.sawasdeecoin.com/?tab=saphan`);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
      assert.equal(dl.suggestedFilename(), 'zetaphy-item-saphan-ztphy-square.png');

      // Channels: Telegram and Discord are "+" until connected; a bad token is refused
      assert.equal(await page.$eval('#chans [data-chan="telegram"]', (e) => e.tagName), 'BUTTON');
      await page.click('#chans [data-chan="telegram"]');
      assert.equal(await page.isVisible('#v-channels'), true);
      await page.fill('#tgToken', '123:abc'); await page.fill('#tgChat', '@zetaphy_news');
      await page.click('#tgConnect');
      assert.equal(await page.textContent('#tgMsg'), UI.en.badTg);
      await page.fill('#tgToken', TG_TOKEN);
      await page.click('#tgConnect');
      await page.waitForFunction(() => document.getElementById('tgState').textContent === '✓ ZETAPHY News');
      await page.fill('#dcHook', HOOK);
      await page.click('#dcConnect');
      await page.waitForFunction(() => document.getElementById('dcState').textContent === '✓ zetaphy-news');
      // the keys stay in this browser
      const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('zetaphy-hub:social:channels')));
      assert.equal(kept.telegram.token, TG_TOKEN);
      assert.equal(kept.discord.hook, HOOK);

      // Post now: Telegram (picture + caption with the live value filled in), Discord, and X as a share link
      await page.click('#tabs [data-view="create"]');
      for (const c of ['telegram', 'discord']) await page.check(`#chans input[data-chan="${c}"]`);
      assert.equal(await page.isChecked('#chans input[data-chan="x"]'), true, 'X is on by default');
      // X opens its share page from the click itself (a tab opened after an await would be blocked)
      await ctx.route(/^https:\/\/x\.com\//, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>x</p>' }));
      const xTab = ctx.waitForEvent('page');
      await page.click('#postNow');
      const xPage = await xTab;
      assert.ok(decodeURIComponent(new URL(xPage.url()).searchParams.get('text')).startsWith('ZETAPHY at block 1,234,567'), 'X opened with the post text');
      await xPage.close();
      await page.waitForFunction(() => document.querySelectorAll('#results .r-ok').length === 2);
      assert.equal(await page.textContent('#msg'), UI.en.openedNote.replace('{p}', 'X'));
      assert.equal(sent.telegram.length, 1);
      assert.equal(sent.telegram[0].method, 'sendPhoto');
      assert.ok(sent.telegram[0].body.includes(`ZETAPHY at block ${HEIGHT.toLocaleString('en-US')}`), 'the caption, with {{height}} filled');
      assert.ok(sent.telegram[0].body.includes('image/png'), 'the picture');
      assert.equal(sent.discord.length, 1);
      assert.ok(sent.discord[0].includes('"content":"ZETAPHY at block 1,234,567'));
      const xLink = await page.getAttribute('#results a[data-net="x"]', 'href');
      assert.ok(decodeURIComponent(new URL(xLink).searchParams.get('text')).startsWith('ZETAPHY at block 1,234,567'));
      // My posts: X was opened, so nothing waits for review (the link stays to open it again)
      assert.equal(await page.textContent('#reviewCount'), '0');

      // Schedule: a time in the past is refused (says why); in two minutes it goes out by itself
      await page.fill('#at', '2020-01-01T10:00');
      assert.equal(await page.getAttribute('#schedule', 'title'), UI.en.whyAt);
      const soon = await page.evaluate(() => { const d = new Date(Date.now() + 120_000); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); });
      await page.fill('#at', soon);
      await page.uncheck('#chans input[data-chan="discord"]');
      await page.click('#schedule');
      assert.equal(await page.isVisible('#schedInfo'), true);
      await page.clock.fastForward('03:30');
      await page.waitForFunction(() => document.getElementById('schedInfo').hidden);
      assert.equal(sent.telegram.length, 2, 'the scheduled post went to Telegram');
      assert.equal(sent.discord.length, 1, 'not to Discord (unticked)');

      // Automations: every hour, posted by itself to Telegram
      await page.click('#tabs [data-view="auto"]');
      assert.match(await page.textContent('#autoUses'), /Saphan · ZTPHY ↔ BNB \/ Base/);
      await page.click('#everyList [data-min="60"]');
      await page.click('#autoMode [data-mode="auto"]');
      assert.equal(await page.getAttribute('#autoStart', 'title'), UI.en.whyAutoChan, 'a channel first');
      await page.check('#autoChans input[data-chan="telegram"]');
      await page.click('#autoStart');
      await page.waitForSelector('#autoList [data-auto]');
      assert.match(await page.textContent('#autoList [data-auto] .t2'), /Every 1 h · Post by itself: Telegram/);
      await page.clock.fastForward('01:01:00');
      await page.waitForFunction(() => /Last/.test(document.querySelector('#autoList [data-auto]').textContent));
      assert.equal(sent.telegram.length, 3, 'the automation posted');
      // an every-3-hours draft automation makes a post to review
      await page.click('#everyList [data-min="180"]');
      await page.click('#autoMode [data-mode="draft"]');
      await page.click('#autoStart');
      await page.clock.fastForward('03:01:00');
      await page.click('#tabs [data-view="posts"]');
      await page.waitForSelector('#pfilter [data-filter="review"]');
      // the toggle pauses one
      await page.click('#tabs [data-view="auto"]');
      await page.click('#autoList [data-auto] .toggle');
      assert.equal(await page.textContent('#autoList [data-auto] .toggle'), UI.en.off);

      // News & events: the passed proposal and the updates; "write about" it
      await page.click('#tabs [data-view="news"]');
      await page.waitForSelector('#evList [data-ev="proposal"]');
      assert.match(await page.textContent('#evList [data-ev="proposal"]'), /Proposal #13 passed: Open the Saphan routes/);
      assert.match(await page.textContent('#evList'), /ZETAPHY mainnet passed block 1,200,000/);
      assert.ok(await page.$('#upList [data-up="saphan-open"]'));
      await page.click('#evList [data-ev="proposal"] .wbtn');
      assert.equal(await page.isVisible('#v-create'), true);
      assert.equal(await page.textContent('#aboutText'), 'Proposal #13 passed: Open the Saphan routes');
      await page.click('#make');
      assert.match(await val(page, 'text'), /^Proposal #13 passed: Open the Saphan routes\n📰 ZETAPHY update/);
      assert.match(await val(page, 'text'), /#Staking #DAO/);

      // My posts: every post with its state; open one in Create post
      await page.click('#tabs [data-view="posts"]');
      const n = await page.$$eval('#postGrid .pcard', (c) => c.length);
      assert.ok(n >= 4, `${n} posts`);
      assert.ok(await page.$('#pfilter [data-filter="done"]'));
      await page.click('#postGrid .pcard:last-child .wbtn');
      assert.equal(await page.isVisible('#v-create'), true);
      // 8 languages of the page
      for (const l of Object.keys(UI)) {
        await page.selectOption('#lang', l);
        assert.equal(await page.textContent('h1'), UI[l].title, l);
        assert.equal(await page.textContent('#tabs [data-view="news"]'), UI[l].tNews, l);
        assert.equal(await page.textContent('#make'), UI[l].make, l);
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
      await page.click('#make');
      assert.doesNotMatch(await val(page, 'text'), /⛓️|🖥️|per block|systems open/, 'no live number when the chain did not answer');
      assert.deepEqual(errors, []);
      await ctx.close();
    }

    {
      // a phone: one column, what → edit → where, nothing wider than the screen
      const { ctx, page, errors } = await go({ width: 390, path: 'social.html?lang=th' });
      await page.click('#make');
      await page.waitForSelector('#editor:not([hidden])');
      const tops = await page.$$eval('#what, #edit, #where', (s) => s.map((x) => x.getBoundingClientRect().top));
      assert.ok(tops[0] < tops[1] && tops[1] < tops[2], `order ${tops}`);
      for (const v of ['create', 'news', 'auto', 'channels', 'posts']) {
        await page.click(`#tabs [data-view="${v}"]`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, v);
      }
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
      assert.equal(await fr.isVisible('#tabs'), true);
      assert.ok(await page.$('.tab[data-tab="social"]'));
      assert.deepEqual(errors.filter((e) => !/sslip|rpc\.sawasdeecoin/.test(e)), []);
      await ctx.close();
    }
  } finally {
    await browser.close();
    site.close();
  }
});
