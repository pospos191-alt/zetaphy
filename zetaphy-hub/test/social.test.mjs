// The social post page's logic (social-core.js): every hub tab and mode is a capability in a system, each language
// has every word, each post fits X (its own counting), only what mainnet has is "live", and the live lines carry only
// the numbers the chain gave.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TABS, MODE_SETS } from '../tabs.js';
import { TEXT, TAB_TEXT, LANG_CODES } from '../i18n.js';
import { catalog, systems, compose, xLength, lengthFor, groupOf, shareLinks, fillVars, VARS, SITE } from '../social-core.js';
import { GROUPS, GROUP_NAME, POST, EXTRAS, EXTRA_TEXT, PLATFORMS } from '../social-i18n.js';
import { UI } from '../social-ui.js';
import { UPDATES } from '../social-updates.js';
import { stateOf, upsert, MAX_POSTS, nextRun, parseTimes, duePosts, dueAutos, newEvents, validTelegram, validDiscord } from '../social-store.js';
import { sendTelegram, telegramChat, sendDiscord, discordName } from '../social-send.js';

const text = (l, k) => TEXT[l]?.[k] ?? TEXT.en[k];
const make = (features = []) => catalog({ tabs: TABS, modeSets: MODE_SETS, tabText: (l) => TAB_TEXT[l], text, features: new Set(features) });
const LANGS = [...LANG_CODES];

test('every tab and every mode of the hub is a capability, in a named system (none left in "other")', () => {
  const items = make();
  for (const t of TABS) {
    if (t.id === 'social') { assert.ok(!items.some((i) => i.tab === 'social'), 'not a post about itself'); continue; }
    const set = MODE_SETS[t.id];
    if (set) for (const m of set.list) assert.ok(items.some((i) => i.key === `${t.id}.${m.mode}`), `${t.id}.${m.mode}`);
    else assert.ok(items.some((i) => i.key === t.id), t.id);
    assert.notEqual(groupOf(t.id), 'other', `${t.id}: place it in a system (social-i18n.js GROUPS)`);
  }
  for (const x of EXTRAS) assert.ok(items.some((i) => i.key === `extra.${x.id}`), x.id);
  assert.equal(new Set(items.map((i) => i.key)).size, items.length, 'keys are unique');
  for (const i of items) {
    assert.ok(GROUPS.some((g) => g.id === i.group), i.key);
    assert.ok(i.href.startsWith(SITE), i.key);
  }
});

test('8 languages: the page, the post words, the system names and every capability\'s words', () => {
  assert.deepEqual(Object.keys(UI).sort(), [...LANGS].sort());
  for (const l of LANGS) {
    for (const k of Object.keys(UI.en)) assert.ok(UI[l][k]?.trim(), `UI.${l}.${k}`);
    for (const k of Object.keys(POST.en)) assert.ok(POST[l][k]?.trim(), `POST.${l}.${k}`);
    for (const g of GROUPS) assert.ok(GROUP_NAME[l][g.id]?.trim(), `GROUP_NAME.${l}.${g.id}`);
    for (const x of EXTRAS.filter((e) => !e.nav)) assert.equal(EXTRA_TEXT[l][x.id]?.length, 2, `${l}.${x.id}`);
    for (const i of make()) {
      assert.ok(i.name(l)?.trim() && i.title(l)?.trim(), `${l}: ${i.key} name`);
      assert.ok(i.points(l).length >= 1, `${l}: ${i.key} points`);
      assert.doesNotMatch(`${i.title(l)} ${i.points(l).join(' ')}`, /77390/, `${l}: ${i.key} names the retired testnet`);
    }
  }
});

test('status: a capability is live only when mainnet has its feature', () => {
  const off = make();
  const on = make(['nft', 'offline', 'bridge']);
  const k = (items, key) => items.find((i) => i.key === key).on;
  assert.equal(k(off, 'nft'), false); assert.equal(k(on, 'nft'), true);
  assert.equal(k(off, 'offline.cheques'), false); assert.equal(k(on, 'offline.cheques'), true);
  assert.equal(k(off, 'offline.transfers'), true, 'no feature needed');
  assert.equal(k(off, 'saphan.ibc'), false); assert.equal(k(on, 'saphan.ibc'), true);
  assert.equal(k(off, 'extra.forecasts'), false, 'marked soon');
  const p = compose({ items: off, kind: 'item', key: 'nft', lang: 'en' });
  assert.match(p.text, /Coming to mainnet/);
  assert.match(compose({ items: on, kind: 'item', key: 'nft', lang: 'en' }).text, /Live on ZETAPHY mainnet/);
  // without "soon", a system lists only what is live
  assert.ok(systems(off, { soon: false }).every((g) => g.items.every((i) => i.on)));
  assert.ok(systems(off, { soon: true }).some((g) => g.items.some((i) => !i.on)));
});

test('live lines: only the numbers the chain gave; none made up', () => {
  const items = make();
  const none = compose({ items, kind: 'live', lang: 'en', live: null, honest: false });
  assert.doesNotMatch(none.text, /Block|validator|per block/);
  const some = compose({ items, kind: 'live', lang: 'en', live: { height: 1234567, validators: 1, blockSecs: 5.04, saphanOpen: ['BNB Chain', 'Base'], open: 20 }, honest: false });
  assert.match(some.text, /⛓️ Block 1,234,567/);
  assert.match(some.text, /🖥️ 1 validator\b/);
  assert.match(some.text, /⏱️ 5\.0 s per block/);
  assert.match(some.text, /Saphan: ZTPHY ↔ BNB Chain \/ Base open/);
  assert.match(some.text, /20 systems open on mainnet/);
  const half = compose({ items, kind: 'live', lang: 'en', live: { height: 99 }, honest: false });
  assert.match(half.text, /Block 99/);
  assert.doesNotMatch(half.text, /validator|per block|Saphan/);
});

test('the honest line is on by default, short on X, and can be left out', () => {
  const items = make();
  for (const l of LANGS) {
    assert.ok(compose({ items, kind: 'all', lang: l }).text.includes(POST[l].honest), l);
    assert.ok(compose({ items, kind: 'all', lang: l, platform: 'x' }).text.includes(POST[l].honestShort), l);
    assert.ok(!compose({ items, kind: 'all', lang: l, honest: false }).text.includes(POST[l].honest), l);
  }
});

test('every post fits its platform in every language (X by its own count), with the link kept', () => {
  const items = make(['nft']);
  const live = { height: 1234567, validators: 1, blockSecs: 5, saphanOpen: ['BNB Chain', 'Base'], open: 20 };
  for (const l of [...LANGS, 'th_en']) {
    for (const p of PLATFORMS.filter((x) => x.max)) {
      const posts = [
        ...items.map((i) => compose({ items, kind: 'item', key: i.key, lang: l, platform: p.id, live, soon: true })),
        ...GROUPS.map((g) => compose({ items, kind: 'group', group: g.id, lang: l, platform: p.id, live, soon: true })),
        compose({ items, kind: 'all', lang: l, platform: p.id, live, soon: true }),
        compose({ items, kind: 'live', lang: l, platform: p.id, live }),
      ];
      for (const post of posts) {
        assert.ok(lengthFor(p.id, post.text) <= p.max, `${l} ${p.id}: ${lengthFor(p.id, post.text)} > ${p.max}\n${post.text}`);
        assert.ok(post.text.includes(post.link), `${l} ${p.id}: the link`);
        assert.ok(post.text.includes('#ZETAPHY'), `${l} ${p.id}: #ZETAPHY`);
      }
    }
  }
});

test('X counting: links 23, Thai and Latin 1 per code point, CJK and emoji 2', () => {
  assert.equal(xLength('abc'), 3);
  assert.equal(xLength('ที่'), 3);
  assert.equal(xLength('你好'), 4);
  assert.equal(xLength('👍🏽'), 2);
  assert.equal(xLength('see https://app.sawasdeecoin.com/?tab=offline&mode=cheques'), 4 + 23);
});

test('a system post lists its capabilities; "all" names every system; hashtags of the system; share links carry the text', () => {
  const items = make(['nft']);
  const g = compose({ items, kind: 'group', group: 'trade', lang: 'en', soon: true });
  assert.equal(g.tiles.length, MODE_SETS.swap.list.length);
  assert.match(g.text, /#DeFi/);
  const all = compose({ items, kind: 'all', lang: 'th', soon: true });
  for (const s of systems(items, { soon: true })) assert.ok(all.text.includes(GROUP_NAME.th[s.id]), s.id);
  const L = shareLinks(g.text, g.link);
  assert.ok(L.x.startsWith('https://x.com/intent/post?text='));
  assert.equal(new URL(L.telegram).searchParams.get('url'), g.link);
  assert.equal(decodeURIComponent(new URL(L.x).searchParams.get('text')), g.text);
});

test('a news item or an update is a post too: its own words in each language, its link and its system\'s hashtags', () => {
  const items = make();
  const about = { id: 'upd-x', title: { en: 'Saphan is open', th: 'Saphan เปิดแล้ว' }, link: '?tab=saphan', group: 'crosschain', badge: 'UPDATE' };
  const en = compose({ items, kind: 'about', about, lang: 'en' });
  assert.match(en.text, /^Saphan is open\n📰 ZETAPHY update/);
  assert.equal(en.link, `${SITE}?tab=saphan`);
  assert.match(en.text, /#CrossChain/);
  assert.equal(en.badge, 'UPDATE');
  assert.match(compose({ items, kind: 'about', about, lang: 'th' }).text, /^Saphan เปิดแล้ว/);
  assert.match(compose({ items, kind: 'about', about, lang: 'ja' }).text, /^Saphan is open/, 'a language it lacks: English');
  const both = compose({ items, kind: 'about', about, lang: 'th_en' });
  assert.match(both.text, /^Saphan เปิดแล้ว/);
  assert.match(both.text, /🌐 Saphan is open/);
});

test('live values in a post ({{height}} …) are filled when it goes out; one the chain did not give is left empty', () => {
  const live = { height: 1234567, validators: 1, blockSecs: 5.04, open: 28 };
  assert.equal(fillVars('{{height}} · {{validators}} · {{blockTime}} s · {{systems}} · {{link}}', live, 'https://x.y/'), '1,234,567 · 1 · 5.0 s · 28 · https://x.y/');
  assert.equal(fillVars('block {{height}}', null), 'block ');
  assert.equal(fillVars('{{other}}', live), '{{other}}', 'not a live value: left as it is');
  assert.deepEqual(VARS, ['height', 'validators', 'blockTime', 'systems', 'link']);
});

test('ZETAPHY updates: newest first, a known system, a hub link and words in 8 languages', () => {
  assert.ok(UPDATES.length >= 5);
  assert.equal(new Set(UPDATES.map((u) => u.id)).size, UPDATES.length);
  for (let i = 1; i < UPDATES.length; i += 1) assert.ok(UPDATES[i - 1].date >= UPDATES[i].date, UPDATES[i].id);
  for (const u of UPDATES) {
    assert.match(u.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(GROUPS.some((g) => g.id === u.area), u.id);
    assert.match(u.link, /^(\?tab=|[\w-]+\.html)/, u.id);
    for (const l of LANGS) assert.ok(u[l]?.trim(), `${u.id}.${l}`);
  }
});

test('my posts: the state of each, newest first, at most MAX_POSTS', () => {
  assert.equal(stateOf({ results: [] }), 'draft');
  assert.equal(stateOf({ review: true, results: [] }), 'review');
  assert.equal(stateOf({ schedule: { status: 'scheduled' }, results: [] }), 'scheduled');
  assert.equal(stateOf({ results: [{ ok: true, ready: true }] }), 'ready');
  assert.equal(stateOf({ results: [{ ok: true, ready: true, opened: true }] }), 'done');
  assert.equal(stateOf({ results: [{ ok: true }, { ok: false }] }), 'done');
  assert.equal(stateOf({ results: [{ ok: false }] }), 'failed');
  let list = [];
  for (let i = 0; i < MAX_POSTS + 5; i += 1) list = upsert(list, { id: `p${i}`, updated: i });
  assert.equal(list.length, MAX_POSTS);
  assert.equal(list[0].id, `p${MAX_POSTS + 4}`);
  list = upsert(list, { id: 'p10', updated: 1e9 });
  assert.equal(list[0].id, 'p10');
  assert.equal(list.filter((p) => p.id === 'p10').length, 1);
});

test('automations: every N minutes, every day at set times, due ones, and events only after the first look', () => {
  const t0 = new Date(2026, 11, 15, 10, 30).getTime();
  assert.equal(nextRun({ type: 'every', minutes: 180 }, t0), t0 + 180 * 60_000);
  assert.equal(nextRun({ type: 'every', minutes: 1 }, t0), t0 + 60 * 60_000, 'at least an hour apart');
  assert.deepEqual(parseTimes('20:00, 9:00 25:00 09:00 x'), ['09:00', '20:00']);
  assert.equal(nextRun({ type: 'daily', times: ['09:00', '20:00'] }, t0), new Date(2026, 11, 15, 20, 0).getTime());
  assert.equal(nextRun({ type: 'daily', times: ['09:00'] }, t0), new Date(2026, 11, 16, 9, 0).getTime(), 'tomorrow');
  assert.equal(nextRun({ type: 'daily', times: [] }, t0), 0);
  assert.equal(nextRun({ type: 'event', kinds: ['proposal'] }, t0), 0);
  const autos = [{ id: 'a', active: true, trigger: { type: 'every' }, nextAt: t0 - 1 }, { id: 'b', active: false, trigger: { type: 'every' }, nextAt: t0 - 1 }, { id: 'c', active: true, trigger: { type: 'every' }, nextAt: t0 + 1 }];
  assert.deepEqual(dueAutos(autos, t0).map((a) => a.id), ['a']);
  assert.deepEqual(duePosts([{ id: 'x', schedule: { status: 'scheduled', at: t0 } }, { id: 'y', schedule: { status: 'done', at: 0 } }], t0).map((p) => p.id), ['x']);
  const evs = [{ id: 'prop-1', kind: 'proposal' }, { id: 'upd-a', kind: 'update' }];
  const a = { trigger: { type: 'event', kinds: ['proposal'] } };
  const first = newEvents(a, evs);
  assert.deepEqual(first.fresh, [], 'what was there before is not posted');
  a.seen = first.seen;
  const next = newEvents(a, [...evs, { id: 'prop-2', kind: 'proposal' }, { id: 'upd-b', kind: 'update' }]);
  assert.deepEqual(next.fresh.map((e) => e.id), ['prop-2']);
  assert.ok(next.seen.includes('prop-2'));
});

test('channels: a Telegram bot token and chat, a Discord webhook URL', () => {
  assert.ok(validTelegram('123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsawQ', '@zetaphy_news'));
  assert.ok(validTelegram('123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsawQ', '-1001234567890'));
  assert.ok(!validTelegram('123:abc', '@zetaphy'));
  assert.ok(!validTelegram('123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsawQ', 'zetaphy'));
  assert.ok(validDiscord('https://discord.com/api/webhooks/123456/abc-DEF_9'));
  assert.ok(!validDiscord('https://evil.example/api/webhooks/123456/abc'));
  assert.ok(!validDiscord('http://discord.com/api/webhooks/123456/abc'));
});

test('sending: Telegram (picture with caption, or picture then text) and Discord (text + picture), errors said', async () => {
  const calls = [];
  const ok = (result) => async (url, init) => { calls.push({ url, body: init.body }); return { ok: true, status: 200, json: async () => result(url) }; };
  const tg = { token: '1:x', chat: '@c' };
  const image = new Blob([new Uint8Array([137, 80])], { type: 'image/png' });
  await sendTelegram(ok(() => ({ ok: true, result: {} })), tg, { text: 'short', image });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.telegram.org/bot1:x/sendPhoto');
  assert.equal(calls[0].body.get('caption'), 'short');
  assert.equal(calls[0].body.get('chat_id'), '@c');
  calls.length = 0;
  await sendTelegram(ok(() => ({ ok: true, result: {} })), tg, { text: 'x'.repeat(1500), image });
  assert.deepEqual(calls.map((c) => c.url.split('/').pop()), ['sendPhoto', 'sendMessage']);
  assert.equal(calls[0].body.get('caption'), null);
  assert.equal(calls[1].body.get('text').length, 1500);
  calls.length = 0;
  await sendTelegram(ok(() => ({ ok: true, result: {} })), tg, { text: 'only text', image: null });
  assert.deepEqual(calls.map((c) => c.url.split('/').pop()), ['sendMessage']);
  await assert.rejects(sendTelegram(ok(() => ({ ok: false, description: 'Bad Request: chat not found' })), tg, { text: 'a', image: null }), /chat not found/);
  await assert.rejects(sendTelegram(ok(() => ({ ok: true })), tg, { text: 'x'.repeat(5000), image: null }), /4096/);
  assert.equal(await telegramChat(ok(() => ({ ok: true, result: { title: 'ZETAPHY News' } })), tg), 'ZETAPHY News');
  calls.length = 0;
  await sendDiscord(ok(() => ({})), { hook: 'https://discord.com/api/webhooks/1/a' }, { text: 'hi', image });
  assert.equal(calls[0].url, 'https://discord.com/api/webhooks/1/a?wait=true');
  assert.equal(JSON.parse(calls[0].body.get('payload_json')).content, 'hi');
  assert.ok(calls[0].body.get('files[0]'));
  await assert.rejects(sendDiscord(async () => ({ ok: false, status: 404, json: async () => ({ message: 'Unknown Webhook' }) }), { hook: 'h' }, { text: 'a', image: null }), /Unknown Webhook/);
  await assert.rejects(sendDiscord(ok(() => ({})), { hook: 'h' }, { text: 'x'.repeat(2001), image: null }), /2000/);
  assert.equal(await discordName(async () => ({ ok: true, status: 200, json: async () => ({ id: '1', name: 'zetaphy-bot' }) }), { hook: 'h' }), 'zetaphy-bot');
});
