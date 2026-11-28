// Search engines: "What is ZETAPHY?" pages, robots.txt, sitemap.xml, IndexNow key, share tags (seo.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.mjs';
import { ABOUT } from '../about-content.mjs';
import { LANG_CODES } from '../i18n.js';
import { NET_TEXT } from '../network.js';
import { ORIGIN, SITES, INDEXNOW_KEY, ITEM_ICONS, aboutPath, aboutPage, siteSeoFiles, allUrls, reportUrls, REPORT_LANGS } from '../seo.mjs';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(HERE, '..');

test('"What is ZETAPHY?" in all 8 languages, with the same sections and items as English', () => {
  assert.deepEqual(Object.keys(ABOUT).sort(), [...LANG_CODES].sort());
  const shape = (c) => c.sections.map((s) => [Boolean(s.p), s.items?.length ?? 0, Boolean(s.note)]);
  for (const l of LANG_CODES) {
    const c = ABOUT[l];
    for (const k of ['title', 'description', 'h1', 'lead', 'open', 'check', 'langs', 'notice']) assert.ok(c[k]?.trim(), `${l}.${k}`);
    assert.deepEqual(shape(c), shape(ABOUT.en), l);
    c.sections.forEach((s, n) => assert.equal(s.items?.length ?? 0, ITEM_ICONS[n]?.length ?? 0, `${l}: one icon per card in section ${n}`));
    assert.equal(c.flow.steps.length, 4, `${l}: Neuro's four steps`);
    for (const k of ['label', 'tx', 'cert', 'sig']) assert.ok(c.block[k]?.trim(), `${l}.block.${k}`);
    assert.ok(c.description.length <= 200, `${l}: description fits a search result`);
    assert.doesNotMatch(JSON.stringify(c), /SAWASDEE COIN|guarantee|profit/i, l);
  }
});

test('about pages: static, canonical, every language linked, structured data parses', () => {
  for (const l of LANG_CODES) {
    const html = aboutPage(l);
    assert.match(html, new RegExp(`<html lang="${l}">`));
    assert.ok(html.includes(`<link rel="canonical" href="${ORIGIN.hub}${aboutPath(l)}">`), l);
    for (const m of [...LANG_CODES, 'x-default']) assert.match(html, new RegExp(`hreflang="${m}" href="https://`), `${l} -> ${m}`);
    // one script element, the JSON-LD data block (split on its fixed start and end; no HTML parsing by regex)
    assert.equal(html.split('<script').length, 2, 'no script but the JSON-LD block');
    const open = '<script type="application/ld+json">';
    assert.ok(html.includes(open));
    const data = JSON.parse(html.split(open)[1].split('</script>')[0]);
    assert.ok(data['@graph'].some((n) => n['@type'] === 'SoftwareApplication' && n.offers.price === '0'));
    assert.doesNotMatch(html, /\sstyle="|\son[a-z]+="/, 'nothing the hub CSP would block');
    assert.ok(html.includes(ABOUT[l].notice), 'the mainnet / testnet notice');
  }
});

test('the site describes mainnet, the only network (the testnet was shut down on 2026-11-14), never "(testnet)"; the footer carries mainnet\'s risk sentence', () => {
  for (const l of LANG_CODES) {
    const c = ABOUT[l];
    assert.doesNotMatch(c.description, /[(（](testnet|测试网|тестовая сеть|테스트넷|テストネット)[)）]/i, `${l}: description`);
    assert.match(c.description, /mainnet|主网|мейннет|메인넷|メインネット/i, `${l}: description names mainnet`);
    assert.doesNotMatch(c.description, /testnet|测试网|тестнет|테스트넷|テストネット/i, `${l}: no testnet to practise on in the description`);
    assert.match(c.lead, /(testnet|测试网|тестнет|테스트넷|テストネット).*2026-11-14/i, `${l}: the lead says the testnet was shut down`);
    assert.ok(c.sections[0].p.includes('3659') && c.sections[0].p.includes('77390') && c.sections[0].p.includes('2026-11-14'), `${l}: mainnet's chain id, the old testnet's and its shutdown date`);
    assert.match(c.notice, /2026-11-14/, `${l}: the notice says the testnet was shut down`);
    assert.doesNotMatch(JSON.stringify(c), /one switch away|一键即可切换|한 번에 전환|ワンクリックで切り替え|в одном переключении|chỉ cách một lần chuyển|a un clic|ในคลิกเดียว/, `${l}: no switch to the testnet`);
    assert.ok(c.notice.includes(NET_TEXT[l].risk.slice(0, 40)), `${l}: the mainnet notice's own risk sentence`);
  }
  const html = readFileSync(join(HERE, 'index.html'), 'utf8');
  for (const m of ['<title>', '<meta name="description"', '<meta property="og:title"', '<meta property="og:description"']) {
    const line = html.split('\n').find((x) => x.includes(m));
    assert.ok(line && !/\(testnet\)/i.test(line) && /mainnet/i.test(line), `index.html ${m}: ${line}`);
  }
});

test('hub dist/: about pages, robots.txt, sitemap.xml, IndexNow key, share image; app copies carry none of these', () => {
  const out = build();
  for (const l of LANG_CODES) assert.ok(existsSync(join(out, aboutPath(l).slice(1).replace(/\/$/, '/index.html'))), l);
  for (const f of ['about/about.css', 'og.png']) assert.ok(existsSync(join(out, f)), f);
  assert.equal(readFileSync(join(out, 'robots.txt'), 'utf8'), `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN.hub}/sitemap.xml\n`);
  assert.equal(readFileSync(join(out, `${INDEXNOW_KEY}.txt`), 'utf8'), INDEXNOW_KEY);
  const sm = readFileSync(join(out, 'sitemap.xml'), 'utf8');
  for (const u of allUrls().hub) assert.ok(sm.includes(`<loc>${u}</loc>`), u);
  for (const p of ['wallet/robots.txt', 'swap/sitemap.xml', `explorer/${INDEXNOW_KEY}.txt`]) assert.ok(!existsSync(join(out, p)), `not in the hub: ${p}`);
});

test('the other sites: committed robots.txt, sitemap.xml and key match seo.mjs (node seo.mjs --write)', () => {
  for (const [p, c] of Object.entries(siteSeoFiles())) assert.equal(readFileSync(join(ROOT, p), 'utf8'), c, p);
});

test('every home page: description, canonical on its own domain, share card with an image that exists', () => {
  const pages = { hub: ['zetaphy-hub', '/', 'og.png'], neuro: ['zetaphy-neuro', '/web/', 'web/og.png'], ...Object.fromEntries(['swap', 'wallet', 'nft', 'explorer'].map((k) => [k, [SITES[k].dir, '/', 'og.png']])) };
  for (const [k, [dir, path, img]] of Object.entries(pages)) {
    const html = readFileSync(join(ROOT, dir, path === '/web/' ? 'web/index.html' : 'index.html'), 'utf8');
    assert.equal(html.match(/<meta name="description"/g)?.length, 1, `${k}: one description`);
    assert.ok(html.includes(`<link rel="canonical" href="${ORIGIN[k]}${path}">`), `${k}: canonical`);
    assert.ok(html.includes(`<meta property="og:image" content="${ORIGIN[k]}/${img}">`), `${k}: og:image`);
    assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), k);
    assert.ok(existsSync(join(ROOT, dir, img)), `${k}: ${img}`);
  }
});

test('logo and ZTPHY for search engines: the Organization logo on the home and about pages, llms.txt, the token contracts', async () => {
  const { homeLdTag, orgLd, llmsTxt, ZTPHY_CONTRACTS } = await import('../seo.mjs');
  const home = readFileSync(join(HERE, 'index.html'), 'utf8');
  assert.ok(home.includes(homeLdTag()), 'index.html carries seo.mjs homeLdTag() as it is (re-paste it when seo.mjs changes)');
  assert.match(home, /<link rel="icon" href="\.\/zetaphy-256\.png" type="image\/png" sizes="256x256">/);
  const org = orgLd();
  assert.equal(org.logo.url, `${ORIGIN.hub}/zetaphy-256.png`);
  assert.ok(existsSync(join(HERE, 'zetaphy-256.png')));
  const png = readFileSync(join(HERE, 'zetaphy-256.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [256, 256], 'a 256x256 logo (Google wants at least 112x112)');
  // the 32x32 copy explorers' token-info forms ask a download link for (BscScan: /zetaphy-32.png), shipped by the build
  const small = readFileSync(join(HERE, 'zetaphy-32.png'));
  assert.deepEqual([small.readUInt32BE(16), small.readUInt32BE(20)], [32, 32], 'a 32x32 logo');
  // and the same logo as a static 32x32 SVG (BscScan asks for SVG): no animation, no scripts, no embedded raster
  const svg = readFileSync(join(HERE, 'zetaphy-32.svg'), 'utf8');
  assert.match(svg, /^<svg [^>]*viewBox="0 0 512 512" width="32" height="32"/);
  assert.doesNotMatch(svg, /<animate|<script|<image|<foreignObject|href="(?!#)/);
  // the official e-mail is on the site (the about page in every language, its Organization data, llms.txt)
  assert.equal(org.email, 'zetaphy.chain@sawasdeecoin.com');
  // the team, as token-info reviews ask: on every about page and in the Organization data (founder, public profiles)
  assert.deepEqual(org.founder, [{ '@type': 'Person', name: 'Mr.poterposter', jobTitle: 'Founder & Lead Developer', sameAs: ['https://x.com/SWD_SAWASDEE', 'https://github.com/pospos191-alt'] }]);
  for (const l of LANG_CODES) {
    const html = aboutPage(l);
    const data = JSON.parse(html.split('<script type="application/ld+json">')[1].split('</script>')[0]);
    assert.ok(data['@graph'].some((n) => n['@type'] === 'Organization' && n.logo.url === org.logo.url), `${l}: Organization logo`);
    for (const t of ZTPHY_CONTRACTS) assert.ok(html.includes(t.address), `${l}: ZTPHY on ${t.chain}`);
    assert.ok(html.includes('<a href="mailto:zetaphy.chain@sawasdeecoin.com">zetaphy.chain@sawasdeecoin.com</a>'), `${l}: the contact e-mail`);
    assert.match(html, /<section id="team">[\s\S]*<b>Mr\.poterposter<\/b>[\s\S]*href="https:\/\/x\.com\/SWD_SAWASDEE"[\s\S]*href="https:\/\/github\.com\/pospos191-alt"[\s\S]*<\/section>/, `${l}: the team section`);
  }
  const state = JSON.parse(readFileSync(join(ROOT, 'zetaphy-chain', 'hyperlane', 'mainnet', 'saphan-mainnet-state.json'), 'utf8'));
  // one entry per Saphan route deployed, at the address the deploy recorded
  assert.deepEqual(ZTPHY_CONTRACTS.map((t) => [t.chainId, t.address]), [[56, state.steps['bsc-synthetic'].synthetic], [8453, state.steps['base-synthetic'].synthetic]]);
  const { BSC_ZTPHY } = await import('../got-ztphy-core.js');
  assert.equal(ZTPHY_CONTRACTS[0].address, BSC_ZTPHY.address);
  const txt = llmsTxt();
  assert.match(txt, /^# ZETAPHY \(ZTPHY\)\n\n> /);
  for (const s of ['3659', 'ML-DSA-44', 'Neuro', ZTPHY_CONTRACTS[0].address, ABOUT.en.notice]) assert.ok(txt.includes(s), s);
  assert.equal(readFileSync(join(build(), 'llms.txt'), 'utf8'), txt);
});

test('reportUrls: the Neuro report pages checked since a time, every language, plus indexes and feed (IndexNow)', async () => {
  const { LANG_ORDER } = await import('../../zetaphy-neuro/scripts/build-reports.js');
  assert.deepEqual(REPORT_LANGS, LANG_ORDER, 'the same 9 languages as the report builder');
  const A = '0x' + 'ab'.repeat(20), B = '0x' + 'cd'.repeat(20);
  const store = { entries: [
    { chain: 'bsc', address: A, checkedAt: '2026-11-28T12:00:00Z' },
    { chain: 'base', address: B, checkedAt: '2026-11-20T12:00:00Z' },
    { chain: 'BAD/..', address: A, checkedAt: '2026-11-28T12:00:00Z' },
  ] };
  const urls = reportUrls(store, { since: Date.parse('2026-11-28T00:00:00Z') });
  assert.equal(urls.length, 3 + 9);
  const set = new Set(urls);
  for (const want of [`https://neuro.sawasdeecoin.com/reports/bsc/${A}/`, `https://neuro.sawasdeecoin.com/reports/bsc/${A}/th.html`, 'https://neuro.sawasdeecoin.com/reports/feed.xml', 'https://neuro.sawasdeecoin.com/reports/bsc/']) assert.ok(set.has(want), want);
  // every URL is Neuro's origin and a report path of a fresh, well-formed entry (old and malformed entries left out)
  for (const u of urls) {
    const { origin, pathname } = new URL(u);
    assert.equal(origin, 'https://neuro.sawasdeecoin.com');
    assert.match(pathname, new RegExp(`^/reports/(feed\\.xml|bsc/(${A}/([a-z]{2}\\.html)?)?)?$`));
  }
  assert.deepEqual(reportUrls({ entries: [] }), []);
  assert.equal(reportUrls(store, { max: 5 }).length, 5);
});
