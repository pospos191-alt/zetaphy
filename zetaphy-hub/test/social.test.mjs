// The social post page's logic (social-core.js): every hub tab and mode is a capability in a system, each language
// has every word, each post fits X (its own counting), only what mainnet has is "live", and the live lines carry only
// the numbers the chain gave.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TABS, MODE_SETS } from '../tabs.js';
import { TEXT, TAB_TEXT, LANG_CODES } from '../i18n.js';
import { catalog, systems, compose, xLength, lengthFor, groupOf, shareLinks, SITE } from '../social-core.js';
import { GROUPS, GROUP_NAME, POST, UI, EXTRAS, EXTRA_TEXT, PLATFORMS } from '../social-i18n.js';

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
