// The social post page's logic, no DOM and no network (social.js draws and reads; tests run this in Node).
//
//   catalog(...)   every capability of the hub: one per tab, one per mode of a tab with modes, plus the extras with no
//                  tab of their own; each in a system (GROUPS), with its status on mainnet (the hub's features)
//   compose(...)   a post: headline, sub line, points, link, hashtags and the text for a platform (fitted to its limit)
//   xLength(...)   a text's length the way X counts it (a link is 23, CJK and emoji 2)
import { GROUPS, BASE_TAGS, GROUP_NAME, EXTRAS, EXTRA_TEXT, POST, PLATFORMS } from './social-i18n.js';

export const SITE = 'https://app.sawasdeecoin.com/';
/** Tabs that are not a capability to post about. */
const SKIP = new Set(['social']);

const fill = (s, v = {}) => String(s ?? '').replace(/\{(\w+)\}/g, (_, n) => (v[n] ?? ''));
const lines = (s) => String(s ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
/** The hub's words are written for both networks; on mainnet its chain id is 3659 (hub.js T() does the same). */
const mainnetWords = (s) => (typeof s === 'string' ? s.replaceAll('77390', '3659') : s);

export const groupOf = (tabId) => (GROUPS.find((g) => g.tabs.includes(tabId)) ?? GROUPS.find((g) => g.id === 'other')).id;

/**
 * Every capability. `tabs`, `modeSets`: tabs.js; `tabText(lang)`: TAB_TEXT[lang] (en as fallback);
 * `text(lang, key)`: the hub's TEXT; `features`: the features on mainnet (a Set).
 * An item: { key, tab, mode, group, icon, href, on, name(lang), title(lang), points(lang) }.
 */
export function catalog({ tabs, modeSets, tabText, text, features = new Set() }) {
  const has = (f) => !f || features.has(f);
  const items = [];
  for (const t of tabs) {
    if (SKIP.has(t.id)) continue;
    const tabOn = has(t.feature) || (t.also ?? []).some((f) => features.has(f));
    const set = modeSets[t.id];
    const tt = (l, i) => mainnetWords(tabText(l)?.[t.id]?.[i] ?? tabText('en')?.[t.id]?.[i] ?? t.id);
    if (set) {
      for (const m of set.list) {
        const k = `${set.text}${m.mode[0].toUpperCase()}${m.mode.slice(1)}`;
        items.push({
          key: `${t.id}.${m.mode}`, tab: t.id, mode: m.mode, group: groupOf(t.id), icon: t.id,
          href: `${SITE}?tab=${t.id}${m === set.list[0] ? '' : `&mode=${m.mode}`}`,
          on: tabOn && has(m.feature),
          name: (l) => `${tt(l, 0)} · ${mainnetWords(text(l, k))}`,
          // the tab's short name with the mode's (its long title is the system's, shown as the badge)
          title: (l) => `${tt(l, 0)} · ${mainnetWords(text(l, k))}`,
          points: (l) => lines(mainnetWords(text(l, `${k}Tip`))),
        });
      }
    } else {
      items.push({
        key: t.id, tab: t.id, mode: null, group: groupOf(t.id), icon: t.id, href: `${SITE}?tab=${t.id}`, on: tabOn,
        name: (l) => tt(l, 0), title: (l) => tt(l, 1), points: (l) => lines(tt(l, 2)),
      });
    }
  }
  for (const x of EXTRAS) {
    const words = (l, i) => mainnetWords(x.nav ? text(l, x.nav[i]) : (EXTRA_TEXT[l]?.[x.id] ?? EXTRA_TEXT.en[x.id])[i]);
    items.push({
      key: `extra.${x.id}`, tab: null, mode: null, group: x.group, icon: x.icon, href: new URL(x.href, SITE).href, on: !x.soon,
      name: (l) => words(l, 0), title: (l) => words(l, 0), points: (l) => lines(words(l, 1)),
    });
  }
  return items;
}

/** The systems that have something to post, in order, each with its items. */
export function systems(items, { soon = true } = {}) {
  return GROUPS.map((g) => ({ ...g, items: items.filter((i) => i.group === g.id && (soon || i.on)) })).filter((g) => g.items.length);
}

const SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter() : null;
const graphemes = (s) => (SEG ? [...SEG.segment(s)].map((x) => x.segment) : [...s]);
/**
 * X's weighted length (twitter-text v3): a link counts 23; an emoji (with its joiners and modifiers) 2; every other
 * code point 1 in U+0000–U+10FF (Latin, Thai, Cyrillic…) and a few punctuation ranges, else 2 (CJK, Hangul, kana…).
 */
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const light = (c) => c <= 0x10ff || (c >= 0x2000 && c <= 0x200d) || (c >= 0x2010 && c <= 0x201f) || (c >= 0x2032 && c <= 0x2037);
export function xLength(s) {
  const str = String(s ?? '');
  let n = (str.match(/https?:\/\/\S+/g) ?? []).length * 23;
  for (const g of graphemes(str.replace(/https?:\/\/\S+/g, ''))) {
    if (EMOJI.test(g)) { n += 2; continue; }
    for (const ch of g) n += light(ch.codePointAt(0)) ? 1 : 2;
  }
  return n;
}
export const lengthFor = (platform, s) => (platform === 'x' ? xLength(s) : graphemes(String(s ?? '')).length);
export const limitOf = (platform) => PLATFORMS.find((p) => p.id === platform)?.max ?? null;

/** Live lines for a post (only the numbers the chain gave: never a made-up one). */
export function liveLines(live, lang) {
  const P = POST[lang] ?? POST.en;
  if (!live) return [];
  const out = [];
  if (Number.isFinite(live.height)) out.push(fill(P.height, { h: live.height.toLocaleString('en-US') }));
  if (Number.isInteger(live.validators) && live.validators > 0) out.push(live.validators === 1 ? P.val1 : fill(P.vals, { v: live.validators }));
  if (Number.isFinite(live.blockSecs) && live.blockSecs > 0) out.push(fill(P.secs, { s: live.blockSecs.toFixed(1) }));
  if (Array.isArray(live.saphanOpen) && live.saphanOpen.length) out.push(fill(P.saphanOpen, { routes: live.saphanOpen.join(' / ') }));
  return out;
}

/** Hashtags, without repeats: the base ones, the system's, an item's tab. */
export function hashtags(group) {
  const g = GROUPS.find((x) => x.id === group);
  return [...new Set([...BASE_TAGS, ...(g?.tags ?? [])])].map((t) => `#${t}`);
}

/**
 * A post. kind: 'item' | 'group' | 'all' | 'live'. Returns { headline, sub, badge, points, link, tags, tiles, text }.
 * `lang`: a LANGS code or 'th_en' (Thai then English). `live`: {height, validators, blockSecs, saphanOpen[], open} or null.
 */
export function compose({ items, kind, key = null, group = null, about = null, lang = 'en', platform = 'general', tags = true, live = null, honest = true, soon = true }) {
  if (lang === 'th_en') {
    // Thai in full, then the English headline in one line; the link and hashtags once
    const th = compose({ items, kind, key, group, about, lang: 'th', platform: 'general', tags, live, honest, soon });
    const en = compose({ items, kind, key, group, about, lang: 'en', platform: 'general', tags: false, live, honest: false, soon });
    const points = [...th.points, `🌐 ${en.headline} — ${en.sub}`];
    return { ...th, points, text: fit({ head: `${th.headline}\n${th.sub}`, points, foot: th.foot }, platform) };
  }
  const P = POST[lang] ?? POST.en;
  const G = GROUP_NAME[lang] ?? GROUP_NAME.en;
  const shown = items.filter((i) => soon || i.on);
  const sys = systems(items, { soon });
  let headline = ''; let sub = ''; let badge = ''; let points = []; let link = SITE; let grp = null; let tiles = [];
  if (kind === 'about' && about) {
    // a news item or an update: its own words (already in the post's language), its link, its system's hashtags
    const pick = (v) => (v && typeof v === 'object' ? (v[lang] ?? v.en ?? '') : String(v ?? ''));
    grp = about.group ?? null;
    headline = pick(about.title); sub = pick(about.sub) || P.news; badge = about.badge ?? 'ZETAPHY';
    points = lines(pick(about.points)); link = about.link ? new URL(about.link, SITE).href : SITE;
    tiles = [];
  } else if (kind === 'item') {
    const it = items.find((i) => i.key === key) ?? shown[0];
    grp = it.group;
    headline = it.title(lang); badge = G[it.group]; link = it.href;
    sub = it.on ? P.open : P.soon;
    points = it.points(lang);
    if (it.tab === 'saphan' && it.mode === 'ztphy' && live?.saphanOpen?.length) points.push(fill(P.saphanOpen, { routes: live.saphanOpen.join(' / ') }));
    tiles = [{ icon: it.icon, label: it.name(lang) }];
  } else if (kind === 'group') {
    const g = sys.find((x) => x.id === group) ?? sys[0];
    grp = g.id;
    headline = G[g.id]; badge = 'ZETAPHY';
    sub = fill(P.groupSub, { n: g.items.length });
    points = g.items.map((i) => `${i.on ? '•' : '⏳'} ${i.name(lang)}: ${i.points(lang)[0] ?? ''}`.replace(/: $/, ''));
    const first = g.items.find((i) => i.tab);
    if (first) link = `${SITE}?tab=${first.tab}`;
    tiles = g.items.map((i) => ({ icon: i.icon, label: i.name(lang), soon: !i.on }));
  } else if (kind === 'all') {
    headline = P.allHead; badge = 'ZETAPHY';
    sub = fill(P.allSub, { n: shown.length, g: sys.length });
    points = sys.map((g) => `• ${G[g.id]}: ${g.items.map((i) => i.name(lang)).join(', ')}`);
    tiles = sys.map((g) => ({ icon: g.items[0].icon, label: G[g.id] }));
  } else {
    headline = P.liveHead; badge = 'MAINNET';
    sub = P.liveSub;
    points = liveLines(live, lang);
    if (Number.isInteger(live?.open)) points.push(fill(P.openCount, { k: live.open }));
    tiles = [];
  }
  if (kind !== 'live' && kind !== 'item' && kind !== 'about' && live) points = [...points, ...liveLines({ height: live.height, validators: live.validators }, lang)];
  // the honest line, short where the platform is short (X, Threads)
  if (honest) points.push((limitOf(platform) ?? Infinity) <= 500 ? P.honestShort : P.honest);
  const tagList = tags ? hashtags(grp) : [];
  const foot = [fill(P.try, { link }), tagList.join(' ')].filter(Boolean);
  const text = fit({ head: `${headline}\n${sub}`, points, foot }, platform);
  return { headline, sub, badge, points, link, tags: tagList, tiles, foot, text };
}

/**
 * The text for a platform: whole if it fits; else fewer hashtags (#ZETAPHY kept), then the last points dropped (the
 * honest line, always last, is kept), then no hashtags, then the headline cut.
 */
export function fit({ head, points, foot }, platform) {
  const max = limitOf(platform);
  const [link, tagStr = ''] = foot;
  const allTags = tagStr ? tagStr.split(' ') : [];
  const build = (ps, tags, h = head) => [h, ps.length ? ps.join('\n') : null, link, tags.length ? tags.join(' ') : null].filter(Boolean).join('\n\n');
  let ps = [...points]; let tags = allTags;
  let t = build(ps, tags);
  if (!max) return t;
  const over = () => lengthFor(platform, t) > max;
  while (over() && tags.length > 1) { tags = tags.slice(0, -1); t = build(ps, tags); }
  while (over() && ps.length > 1) { ps.splice(ps.length - 2, 1); t = build(ps, tags); }
  if (over()) { tags = []; t = build(ps, tags); }
  let h = head;
  while (over() && h.length > 10) { h = `${graphemes(h).slice(0, -2).join('').trimEnd()}…`; t = build(ps, tags, h); }
  return t;
}

/** The live values a post's text can hold ({{height}} …): filled in when it goes out; a value the chain did not give is dropped. */
export const VARS = ['height', 'validators', 'blockTime', 'systems', 'link'];
export function fillVars(text, live, link = SITE) {
  const v = {
    height: Number.isFinite(live?.height) ? live.height.toLocaleString('en-US') : '',
    validators: Number.isInteger(live?.validators) ? String(live.validators) : '',
    blockTime: Number.isFinite(live?.blockSecs) ? live.blockSecs.toFixed(1) : '',
    systems: Number.isInteger(live?.open) ? String(live.open) : '',
    link,
  };
  return String(text ?? '').replace(/\{\{(\w+)\}\}/g, (m, k) => (k in v ? v[k] : m));
}

/** Share links of each network (open in a new tab; nothing is sent from this page). */
export function shareLinks(text, link) {
  const e = encodeURIComponent;
  const body = text.replace(link, '').trim();
  return {
    x: `https://x.com/intent/post?text=${e(text)}`,
    telegram: `https://t.me/share/url?url=${e(link)}&text=${e(body)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${e(link)}`,
    line: `https://social-plugins.line.me/lineit/share?url=${e(link)}&text=${e(text)}`,
    threads: `https://www.threads.net/intent/post?text=${e(text)}`,
  };
}
