// Browser test for web/badge.html: a project gets its badge's HTML and Markdown only for a report this site
// published (same-origin summary.json); no report -> the live check link; a bad address -> refused before any
// request; the snippets name exactly the report page and badge; 9 languages; no request leaves the site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { BT } from '../web/badge-i18n.js';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', 'web');
const A = '0x' + 'ab'.repeat(20);
const B = '0x' + 'cd'.repeat(20);
const C = '0x' + 'ef'.repeat(20);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

async function launch() {
  try { return await chromium.launch({ headless: true }); } catch {
    return chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium' });
  }
}

test('badge.html: published report -> snippets; none -> live link; bad input refused; 9 languages; same origin only', { timeout: 120_000 }, async () => {
  const asked = [];
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    asked.push(u.pathname);
    if (u.pathname === `/reports/bsc/${A}/summary.json`) return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ chain: 'bsc', address: A, level: 'low', symbol: 'TKN' }));
    // a summary that names another token: the page must not trust it
    if (u.pathname === `/reports/bsc/${C}/summary.json`) return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ chain: 'bsc', address: A, level: 'info' }));
    if (u.pathname === `/reports/bsc/${A}/badge.svg`) return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end('<svg xmlns="http://www.w3.org/2000/svg" width="190" height="20"></svg>');
    const f = join(WEB, u.pathname.replace(/^\/web\//, '/'));
    if (u.pathname.startsWith('/web/') && existsSync(f)) return res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
    res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await launch();
  try {
    for (const l of Object.keys(BT)) assert.deepEqual(Object.keys(BT[l]).sort(), Object.keys(BT.en).sort(), l);
    assert.equal(Object.keys(BT).length, 9);
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    const page = await ctx.newPage();
    const errors = []; const offsite = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) offsite.push(r.url()); });
    await page.goto(`${base}/web/badge.html?lang=en`);
    assert.equal(await page.textContent('[data-t="title"]'), BT.en.title);

    // a bad address: refused, nothing fetched
    const before = asked.length;
    await page.fill('#address', '0x1234');
    await page.click('#get');
    assert.equal(await page.textContent('#state'), BT.en.bad);
    assert.equal(asked.slice(before).filter((p) => p.startsWith('/reports/')).length, 0);

    // no published report: the live-check link, no snippets
    await page.selectOption('#chain', 'bsc');
    await page.fill('#address', B);
    await page.click('#get');
    await page.waitForSelector('#state a');
    assert.equal(await page.getAttribute('#state a', 'href'), `./?chain=bsc&address=${B}`);
    assert.equal(await page.isHidden('#out'), true);

    // a published report: the snippets name exactly its page and badge
    await page.fill('#address', A.toUpperCase().replace('0X', '0x'));
    await page.click('#get');
    await page.waitForSelector('#out:not([hidden])');
    const page_ = `https://neuro.sawasdeecoin.com/reports/bsc/${A}/`;
    const img = `https://neuro.sawasdeecoin.com/reports/bsc/${A}/badge.svg`;
    assert.equal(await page.textContent('#html'), `<a href="${page_}"><img src="${img}" alt="Neuro check: low" width="190" height="20"></a>`);
    assert.equal(await page.textContent('#md'), `[![Neuro check: low](${img})](${page_})`);
    assert.equal(await page.getAttribute('#previewLink', 'href'), page_);
    await page.click('button.copy[data-for="md"]');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `[![Neuro check: low](${img})](${page_})`);
    // a summary for another token is not trusted: no snippets
    await page.fill('#address', C);
    await page.click('#get');
    await page.waitForSelector('#state a');
    assert.equal(await page.isHidden('#out'), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
    for (const l of Object.keys(BT)) {
      await page.selectOption('#lang', l);
      assert.equal(await page.textContent('[data-t="title"]'), BT[l].title, l);
      assert.equal(await page.getAttribute('html', 'lang'), l);
    }
    assert.deepEqual(offsite, [], 'no request leaves the site');
    assert.deepEqual(errors, []);
    // linked from the main page
    assert.match(readFileSync(join(WEB, 'index.html'), 'utf8'), /id="badge-link" href="\.\/badge\.html"/);
  } finally { await browser.close(); server.close(); }
});
