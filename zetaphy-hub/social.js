// ZETAPHY Social Post Studio (social.html): the SWD studio's five views, free and without a server.
//   Create post      1 · what (a capability, a system, all, the chain live, or a news item)  2 · edit (picture + text)
//                    3 · where & when (Telegram / Discord straight from this browser; X, Facebook, LINE, Threads share pages)
//   News & events    what happened on the chain (proposals, Saphan, block milestones), ZETAPHY updates, every system
//   Automations      every N minutes, every day at set times, or when something happens; a draft to review or posted
//   Channels         the owner's own Telegram bot and Discord webhook (kept in this browser only)
//   My posts         every post with its state
// What a post says comes from the hub itself and the chain, so it updates by itself:
//   capabilities: tabs.js + i18n.js; on mainnet: hub-config.json features; numbers: ZETAPHY's RPC, CometBFT, Saphan paused().
// Nothing is sent to us. Schedules and automations run while a hub tab is open in this browser (one tab at a time).
import { NETWORKS } from './network.js';
import { getJson, rpcCall } from './rpc.js';
import { TABS, MODE_SETS, ICONS } from './tabs.js';
import { TEXT, TAB_TEXT } from './i18n.js';
import { SITE, VARS, catalog, systems, compose, lengthFor, limitOf, shareLinks, fillVars } from './social-core.js';
import { GROUPS, GROUP_NAME, PLATFORMS, BASE_TAGS } from './social-i18n.js';
import { UI } from './social-ui.js';
import { UPDATES } from './social-updates.js';
import {
  KEYS, EVERY_MINUTES, EVENT_KINDS, API_CHANNELS, SHARE_CHANNELS, load, save, newId, stateOf, upsert, parseTimes, nextRun,
  duePosts, dueAutos, newEvents, validTelegram, validDiscord,
} from './social-store.js';
import { telegramChat, sendTelegram, discordName, sendDiscord } from './social-send.js';

const NET = NETWORKS.mainnet;
const LANGS = Object.keys(UI);
const LANG_KEY = 'zetaphy-hub:lang';
const PREFS_KEY = 'zetaphy-hub:social';
const LOCK_KEY = 'zetaphy-hub:social:lock';
const TAB_ID = newId();
const $ = (id) => document.getElementById(id);
const LS = (() => { try { return window.localStorage; } catch { return null; } })();
const store = {
  getItem: (k) => { try { return LS?.getItem(k) ?? null; } catch { return null; } },
  setItem: (k, v) => { if (!LS) throw new Error('no storage'); LS.setItem(k, v); },
};
let L = [new URLSearchParams(location.search).get('lang'), store.getItem(LANG_KEY), (navigator.language || 'en').slice(0, 2)].find((x) => LANGS.includes(x)) ?? 'en';
const fill = (s, v = {}) => String(s ?? '').replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
const t = (key, v) => fill(UI[L][key] ?? UI.en[key] ?? key, v);
const tIn = (lang, key, v) => fill(UI[lang]?.[key] ?? UI.en[key] ?? key, v);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.filter((x) => x != null));
  return n;
};
const POST_LANGS = [['th', 'ไทย'], ['en', 'English'], ['th_en', 'ไทย + EN'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어'], ['vi', 'Tiếng Việt'], ['es', 'Español'], ['ru', 'Русский']];
const ASPECTS = { landscape: [1200, 675], square: [1080, 1080], portrait: [1080, 1350] };
const THEMES = {
  gold: { bg: ['#0d0b05', '#2d2205'], accent: '#f0b90b', fg: '#ffffff', muted: '#f5dc8c' },
  violet: { bg: ['#0b0a1a', '#1d1650'], accent: '#8b7cff', fg: '#ffffff', muted: '#c9c3ff' },
  teal: { bg: ['#03110f', '#073a33'], accent: '#2dd4bf', fg: '#ffffff', muted: '#a7f3e8' },
  navy: { bg: ['#070a10', '#121a2c'], accent: '#38bdf8', fg: '#ffffff', muted: '#bae6fd' },
  light: { bg: ['#fbfaff', '#e7e3ff'], accent: '#5b4bff', fg: '#14121f', muted: '#4a4566' },
};
const CHANNEL_NAME = { telegram: 'Telegram', discord: 'Discord', x: 'X', facebook: 'Facebook', line: 'LINE', threads: 'Threads' };
const TEXT_KEYS = ['kind', 'key', 'group', 'postLang', 'platform', 'tags', 'live', 'honest', 'soon'];
const PIC_KEYS = ['kind', 'key', 'group'];

// ------------------------------------------------------------------ saved state
const prefs = load(store, PREFS_KEY, {}) ?? {};
const S = {
  kind: ['item', 'group', 'all', 'live'].includes(prefs.kind) ? prefs.kind : 'item',
  group: prefs.group ?? null, key: prefs.key ?? null, about: null,
  postLang: POST_LANGS.some(([c]) => c === prefs.postLang) ? prefs.postLang : (L === 'th' ? 'th' : L),
  platform: PLATFORMS.some((p) => p.id === prefs.platform) ? prefs.platform : 'general',
  format: prefs.format === 'text' ? 'text' : 'image',
  aspect: ASPECTS[prefs.aspect] ? prefs.aspect : 'landscape',
  theme: THEMES[prefs.theme] ? prefs.theme : 'gold',
  tags: prefs.tags !== false, live: prefs.live !== false, honest: prefs.honest !== false, soon: prefs.soon === true,
  chans: Array.isArray(prefs.chans) ? prefs.chans.filter((c) => c in CHANNEL_NAME) : ['x'],
  view: ['create', 'news', 'auto', 'channels', 'posts'].includes(new URLSearchParams(location.search).get('view')) ? new URLSearchParams(location.search).get('view') : 'create',
  photo: null,
};
const keepPrefs = () => {
  try { save(store, PREFS_KEY, { kind: S.kind === 'about' ? 'item' : S.kind, group: S.group, key: S.key, postLang: S.postLang, platform: S.platform, format: S.format, aspect: S.aspect, theme: S.theme, tags: S.tags, live: S.live, honest: S.honest, soon: S.soon, chans: S.chans, open: post?.id ?? null }); } catch { /* no storage */ }
};
let posts = load(store, KEYS.posts, []);
let autos = load(store, KEYS.autos, []);
let chans = load(store, KEYS.chans, {});
if (!Array.isArray(posts)) posts = [];
if (!Array.isArray(autos)) autos = [];
if (!chans || typeof chans !== 'object') chans = {};
const savePosts = () => { if (!save(store, KEYS.posts, posts)) flash(false, t('full')); };
const saveAutos = () => save(store, KEYS.autos, autos);
const saveChans = () => save(store, KEYS.chans, chans);

let features = new Set(Object.entries(NET.features ?? {}).filter(([, on]) => on === true).map(([f]) => f));
let routes = [];
let items = [];
let live = null;
let events = [];
let post = null; // the post open in Create post
let dirty = false;
const text = (l, k) => TEXT[l]?.[k] ?? TEXT.en[k] ?? k;
const build = () => { items = catalog({ tabs: TABS, modeSets: MODE_SETS, tabText: (l) => TAB_TEXT[l] ?? TAB_TEXT.en, text, features }); };
const uiLang = (pl) => (pl === 'th_en' ? 'th' : pl);

// ------------------------------------------------------------------ the chain (only what it answers)
const PAUSED = '0x5c975abb';
async function paused(url, to) {
  const r = await rpcCall(url, 'eth_call', [{ to, data: PAUSED }, 'latest'], { timeoutMs: 10_000 });
  if (!/^0x[0-9a-f]{64}$/i.test(r)) throw new Error('paused()');
  return BigInt(r) !== 0n;
}
async function readLive() {
  const out = {};
  const block = async (tag) => rpcCall(NET.rpc, 'eth_getBlockByNumber', [tag, false]);
  await Promise.all([
    (async () => {
      const b = await block('latest');
      const h = Number(BigInt(b.number));
      out.height = h;
      if (h > 100) {
        const a = await block(`0x${(h - 100).toString(16)}`);
        const secs = (Number(BigInt(b.timestamp)) - Number(BigInt(a.timestamp))) / 100;
        if (secs > 0 && secs < 600) out.blockSecs = secs;
      }
    })().catch(() => {}),
    getJson(`${NET.comet}/validators?per_page=100`).then((j) => { const n = Number(j?.result?.total); if (Number.isInteger(n) && n > 0) out.validators = n; }).catch(() => {}),
    // a Saphan route is open only when neither end is paused (the vault here, the synthetic there)
    Promise.all(routes.map(async (r) => {
      const [a, b] = await Promise.all([paused(NET.rpc, r.vault), paused(r.rpc[0], r.synthetic)]);
      return !a && !b ? r.displayName.replace(' Smart Chain', ' Chain') : null;
    }).map((p) => p.catch(() => null))).then((open) => { const o = open.filter(Boolean); if (o.length) out.saphanOpen = o; }),
  ]);
  out.open = items.filter((i) => i.on).length;
  return Object.keys(out).length > 1 ? out : null;
}
async function refreshLive() {
  $('liveState').textContent = t('loading'); $('liveState').className = 'state';
  live = await readLive().catch(() => null);
  $('liveState').textContent = live ? '' : t('noLive');
  $('liveState').className = `state${live ? '' : ' bad'}`;
}
/** An event's words in every language (a post is written in its own language, the list in the page's). */
const words = (key, v) => Object.fromEntries(LANGS.map((l) => [l, tIn(l, key, v)]));
async function readEvents() {
  const out = [];
  try {
    const j = await getJson(`${NET.rest}/cosmos/gov/v1/proposals?pagination.reverse=true&pagination.limit=10`);
    for (const p of j?.proposals ?? []) {
      const st = String(p.status ?? '').replace('PROPOSAL_STATUS_', '');
      const key = { VOTING_PERIOD: 'evVoting', PASSED: 'evPassed', REJECTED: 'evRejected', FAILED: 'evRejected' }[st] ?? 'evProposal';
      const title = String(p.title || p.messages?.[0]?.['@type']?.split('.').pop() || '').slice(0, 140);
      const at = Date.parse(st === 'PASSED' || st === 'REJECTED' || st === 'FAILED' ? p.voting_end_time : st === 'VOTING_PERIOD' ? p.voting_start_time : p.submit_time);
      out.push({ id: `prop-${p.id}-${st}`, kind: 'proposal', at: Number.isFinite(at) ? at : null, words: words(key, { id: p.id, title }), link: '?tab=gov', group: 'gov' });
    }
  } catch { /* the REST did not answer */ }
  if (live?.saphanOpen?.length) out.push({ id: `saphan-${live.saphanOpen.join('+')}`, kind: 'saphan', at: null, words: words('evSaphan', { routes: live.saphanOpen.join(' / ') }), link: '?tab=saphan', group: 'crosschain' });
  if (Number.isFinite(live?.height) && live.height >= 100_000) {
    const m = Math.floor(live.height / 100_000) * 100_000;
    out.push({ id: `block-${m}`, kind: 'milestone', at: null, words: words('evBlock', { h: m.toLocaleString('en-US') }), link: '?tab=explorer', group: 'data' });
  }
  if (Number.isInteger(live?.validators)) out.push({ id: `vals-${live.validators}`, kind: 'validators', at: null, words: words('evVals', { v: live.validators }), link: 'validators.html', group: 'gov' });
  if (Number.isInteger(live?.open)) out.push({ id: `systems-${live.open}`, kind: 'systems', at: null, words: words('evSystems', { k: live.open }), link: '?tab=home', group: 'data' });
  // the updates are events too (an automation can post each new one)
  for (const u of UPDATES) out.push({ id: `upd-${u.id}`, kind: 'update', at: Date.parse(`${u.date}T12:00:00Z`), words: Object.fromEntries(LANGS.map((l) => [l, u[l] ?? u.en])), link: u.link, group: u.area, hidden: true });
  events = out;
  return out;
}
const aboutOf = (e) => ({ id: e.id, title: e.words, link: e.link, group: e.group, badge: e.kind === 'update' ? 'UPDATE' : 'ZETAPHY' });

// ------------------------------------------------------------------ composing
const choicesNow = () => ({ kind: S.kind, key: S.key, group: S.group, about: S.about, postLang: S.postLang, platform: S.platform, tags: S.tags, live: S.live, honest: S.honest, soon: S.soon });
function composeFor(c, liveNow = live) {
  return compose({ items, kind: c.kind, key: c.key, group: c.group, about: c.about, lang: c.postLang, platform: c.platform, tags: c.tags, live: c.live ? liveNow : null, honest: c.honest, soon: c.soon });
}
function makePost(c, extra = {}) {
  const now = Date.now();
  const x = composeFor(c);
  return {
    id: newId(now), created: now, updated: now, choices: { ...c }, format: S.format, aspect: S.aspect, theme: S.theme, photo: S.photo,
    headline: x.headline, sub: x.sub, badge: x.badge, text: x.text, link: x.link, thumb: null, schedule: null, results: [], ...extra,
  };
}

// ------------------------------------------------------------------ the picture
const imgCache = new Map();
function image(src) {
  if (!imgCache.has(src)) {
    const img = new Image();
    img.onload = () => redraw();
    img.src = src;
    imgCache.set(src, img);
  }
  return imgCache.get(src);
}
const icon = (name, color) => image(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ICONS.home}</svg>`)}`);
const ready = (img) => img.complete && img.naturalWidth > 0;
const FONT = 'system-ui, -apple-system, "Segoe UI", "Noto Sans Thai", "Noto Sans", "Noto Sans CJK SC", sans-serif';
function wrap(ctx, s, maxW, maxLines) {
  const parts = /[぀-ヿ㐀-鿿가-힯฀-๿]/.test(s) && !/\s/.test(s.trim()) ? [...s] : s.split(/(\s+)/);
  const out = [];
  let line = '';
  for (const w of parts) {
    const test = line + w;
    if (ctx.measureText(test).width > maxW && line.trim()) {
      out.push(line.trim());
      line = w.trimStart();
      if (out.length === maxLines) break;
    } else line = test;
  }
  if (out.length < maxLines && line.trim()) out.push(line.trim());
  return out.flatMap((l) => {
    if (ctx.measureText(l).width <= maxW) return [l];
    const cut = []; let cur = '';
    for (const ch of l) { if (ctx.measureText(cur + ch).width > maxW && cur) { cut.push(cur); cur = ch; } else cur += ch; }
    if (cur) cut.push(cur);
    return cut;
  }).slice(0, maxLines);
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const logo = image('zetaphy-256.png');
/** Draws post `p` on canvas `cv` (its size from the post's aspect). */
function draw(cv, p) {
  const [W, H] = ASPECTS[p.aspect] ?? ASPECTS.landscape;
  if (cv.width !== W) cv.width = W;
  if (cv.height !== H) cv.height = H;
  const ctx = cv.getContext('2d');
  const th = THEMES[p.theme] ?? THEMES.gold;
  const x = composeFor(p.choices);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, th.bg[0]); g.addColorStop(1, th.bg[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (p.photo) {
    // the owner's photo, filling the picture, under a shade of the theme so the words stay readable
    const ph = image(p.photo);
    if (ready(ph)) {
      const s = Math.max(W / ph.naturalWidth, H / ph.naturalHeight);
      ctx.drawImage(ph, (W - ph.naturalWidth * s) / 2, (H - ph.naturalHeight * s) / 2, ph.naturalWidth * s, ph.naturalHeight * s);
      const shade = ctx.createLinearGradient(0, 0, W * 0.9, 0);
      shade.addColorStop(0, `${th.bg[0]}f0`); shade.addColorStop(1, `${th.bg[1]}99`);
      ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
    }
  }
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.1, 0, W * 0.85, H * 0.1, W * 0.6);
  glow.addColorStop(0, `${th.accent}55`); glow.addColorStop(1, `${th.accent}00`);
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  const P = Math.round(W * 0.06);
  const u = W / 1200;
  if (ready(logo)) ctx.drawImage(logo, P, P, 64 * u, 64 * u);
  ctx.fillStyle = th.fg; ctx.font = `800 ${30 * u}px ${FONT}`; ctx.textBaseline = 'middle';
  ctx.fillText('ZETAPHY', P + 78 * u, P + 32 * u);
  if (p.badge) {
    ctx.font = `700 ${22 * u}px ${FONT}`;
    const label = wrap(ctx, p.badge, W * 0.42, 1)[0] ?? '';
    const bw = ctx.measureText(label).width + 36 * u;
    roundRect(ctx, W - P - bw, P + 12 * u, bw, 42 * u, 21 * u); ctx.fillStyle = th.accent; ctx.fill();
    ctx.fillStyle = p.theme === 'light' ? '#fff' : '#0b0a1a'; ctx.fillText(label, W - P - bw + 18 * u, P + 33 * u);
  }
  let y = P + 120 * u;
  ctx.textBaseline = 'top';
  ctx.fillStyle = th.fg; ctx.font = `800 ${58 * u}px ${FONT}`;
  for (const l of wrap(ctx, p.headline || ' ', W - 2 * P, 3)) { ctx.fillText(l, P, y); y += 70 * u; }
  ctx.fillStyle = th.accent; ctx.font = `700 ${30 * u}px ${FONT}`;
  for (const l of wrap(ctx, p.sub || '', W - 2 * P, 2)) { ctx.fillText(l, P, y + 6 * u); y += 42 * u; }
  y += 24 * u;
  const bottom = H - P - 70 * u;
  if (x.tiles.length > 1) {
    const cols = W > H ? 3 : 2;
    const tw = (W - 2 * P - (cols - 1) * 16 * u) / cols; const tH = 64 * u;
    const rows = Math.max(1, Math.floor((bottom - y + 16 * u) / (tH + 16 * u)));
    x.tiles.slice(0, cols * rows).forEach((tile, i) => {
      const tx = P + (i % cols) * (tw + 16 * u); const ty = y + Math.floor(i / cols) * (tH + 16 * u);
      roundRect(ctx, tx, ty, tw, tH, 14 * u); ctx.fillStyle = p.theme === 'light' ? '#ffffffcc' : '#ffffff14'; ctx.fill();
      ctx.strokeStyle = `${th.accent}66`; ctx.lineWidth = 2 * u; ctx.stroke();
      const ic = icon(tile.icon, th.accent);
      if (ready(ic)) ctx.drawImage(ic, tx + 14 * u, ty + 14 * u, 36 * u, 36 * u);
      ctx.fillStyle = tile.soon ? th.muted : th.fg; ctx.font = `600 ${22 * u}px ${FONT}`; ctx.textBaseline = 'middle';
      ctx.fillText(wrap(ctx, `${tile.label}${tile.soon ? ' ⏳' : ''}`, tw - 70 * u, 1)[0] ?? '', tx + 60 * u, ty + tH / 2);
      ctx.textBaseline = 'top';
    });
  } else {
    // one capability (or a news item): its icon and its points
    const tile = x.tiles[0];
    if (tile) { const ic = icon(tile.icon, th.accent); if (ready(ic)) ctx.drawImage(ic, W - P - 120 * u, y - 10 * u, 120 * u, 120 * u); }
    ctx.fillStyle = th.muted; ctx.font = `500 ${28 * u}px ${FONT}`;
    for (const pt of x.points) {
      for (const l of wrap(ctx, pt, W - 2 * P - (tile ? 140 * u : 0), 3)) { if (y + 36 * u > bottom) break; ctx.fillText(l, P, y); y += 38 * u; }
      y += 10 * u;
      if (y > bottom) break;
    }
  }
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = th.accent; ctx.fillRect(P, H - P - 46 * u, 60 * u, 4 * u);
  ctx.fillStyle = th.fg; ctx.font = `700 ${26 * u}px ${FONT}`;
  ctx.fillText((p.link || x.link).replace(/^https:\/\//, '').replace(/\/$/, ''), P, H - P);
  cv.setAttribute('aria-label', `${p.headline}. ${p.sub}`);
}
function redraw() { if (post && post.format !== 'text') draw($('card'), post); }
const blobOf = (p) => new Promise((res) => {
  if (p.format === 'text') return res(null);
  const cv = document.createElement('canvas');
  draw(cv, p);
  cv.toBlob((b) => res(b), 'image/png');
});
function thumbOf(p) {
  if (p.format === 'text') return null;
  const big = document.createElement('canvas');
  draw(big, p);
  const sm = document.createElement('canvas');
  sm.width = 320; sm.height = Math.round(320 * big.height / big.width);
  sm.getContext('2d').drawImage(big, 0, 0, sm.width, sm.height);
  try { return sm.toDataURL('image/jpeg', 0.72); } catch { return null; }
}

// ------------------------------------------------------------------ small helpers
const opt = (value, label) => el('option', { value, text: label });
/** A button that says why it is locked (every locked button says why, like the SWD studio). */
function lock(btn, why) {
  if (why) { btn.setAttribute('aria-disabled', 'true'); btn.title = why; } else { btn.removeAttribute('aria-disabled'); btn.removeAttribute('title'); }
}
const locked = (btn) => btn.getAttribute('aria-disabled') === 'true';
function flash(ok, msg, box = $('msg')) {
  box.hidden = !msg; box.textContent = msg ?? ''; box.className = `msg${ok ? '' : ' bad'}`;
  clearTimeout(box._t);
  if (msg) box._t = setTimeout(() => { box.hidden = true; }, 6000);
}
const radio = (wrapEl, attr, value) => { for (const b of wrapEl.children) b.setAttribute('aria-checked', String(b.dataset[attr] === String(value))); };
const when = (ms) => new Date(ms).toLocaleString(L === 'en' ? 'en-US' : L, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
function ago(ms) {
  if (!ms) return '';
  const m = Math.max(1, Math.round((Date.now() - ms) / 60000));
  if (m < 2) return t('now');
  if (m < 60) return t('agoM', { n: m });
  const h = Math.round(m / 60);
  return h < 48 ? t('agoH', { n: h }) : t('agoD', { n: Math.round(h / 24) });
}
const connected = (id) => (id === 'telegram' ? !!chans.telegram : id === 'discord' ? !!chans.discord : true);
function pager(box, page, pages, onPage) {
  box.replaceChildren(...(pages > 1 ? Array.from({ length: pages }, (_, i) => el('button', { type: 'button', text: String(i + 1), 'aria-current': String(i === page), onclick: () => onPage(i) })) : []));
}

// ------------------------------------------------------------------ views
function showView(v) {
  S.view = v;
  for (const b of $('tabs').children) b.setAttribute('aria-selected', String(b.dataset.view === v));
  for (const id of ['create', 'news', 'auto', 'channels', 'posts']) $(`v-${id}`).hidden = id !== v;
  if (v === 'news') renderNews();
  if (v === 'auto') renderAuto();
  if (v === 'channels') renderChannels();
  if (v === 'posts') renderPosts();
  if (v === 'create') renderWhere();
}
function reviewBadge() {
  const n = posts.filter((p) => ['review', 'ready'].includes(stateOf(p))).length;
  $('reviewCount').hidden = !n; $('reviewCount').textContent = String(n);
}

// ------------------------------------------------------------------ 1 · what
function fillWhat() {
  const lang = uiLang(S.postLang);
  const G = GROUP_NAME[lang] ?? GROUP_NAME.en;
  const sys = systems(items, { soon: S.soon });
  if (!sys.some((g) => g.id === S.group)) S.group = sys[0]?.id ?? null;
  $('group').replaceChildren(...sys.map((g) => opt(g.id, `${G[g.id]} (${g.items.length})`)));
  $('group').value = S.group;
  const inGroup = sys.find((g) => g.id === S.group)?.items ?? [];
  if (!inGroup.some((i) => i.key === S.key)) S.key = inGroup[0]?.key ?? null;
  $('item').replaceChildren(...inGroup.map((i) => opt(i.key, `${i.name(lang)}${i.on ? '' : ` (${t('soonTag')})`}`)));
  $('item').value = S.key;
  $('groupRow').hidden = !['item', 'group'].includes(S.kind);
  $('itemRow').hidden = S.kind !== 'item';
  radio($('kinds'), 'kind', S.kind);
  $('about').hidden = !S.about;
  if (S.about) $('aboutText').textContent = S.about.title?.[L] ?? S.about.title?.en ?? '';
  $('optSoon').checked = S.soon;
  $('photoClear').hidden = !S.photo;
}
/** A choice that changes the words: the open post is out of step until it is rewritten. */
function choiceChanged() { fillWhat(); syncState(); keepPrefs(); }
function syncState() {
  const c = choicesNow();
  const diff = (keys) => post && (keys.some((k) => post.choices[k] !== c[k]) || (post.choices.about?.id ?? null) !== (c.about?.id ?? null));
  const textOff = !!diff(TEXT_KEYS);
  $('sync').hidden = !textOff;
  $('picStale').hidden = !diff(PIC_KEYS) || post?.format === 'text';
  $('rewrite').classList.toggle('hot', textOff);
}

// ------------------------------------------------------------------ 2 · edit
function openPost(p) {
  post = p; dirty = false;
  if (p) {
    S.format = p.format; S.aspect = p.aspect; S.theme = p.theme;
    $('headline').value = p.headline; $('subline').value = p.sub; $('badge').value = p.badge; $('text').value = p.text;
  }
  renderEdit(); renderWhere(); keepPrefs();
}
function renderEdit() {
  radio($('formats'), 'format', S.format);
  radio($('aspects'), 'aspect', S.aspect);
  radio($('themes'), 'theme', S.theme);
  $('aspects').hidden = S.format === 'text'; $('themes').hidden = S.format === 'text';
  $('platform').value = S.platform;
  $('optTags').checked = S.tags; $('optLive').checked = S.live; $('optHonest').checked = S.honest;
  $('empty').hidden = !!post; $('editor').hidden = !post; $('actions').hidden = !post;
  if (!post) return syncState();
  $('editor').classList.toggle('text-only', post.format === 'text');
  $('picBox').hidden = post.format === 'text';
  $('download').hidden = post.format === 'text'; $('copyImg').hidden = post.format === 'text';
  redraw(); count(); syncState();
}
function count() {
  if (!post) return;
  const filled = fillVars($('text').value, live, post.link);
  const n = lengthFor(S.platform, filled);
  const max = limitOf(S.platform);
  const name = PLATFORMS.find((p) => p.id === S.platform)?.name ?? t('general');
  $('count').textContent = `${name} ${max ? t('chars', { n, max }) : t('charsFree', { n })}`;
  $('count').className = `count${max && n > max ? ' bad' : ''}`;
}
function edited() {
  if (!post) return;
  post.headline = $('headline').value; post.sub = $('subline').value; post.badge = $('badge').value; post.text = $('text').value;
  dirty = true; count(); redraw(); renderWhere();
}
/** Look choices apply to the open post at once (the words do not change). */
function setLook(k, v) {
  S[k] = v;
  if (post) { post[k] = v; dirty = true; }
  renderEdit(); keepPrefs();
}
function storePost(p) {
  p.updated = Date.now();
  p.thumb = thumbOf(p);
  posts = upsert(posts, p);
  savePosts(); reviewBadge();
}
let lastField = 'text';
const EMOJI = ['🚀', '✅', '⚡', '🔐', '🛡️', '🌉', '🤖', '🧠', '📈', '💎', '🔥', '🎉', '👉', '⏳', '📣', '🌐', '💡', '🧩', '⛓️', '🖥️', '⏱️', '🪙', '🔄', '📊', '🗳️', '🎨', '🖼️', '📴', '📶', '🌏', '✨', '⭐', '👏', '🙌', '💬', '📌', '🔗', 'ℹ️', '⚠️', '🇹🇭', '•', '—', '→', '↔', '✓', '★', '()', '[]', '「」', '“”'];
const PAIRS = { '()': ['(', ')'], '[]': ['[', ']'], '「」': ['「', '」'], '“”': ['“', '”'] };
function insert(sym) {
  const f = $(lastField);
  const a = f.selectionStart ?? f.value.length; const b = f.selectionEnd ?? a;
  const pair = PAIRS[sym];
  f.value = pair ? f.value.slice(0, a) + pair[0] + f.value.slice(a, b) + pair[1] + f.value.slice(b) : f.value.slice(0, a) + sym + f.value.slice(b);
  const caret = !pair ? a + sym.length : a === b ? a + 1 : b + 2;
  f.focus(); f.setSelectionRange(caret, caret);
  edited();
}
function addTag(tag) {
  const body = $('text').value.replace(/\s+$/, '');
  const ls = body.split('\n');
  const last = (ls[ls.length - 1] ?? '').trim();
  if (body.split(/\s+/).includes(tag)) return;
  const tagsOnly = last !== '' && last.split(/\s+/).every((w) => w.length > 1 && w[0] === '#');
  $('text').value = tagsOnly ? `${ls.slice(0, -1).join('\n')}${ls.length > 1 ? '\n' : ''}${last} ${tag}` : `${body}\n\n${tag}`;
  edited();
}
function togglePop(btn, pop) {
  const open = pop.hidden;
  for (const [b, p] of [[$('emojiBtn'), $('emojiPop')], [$('tagBtn'), $('tagPop')]]) { p.hidden = true; b.setAttribute('aria-expanded', 'false'); }
  pop.hidden = !open; btn.setAttribute('aria-expanded', String(open));
}

// ------------------------------------------------------------------ 3 · where & when
function chanBox(id, list, onToggle) {
  if (!connected(id)) {
    return el('button', { type: 'button', title: t('connectFirst'), 'data-chan': id, onclick: () => showView('channels') },
      el('span', { class: 'plus', text: '+' }), el('span', { class: 'dot' }), el('span', { class: 'nm', text: CHANNEL_NAME[id] }));
  }
  const share = SHARE_CHANNELS.includes(id);
  const box = el('input', { type: 'checkbox', name: `social-to-${id}`, 'data-chan': id });
  box.checked = list.includes(id);
  box.addEventListener('change', () => onToggle(id, box.checked));
  return el('label', { title: share ? t('sharePage') : t('connected') }, box, el('span', { class: 'dot on' }),
    el('span', { class: 'nm', text: CHANNEL_NAME[id] }), share ? el('span', { class: 'kind', text: '↗' }) : null);
}
function renderWhere() {
  $('chans').replaceChildren(...[...API_CHANNELS, ...SHARE_CHANNELS].map((id) => chanBox(id, S.chans, (c, on) => {
    S.chans = on ? [...new Set([...S.chans, c])] : S.chans.filter((x) => x !== c);
    keepPrefs(); renderWhere();
  })));
  const usable = S.chans.filter(connected);
  lock($('postNow'), !post ? t('whyPost') : !usable.length ? t('whyChan') : null);
  const at = Date.parse($('at').value);
  lock($('schedule'), !post ? t('whyPost') : !usable.length ? t('whyChan') : !(at > Date.now()) ? t('whyAt') : null);
  const sch = post?.schedule?.status === 'scheduled' ? post.schedule : null;
  $('schedInfo').hidden = !sch;
  if (sch) $('schedAt').textContent = t('scheduledAt', { at: when(sch.at) });
  renderResults();
}
function renderResults() {
  const res = post?.results ?? [];
  $('results').replaceChildren(...res.slice(0, 8).map((r, i) => {
    if (r.ready) {
      return el('a', { class: 'r-ready', href: r.href, target: '_blank', rel: 'noopener noreferrer', 'data-net': r.channel, title: t('readyNote'),
        text: t('openShare', { p: CHANNEL_NAME[r.channel] }), onclick: () => { r.opened = true; storePost(post); } });
    }
    return el('span', { class: r.ok ? 'r-ok' : 'r-bad', title: r.error ?? '', 'data-res': `${i}` }, `${r.ok ? '✓' : '✕'} ${CHANNEL_NAME[r.channel] ?? r.channel}`);
  }));
}
/** Sends post `p` to the channels (Telegram / Discord now; the share pages become "ready" links). */
async function sendPost(p, list, { refresh = false } = {}) {
  if (refresh) live = await readLive().catch(() => live);
  const textOut = fillVars(p.text, live, p.link);
  // the picture only for the channels that take it (drawing a PNG takes seconds on a slow device; share pages take text)
  const image = list.some((c) => (c === 'telegram' && chans.telegram) || (c === 'discord' && chans.discord)) ? await blobOf(p) : null;
  const links = shareLinks(textOut, p.link);
  const now = Date.now();
  const out = [];
  for (const ch of list) {
    if (ch === 'telegram' && chans.telegram) {
      try { await sendTelegram(fetch, chans.telegram, { text: textOut, image }); out.push({ channel: ch, ok: true, at: now }); } catch (e) { out.push({ channel: ch, ok: false, at: now, error: e.message }); }
    } else if (ch === 'discord' && chans.discord) {
      try { await sendDiscord(fetch, chans.discord, { text: textOut, image }); out.push({ channel: ch, ok: true, at: now }); } catch (e) { out.push({ channel: ch, ok: false, at: now, error: e.message }); }
    } else if (SHARE_CHANNELS.includes(ch)) {
      out.push({ channel: ch, ok: true, ready: true, href: links[ch], at: now });
    }
  }
  p.results = [...out, ...(p.results ?? []).filter((r) => !out.some((o) => o.channel === r.channel))].slice(0, 12);
  p.review = false;
  storePost(p);
  return out;
}

// ------------------------------------------------------------------ News & events
let upPage = 0;
function renderNews() {
  const G = GROUP_NAME[L] ?? GROUP_NAME.en;
  const shown = events.filter((e) => !e.hidden);
  $('evList').replaceChildren(...(shown.length ? shown.map((e) => el('div', { class: 'rowi', 'data-ev': e.kind },
    el('span', { class: 'what' }, el('span', { class: 't1', text: e.words[L] ?? e.words.en, title: e.words[L] ?? e.words.en }), el('span', { class: 't2', text: e.at ? ago(e.at) : '' })),
    el('button', { type: 'button', class: 'wbtn', text: t('writeAbout'), onclick: () => writeAbout(aboutOf(e)) }))) : [el('p', { class: 'dim', text: live ? t('eventsNone') : t('loading') })]));
  const per = 6;
  const pages = Math.max(1, Math.ceil(UPDATES.length / per));
  upPage = Math.min(upPage, pages - 1);
  $('upList').replaceChildren(...UPDATES.slice(upPage * per, (upPage + 1) * per).map((u) => el('div', { class: 'rowi', 'data-up': u.id },
    el('span', { class: 'what' }, el('span', { class: 't1', text: `🛠️ ${u[L] ?? u.en}`, title: u[L] ?? u.en }),
      el('span', { class: 't2' }, `${new Date(`${u.date}T12:00:00Z`).toLocaleDateString(L === 'en' ? 'en-US' : L, { day: 'numeric', month: 'short' })} · ${G[u.area] ?? u.area} · `,
        el('a', { href: u.link.startsWith('?') ? `index.html${u.link}` : u.link, target: '_top', text: t('open') }))),
    el('button', { type: 'button', class: 'wbtn', text: t('writeAbout'), onclick: () => writeAbout(aboutOf(events.find((e) => e.id === `upd-${u.id}`) ?? { id: `upd-${u.id}`, kind: 'update', words: Object.fromEntries(LANGS.map((l) => [l, u[l] ?? u.en])), link: u.link, group: u.area })) }))));
  pager($('upPager'), upPage, pages, (i) => { upPage = i; renderNews(); });
  const sys = systems(items, { soon: false });
  $('sysList').replaceChildren(...sys.map((g) => el('div', { class: 'rowi', 'data-sys': g.id },
    el('span', { class: 'what' }, el('span', { class: 't1', text: G[g.id] }), el('span', { class: 't2', text: g.items.map((i) => i.name(L)).join(' · ') })),
    el('button', { type: 'button', class: 'wbtn', text: t('writeAbout'), onclick: () => { S.about = null; S.kind = 'group'; S.group = g.id; choiceChanged(); showView('create'); } }))));
}
function writeAbout(about) {
  S.about = about; S.kind = 'about';
  choiceChanged(); showView('create');
}

// ------------------------------------------------------------------ Automations
const AUTO = { trig: 'every', minutes: 360, times: '09:00, 20:00', kinds: ['proposal', 'update'], content: 'same', mode: 'draft', chans: [] };
const minutesLabel = (m) => (m % 60 === 0 ? t('hours', { n: m / 60 }) : t('min', { n: m }));
function whatLabel(c, content) {
  if (content === 'rotate') return t('cRotate');
  const lang = uiLang(c.postLang);
  const G = GROUP_NAME[lang] ?? GROUP_NAME.en;
  if (c.kind === 'about' && c.about) return c.about.title?.[L] ?? c.about.title?.en ?? '';
  if (c.kind === 'item') return items.find((i) => i.key === c.key)?.name(L) ?? c.key;
  if (c.kind === 'group') return G[c.group] ?? c.group;
  return t(c.kind === 'all' ? 'kAll' : 'kLive');
}
function describe(a) {
  const tr = a.trigger;
  const w = tr.type === 'every' ? `${t('every')} ${minutesLabel(tr.minutes)}` : tr.type === 'daily' ? `${t('daily')} ${tr.times.join(', ')}` : `${t('onEvent')}: ${tr.kinds.map((k) => t({ proposal: 'kProposal', saphan: 'kSaphan', update: 'kUpdate', milestone: 'kMilestone' }[k])).join(', ')}`;
  return `${w} · ${a.mode === 'draft' ? t('modeDraft') : `${t('modeAuto')}: ${a.chans.map((c) => CHANNEL_NAME[c]).join(', ')}`}`;
}
function renderAuto() {
  $('autoUses').textContent = t('autoUses', { what: `${whatLabel(choicesNow(), 'same')} · ${POST_LANGS.find(([c]) => c === S.postLang)?.[1] ?? S.postLang}` });
  $('toCreate').textContent = `${t('tCreate')} ←`;
  const [ev, da, on] = $('trigType').children;
  ev.textContent = `${t('every')}…`; da.textContent = `${t('daily')}…`; on.textContent = `${t('onEvent')}…`;
  radio($('trigType'), 'trig', AUTO.trig);
  $('trigEvery').hidden = AUTO.trig !== 'every'; $('trigDaily').hidden = AUTO.trig !== 'daily'; $('trigEvent').hidden = AUTO.trig !== 'event';
  $('everyList').replaceChildren(...EVERY_MINUTES.map((m) => el('button', { type: 'button', role: 'radio', 'data-min': String(m), 'aria-checked': String(m === AUTO.minutes), text: minutesLabel(m), onclick: () => { AUTO.minutes = m; renderAuto(); } })));
  $('times').placeholder = t('timesPh');
  if (!$('times').value) $('times').value = AUTO.times;
  $('trigEvent').replaceChildren(...EVENT_KINDS.map((k) => {
    const box = el('input', { type: 'checkbox', name: `auto-on-${k}` });
    box.checked = AUTO.kinds.includes(k);
    box.addEventListener('change', () => { AUTO.kinds = box.checked ? [...new Set([...AUTO.kinds, k])] : AUTO.kinds.filter((x) => x !== k); renderAuto(); });
    return el('label', { class: 'check' }, box, el('span', { text: t({ proposal: 'kProposal', saphan: 'kSaphan', update: 'kUpdate', milestone: 'kMilestone' }[k]) }));
  }));
  radio($('autoContent'), 'content', AUTO.content);
  radio($('autoMode'), 'mode', AUTO.mode);
  $('autoChans').replaceChildren(...API_CHANNELS.map((id) => chanBox(id, AUTO.chans, (c, v) => { AUTO.chans = v ? [...new Set([...AUTO.chans, c])] : AUTO.chans.filter((x) => x !== c); renderAuto(); })));
  const usable = AUTO.chans.filter(connected);
  const timesOk = parseTimes($('times').value).length > 0;
  lock($('autoStart'), AUTO.trig === 'daily' && !timesOk ? t('whyFields') : AUTO.trig === 'event' && !AUTO.kinds.length ? t('whyFields') : AUTO.mode === 'auto' && !usable.length ? t('whyAutoChan') : null);
  $('autoList').replaceChildren(...(autos.length ? autos.map((a) => {
    const del = el('button', { type: 'button', class: 'x', text: '✕' });
    del.addEventListener('click', () => {
      if (del.classList.contains('sure')) { autos = autos.filter((x) => x.id !== a.id); saveAutos(); renderAuto(); return; }
      del.classList.add('sure'); del.textContent = t('delSure');
      setTimeout(() => { del.classList.remove('sure'); del.textContent = '✕'; }, 4000);
    });
    return el('div', { class: 'rowi', 'data-auto': a.id },
      el('span', { class: 'what' },
        el('span', { class: 't1', text: whatLabel(a.choices, a.content) }),
        el('span', { class: 't2', text: describe(a) }),
        el('span', { class: 't2', text: [a.active && a.nextAt ? `${t('next')} ${when(a.nextAt)}` : '', a.lastRunAt ? `${t('last')} ${when(a.lastRunAt)}` : ''].filter(Boolean).join(' · ') }),
        a.lastError ? el('span', { class: 't2 danger', text: a.lastError }) : null),
      el('button', { type: 'button', class: `toggle${a.active ? ' on' : ''}`, text: a.active ? t('on') : t('off'), onclick: () => {
        a.active = !a.active;
        if (a.active && a.trigger.type !== 'event') a.nextAt = nextRun(a.trigger, Date.now());
        saveAutos(); renderAuto();
      } }),
      del);
  }) : [el('p', { class: 'dim', text: t('autoNone') })]));
}
function startAuto() {
  const trigger = AUTO.trig === 'every' ? { type: 'every', minutes: AUTO.minutes } : AUTO.trig === 'daily' ? { type: 'daily', times: parseTimes($('times').value) } : { type: 'event', kinds: [...AUTO.kinds] };
  const a = {
    id: newId(), active: true, created: Date.now(), trigger, content: AUTO.content, mode: AUTO.mode, chans: AUTO.chans.filter(connected),
    choices: { ...choicesNow() }, look: { format: S.format, aspect: S.aspect, theme: S.theme }, rotate: 0,
    nextAt: trigger.type === 'event' ? 0 : nextRun(trigger, Date.now()), lastRunAt: 0, lastError: null,
  };
  // an event automation starts from what is there now (it posts only what comes after)
  if (trigger.type === 'event') a.seen = newEvents(a, events).seen;
  autos = [a, ...autos];
  saveAutos(); renderAuto();
  flash(true, t('autoStarted'), $('autoMsg'));
}
async function runAuto(a, about = null) {
  let c = { ...a.choices };
  if (about) c = { ...c, kind: 'about', about };
  else if (a.content === 'rotate') {
    const on = items.filter((i) => i.on);
    if (on.length) { const it = on[a.rotate % on.length]; c = { ...c, kind: 'item', key: it.key, group: it.group, about: null }; a.rotate = (a.rotate + 1) % on.length; }
  }
  const p = makePost(c, { ...a.look, photo: null, auto: a.id });
  try {
    if (a.mode === 'draft') { p.review = true; storePost(p); } else {
      const res = await sendPost(p, a.chans.filter(connected), { refresh: true });
      const bad = res.find((r) => !r.ok);
      a.lastError = bad ? `${CHANNEL_NAME[bad.channel]}: ${bad.error}` : null;
    }
  } catch (e) { a.lastError = e.message; }
  a.lastRunAt = Date.now();
}

// ------------------------------------------------------------------ Channels
function renderChannels() {
  const tg = chans.telegram; const dc = chans.discord;
  $('tgState').textContent = tg ? `✓ ${tg.title}` : t('notConnected'); $('tgState').className = `right small${tg ? ' ok' : ' dim'}`;
  $('dcState').textContent = dc ? `✓ ${dc.name}` : t('notConnected'); $('dcState').className = `right small${dc ? ' ok' : ' dim'}`;
  $('tgForm').hidden = !!tg; $('tgOn').hidden = !tg; $('dcForm').hidden = !!dc; $('dcOn').hidden = !dc;
  $('tgToken').placeholder = t('tgToken'); $('tgChat').placeholder = t('tgChat'); $('dcHook').placeholder = t('dcHook');
  for (const id of ['tgToken', 'tgChat', 'dcHook']) $(id).setAttribute('aria-label', $(id).placeholder);
}

// ------------------------------------------------------------------ My posts
let pFilter = 'all';
let pPage = 0;
const FILTERS = ['all', 'draft', 'review', 'scheduled', 'ready', 'done', 'failed'];
function renderPosts() {
  const fname = { all: 'fAll', draft: 'fDraft', review: 'fReview', scheduled: 'fScheduled', ready: 'fReady', done: 'fDone', failed: 'fFailed' };
  const n = (f) => (f === 'all' ? posts.length : posts.filter((p) => stateOf(p) === f).length);
  $('pfilter').replaceChildren(...FILTERS.filter((f) => f === 'all' || n(f)).map((f) => el('button', { type: 'button', role: 'radio', 'data-filter': f, 'aria-checked': String(f === pFilter), text: `${t(fname[f])} ${n(f)}`, onclick: () => { pFilter = f; pPage = 0; renderPosts(); } })));
  const list = posts.filter((p) => pFilter === 'all' || stateOf(p) === pFilter);
  const per = 12;
  const pages = Math.max(1, Math.ceil(list.length / per));
  pPage = Math.min(pPage, pages - 1);
  $('postGrid').replaceChildren(...(list.length ? list.slice(pPage * per, (pPage + 1) * per).map((p) => {
    const st = stateOf(p);
    const del = el('button', { type: 'button', class: 'x', text: t('del') });
    del.addEventListener('click', () => {
      if (del.classList.contains('sure')) { posts = posts.filter((x) => x.id !== p.id); savePosts(); if (post?.id === p.id) openPost(null); reviewBadge(); renderPosts(); return; }
      del.classList.add('sure'); del.textContent = t('delSure');
      setTimeout(() => { del.classList.remove('sure'); del.textContent = t('del'); }, 4000);
    });
    return el('div', { class: 'pcard', 'data-post': p.id },
      p.thumb ? el('img', { src: p.thumb, alt: '', loading: 'lazy' }) : el('div', { class: 'thumb', text: p.format === 'text' ? t('textOnly') : p.headline }),
      el('div', { class: 'body' },
        el('div', { class: 'h', text: p.headline }),
        el('div', { class: 'p', text: p.text.split('\n').filter(Boolean).slice(1, 3).join(' · ') }),
        el('div', { class: 'm' }, el('span', { class: `st st-${st}`, text: t(fname[st]) }),
          ` ${POST_LANGS.find(([c]) => c === p.choices.postLang)?.[1] ?? ''} · ${when(p.updated)}${p.schedule?.status === 'scheduled' ? ` · ⏰ ${when(p.schedule.at)}` : ''}${p.results?.length ? ` · ${p.results.map((r) => `${r.ok ? '✓' : '✕'}${CHANNEL_NAME[r.channel]}`).join(' ')}` : ''}`),
        el('div', { class: 'act' },
          el('button', { type: 'button', class: 'wbtn', text: t('openPost'), onclick: () => { restoreChoices(p); openPost(p); showView('create'); } }),
          el('button', { type: 'button', class: 'link', text: t('copyText'), onclick: async () => { await copyText(fillVars(p.text, live, p.link)); } }),
          del)));
  }) : [el('p', { class: 'dim', text: t('postsNone') })]));
  pager($('postPager'), pPage, pages, (i) => { pPage = i; renderPosts(); });
}
function restoreChoices(p) {
  for (const k of TEXT_KEYS) if (k in p.choices) S[k] = p.choices[k];
  S.about = p.choices.about ?? null;
  fillWhat();
}
async function copyText(s) {
  try { await navigator.clipboard.writeText(s); } catch {
    const ta = el('textarea', {}); ta.value = s; document.body.append(ta); ta.select(); document.execCommand?.('copy'); ta.remove();
  }
  flash(true, t('copied'));
}

// ------------------------------------------------------------------ the clock: schedules and automations (one tab at a time)
function holdLock() {
  const now = Date.now();
  const cur = load(store, LOCK_KEY, null);
  if (cur && cur.id !== TAB_ID && now - cur.at < 90_000) return false;
  save(store, LOCK_KEY, { id: TAB_ID, at: now });
  return load(store, LOCK_KEY, null)?.id === TAB_ID;
}
let ticking = false;
let lastEvents = 0;
async function tick() {
  if (ticking || !holdLock()) return;
  ticking = true;
  try {
    posts = load(store, KEYS.posts, posts); autos = load(store, KEYS.autos, autos); chans = load(store, KEYS.chans, chans);
    const now = Date.now();
    for (const p of duePosts(posts, now)) {
      p.schedule.status = 'sending'; storePost(p);
      await sendPost(p, p.schedule.chans.filter(connected), { refresh: p.schedule.refresh });
      p.schedule.status = 'done'; storePost(p);
      if (post?.id === p.id) { post = p; renderWhere(); }
    }
    for (const a of dueAutos(autos, now)) {
      a.nextAt = nextRun(a.trigger, now);
      await runAuto(a);
    }
    if (now - lastEvents > 120_000) {
      lastEvents = now;
      live = await readLive().catch(() => live);
      await readEvents();
      for (const a of autos.filter((x) => x.active && x.trigger.type === 'event')) {
        const { fresh, seen } = newEvents(a, events);
        a.seen = seen;
        for (const e of fresh.slice(0, 3)) await runAuto(a, aboutOf(e));
      }
      if (S.view === 'news') renderNews();
    }
    saveAutos(); reviewBadge();
    if (S.view === 'auto') renderAuto();
    if (S.view === 'posts') renderPosts();
  } finally { ticking = false; }
}

// ------------------------------------------------------------------ language
function applyLang() {
  document.documentElement.lang = L;
  for (const n of document.querySelectorAll('[data-t]')) n.textContent = t(n.dataset.t);
  $('lang').value = L;
  $('platform').replaceChildren(...PLATFORMS.filter((p) => p.id !== 'discord').map((p) => opt(p.id, p.name ?? t('general'))));
  $('platform').value = S.platform;
  $('headline').placeholder = t('headline'); $('subline').placeholder = t('sub'); $('badge').placeholder = t('badge'); $('text').placeholder = t('text');
  for (const id of ['headline', 'subline', 'badge', 'text']) $(id).setAttribute('aria-label', $(id).placeholder);
  $('enlarge').title = t('enlarge'); $('enlarge').setAttribute('aria-label', t('enlarge'));
  $('vars').replaceChildren(...VARS.map((v) => el('button', { type: 'button', class: 'mini var', title: t('varsTip'), text: `{{${v}}}`, onclick: () => { lastField = 'text'; insert(`{{${v}}}`); } })));
  fillWhat(); renderEdit(); showView(S.view); reviewBadge();
}

// ------------------------------------------------------------------ wiring
const on = (id, fn) => $(id).addEventListener('click', (e) => { if (locked(e.currentTarget)) { flash(false, e.currentTarget.title, $(id === 'autoStart' ? 'autoMsg' : 'msg')); return; } fn(e); });
$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; try { store.setItem(LANG_KEY, L); } catch { /* private */ } applyLang(); });
$('tabs').addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.view; if (v) showView(v); });
$('kinds').addEventListener('click', (e) => { const k = e.target.closest('button')?.dataset.kind; if (k) { S.kind = k; S.about = null; choiceChanged(); } });
$('group').addEventListener('change', () => { S.group = $('group').value; S.key = null; choiceChanged(); });
$('item').addEventListener('change', () => { S.key = $('item').value; choiceChanged(); });
$('postLang').addEventListener('change', () => { S.postLang = $('postLang').value; choiceChanged(); });
$('optSoon').addEventListener('change', () => { S.soon = $('optSoon').checked; choiceChanged(); });
$('aboutClear').addEventListener('click', () => { S.about = null; S.kind = 'item'; choiceChanged(); });
$('photoIn').addEventListener('change', async () => {
  const f = $('photoIn').files?.[0];
  if (!f) return;
  try {
    const bmp = await createImageBitmap(f);
    const s = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const cv = el('canvas'); cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    S.photo = cv.toDataURL('image/jpeg', 0.8);
    $('photoName').textContent = f.name.slice(0, 40);
    if (post) { post.photo = S.photo; dirty = true; redraw(); }
  } catch { flash(false, t('badPhoto')); }
  $('photoIn').value = '';
  fillWhat();
});
$('photoClear').addEventListener('click', () => { S.photo = null; $('photoName').textContent = ''; if (post) { post.photo = null; dirty = true; redraw(); } fillWhat(); });
on('make', () => {
  const p = makePost(choicesNow());
  storePost(p); openPost(p);
});
$('formats').addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.format; if (v) setLook('format', v); });
$('aspects').addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.aspect; if (v) setLook('aspect', v); });
$('themes').addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.theme; if (v) setLook('theme', v); });
$('platform').addEventListener('change', () => { S.platform = $('platform').value; count(); syncState(); keepPrefs(); });
for (const [id, k] of [['optTags', 'tags'], ['optLive', 'live'], ['optHonest', 'honest']]) $(id).addEventListener('change', () => { S[k] = $(id).checked; syncState(); keepPrefs(); });
for (const id of ['headline', 'subline', 'badge', 'text']) {
  $(id).addEventListener('input', edited);
  $(id).addEventListener('focus', () => { lastField = id; });
}
$('enlarge').addEventListener('click', () => { if (!post) return; $('bigImg').src = $('card').toDataURL('image/png'); $('bigImg').alt = post.headline; $('big').showModal(); });
$('emojiPop').replaceChildren(...EMOJI.map((s) => el('button', { type: 'button', text: s, onclick: () => insert(s) })));
$('tagPop').replaceChildren(...[...new Set([...BASE_TAGS, ...GROUPS.flatMap((g) => g.tags)])].map((g) => el('button', { type: 'button', class: 'tag', text: `#${g}`, onclick: () => addTag(`#${g}`) })));
$('emojiBtn').addEventListener('click', () => togglePop($('emojiBtn'), $('emojiPop')));
$('tagBtn').addEventListener('click', () => togglePop($('tagBtn'), $('tagPop')));
$('clearText').addEventListener('click', () => { $('text').value = ''; $('text').focus(); edited(); });
on('save', () => { if (!post) return; storePost(post); dirty = false; flash(true, t('saved')); });
on('rewrite', () => {
  if (!post) return;
  const c = choicesNow();
  const x = composeFor(c);
  Object.assign(post, { choices: { ...c }, headline: x.headline, sub: x.sub, badge: x.badge, text: x.text, link: x.link });
  $('headline').value = post.headline; $('subline').value = post.sub; $('badge').value = post.badge; $('text').value = post.text;
  storePost(post); dirty = false; renderEdit();
});
on('refresh', async () => { await refreshLive(); redraw(); count(); flash(true, t('refreshed')); });
const fileName = () => `zetaphy-${post.choices.kind}${post.choices.kind === 'item' && post.choices.key ? `-${post.choices.key.replace(/\W+/g, '-')}` : post.choices.kind === 'group' ? `-${post.choices.group}` : ''}-${post.aspect}.png`;
on('download', () => {
  $('card').toBlob((b) => {
    if (!b) return;
    const a = el('a', { href: URL.createObjectURL(b), download: fileName() });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }, 'image/png');
});
on('copyImg', async () => {
  try {
    const b = await blobOf(post);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]);
    flash(true, t('copied'));
  } catch { flash(false, t('copyFail')); }
});
on('copyText', () => copyText(fillVars($('text').value, live, post.link)));
on('manage', () => showView('channels'));
on('toAuto', () => showView('auto'));
on('postNow', async () => {
  const btn = $('postNow');
  edited();
  const list = S.chans.filter(connected);
  // A share page (X, Facebook, LINE, Threads) opens only from the click itself: a browser blocks a new tab opened after
  // an await. So the first one opens now; the others (one click opens one tab) stay as links under the button.
  const first = list.find((c) => SHARE_CHANNELS.includes(c));
  if (first) window.open(shareLinks(fillVars(post.text, live, post.link), post.link)[first], '_blank', 'noopener,noreferrer');
  btn.textContent = t('posting'); lock(btn, t('posting'));
  const res = await sendPost(post, list);
  const opened = res.find((r) => r.channel === first);
  if (opened) { opened.opened = true; storePost(post); }
  dirty = false;
  btn.textContent = t('postNow');
  renderWhere();
  const ok = res.every((r) => r.ok);
  flash(ok, !ok ? t('postFail') : first ? t('openedNote', { p: CHANNEL_NAME[first] }) : res.some((r) => r.ready) ? t('readyNote') : t('posted'));
});
$('at').addEventListener('input', renderWhere);
on('schedule', () => {
  edited();
  post.schedule = { at: Date.parse($('at').value), status: 'scheduled', chans: S.chans.filter(connected), refresh: $('refreshAt').checked };
  storePost(post); dirty = false; renderWhere();
});
on('unschedule', () => { if (post?.schedule) { post.schedule = null; storePost(post); renderWhere(); } });
on('toCreate', () => showView('create'));
$('trigType').addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.trig; if (v) { AUTO.trig = v; renderAuto(); } });
$('times').addEventListener('input', () => { AUTO.times = $('times').value; renderAuto(); });
$('autoContent').addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.content; if (v) { AUTO.content = v; renderAuto(); } });
$('autoMode').addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.mode; if (v) { AUTO.mode = v; renderAuto(); } });
on('autoStart', startAuto);
async function connectChannel(which) {
  const box = $(which === 'telegram' ? 'tgMsg' : 'dcMsg');
  try {
    if (which === 'telegram') {
      const token = $('tgToken').value.trim(); const chat = $('tgChat').value.trim();
      if (!validTelegram(token, chat)) return flash(false, t('badTg'), box);
      flash(true, t('checking'), box);
      const title = await telegramChat(fetch, { token, chat });
      chans.telegram = { token, chat, title };
      $('tgToken').value = ''; $('tgChat').value = '';
      flash(true, t('chOk', { name: title }), box);
    } else {
      const hook = $('dcHook').value.trim();
      if (!validDiscord(hook)) return flash(false, t('badDc'), box);
      flash(true, t('checking'), box);
      const name = await discordName(fetch, { hook });
      chans.discord = { hook, name };
      $('dcHook').value = '';
      flash(true, t('chOk', { name }), box);
    }
    saveChans(); renderChannels(); renderWhere();
  } catch (e) { flash(false, e.message, box); }
}
on('tgConnect', () => connectChannel('telegram'));
on('dcConnect', () => connectChannel('discord'));
on('tgOff', () => { delete chans.telegram; S.chans = S.chans.filter((c) => c !== 'telegram'); saveChans(); renderChannels(); renderWhere(); });
on('dcOff', () => { delete chans.discord; S.chans = S.chans.filter((c) => c !== 'discord'); saveChans(); renderChannels(); renderWhere(); });
on('tgTest', async () => { try { await sendTelegram(fetch, chans.telegram, { text: t('testText'), image: null }); flash(true, t('posted'), $('tgMsg')); } catch (e) { flash(false, e.message, $('tgMsg')); } });
on('dcTest', async () => { try { await sendDiscord(fetch, chans.discord, { text: t('testText'), image: null }); flash(true, t('posted'), $('dcMsg')); } catch (e) { flash(false, e.message, $('dcMsg')); } });
document.addEventListener('click', (e) => {
  if (!e.target.closest('.pop, #emojiBtn, #tagBtn')) for (const [b, p] of [[$('emojiBtn'), $('emojiPop')], [$('tagBtn'), $('tagPop')]]) { p.hidden = true; b.setAttribute('aria-expanded', 'false'); }
});
window.addEventListener('storage', (e) => {
  if (e.key === KEYS.posts) { posts = load(store, KEYS.posts, posts); reviewBadge(); if (S.view === 'posts') renderPosts(); }
  if (e.key === KEYS.chans) { chans = load(store, KEYS.chans, chans); renderWhere(); if (S.view === 'channels') renderChannels(); }
});
$('themes').replaceChildren(...Object.entries(THEMES).map(([id, th]) => {
  const b = el('button', { type: 'button', role: 'radio', 'data-theme': id, title: id, 'aria-label': id });
  b.style.background = `linear-gradient(135deg, ${th.bg[1]}, ${th.accent})`;
  return b;
}));
$('postLang').replaceChildren(...POST_LANGS.map(([c, n]) => opt(c, n)));
$('postLang').value = S.postLang;
{ const d = new Date(Date.now() + 3600_000); d.setMinutes(0, 0, 0); $('at').value = new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); }

build();
openPost(posts.find((p) => p.id === prefs.open) ?? null);
if (post) restoreChoices(post);
applyLang();
(async () => {
  try {
    const c = await getJson('hub-config.json');
    const m = c?.mainnet?.chainId === NET.chainId ? c.mainnet : null;
    if (Array.isArray(m?.features)) for (const f of m.features) if (typeof f === 'string') features.add(f);
    routes = (m?.saphan?.routes ?? []).filter((r) => /^0x[0-9a-fA-F]{40}$/.test(r?.vault ?? '') && /^0x[0-9a-fA-F]{40}$/.test(r?.synthetic ?? '') && /^https:\/\//.test(r?.rpc?.[0] ?? ''));
  } catch { /* the built-in list */ }
  build(); fillWhat();
  await refreshLive();
  await readEvents();
  lastEvents = Date.now();
  // event automations see the list first (only what comes after is posted)
  for (const a of autos.filter((x) => x.active && x.trigger?.type === 'event' && !Array.isArray(x.seen))) a.seen = newEvents(a, events).seen;
  saveAutos();
  redraw(); count();
  if (S.view === 'news') renderNews();
  await tick();
  setInterval(tick, 30_000);
})();
