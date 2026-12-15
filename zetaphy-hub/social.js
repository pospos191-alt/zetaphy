// The social post page (social.html): pick a capability, a system, everything, or the chain live; get the post's
// text (fitted to the network) and its picture (drawn here on a canvas); copy, download or open a network's share box.
//
// Everything it says comes from the hub itself and the chain, so it updates without a change here:
//   - the capabilities: the hub's tabs and modes (tabs.js) and their words (i18n.js), plus social-i18n.js EXTRAS
//   - what is on mainnet: network.js features + hub-config.json `mainnet.features` (what the build found deployed)
//   - live numbers: ZETAPHY mainnet's RPC (block, block time, validators) and Saphan's paused() on both ends
// Nothing is posted for anyone and nothing is sent to us; the page only reads the chain.
import { NETWORKS } from './network.js';
import { getJson, rpcCall } from './rpc.js';
import { TABS, MODE_SETS, ICONS } from './tabs.js';
import { TEXT, TAB_TEXT } from './i18n.js';
import { catalog, systems, compose, lengthFor, limitOf, shareLinks } from './social-core.js';
import { UI, GROUP_NAME, PLATFORMS } from './social-i18n.js';

const NET = NETWORKS.mainnet;
const LANGS = Object.keys(UI);
const LANG_KEY = 'zetaphy-hub:lang';
const PREFS_KEY = 'zetaphy-hub:social';
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
let L = [new URLSearchParams(location.search).get('lang'), store.get(LANG_KEY), (navigator.language || 'en').slice(0, 2)].find((x) => LANGS.includes(x)) ?? 'en';
const t = (key, v = {}) => (UI[L][key] ?? UI.en[key] ?? key).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
const POST_LANGS = [['th', 'ไทย'], ['en', 'English'], ['th_en', 'ไทย + EN'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어'], ['vi', 'Tiếng Việt'], ['es', 'Español'], ['ru', 'Русский']];
const ASPECTS = { landscape: [1200, 675], square: [1080, 1080], portrait: [1080, 1350] };
const THEMES = {
  violet: { bg: ['#0b0a1a', '#1d1650'], accent: '#8b7cff', fg: '#ffffff', muted: '#c9c3ff' },
  gold: { bg: ['#0d0b05', '#2d2205'], accent: '#f0b90b', fg: '#ffffff', muted: '#f5dc8c' },
  teal: { bg: ['#03110f', '#073a33'], accent: '#2dd4bf', fg: '#ffffff', muted: '#a7f3e8' },
  light: { bg: ['#fbfaff', '#e7e3ff'], accent: '#5b4bff', fg: '#14121f', muted: '#4a4566' },
};

const saved = (() => { try { return JSON.parse(store.get(PREFS_KEY) ?? '{}') ?? {}; } catch { return {}; } })();
const S = {
  kind: ['item', 'group', 'all', 'live'].includes(saved.kind) ? saved.kind : 'item',
  group: saved.group ?? null, key: saved.key ?? null,
  postLang: POST_LANGS.some(([c]) => c === saved.postLang) ? saved.postLang : (L === 'th' ? 'th' : L),
  platform: PLATFORMS.some((p) => p.id === saved.platform) ? saved.platform : 'general',
  aspect: ASPECTS[saved.aspect] ? saved.aspect : 'landscape',
  theme: THEMES[saved.theme] ? saved.theme : 'violet',
  tags: saved.tags !== false, live: saved.live !== false, honest: saved.honest !== false, soon: saved.soon === true,
};
const keep = () => store.set(PREFS_KEY, JSON.stringify({ kind: S.kind, group: S.group, key: S.key, postLang: S.postLang, platform: S.platform, aspect: S.aspect, theme: S.theme, tags: S.tags, live: S.live, honest: S.honest, soon: S.soon }));

let features = new Set(Object.entries(NET.features ?? {}).filter(([, on]) => on === true).map(([f]) => f));
let routes = [];
let items = [];
let live = null; // null: not read (or nothing answered)
let post = null;
let edited = false;

const text = (l, k) => TEXT[l]?.[k] ?? TEXT.en[k] ?? k;
function build() {
  items = catalog({ tabs: TABS, modeSets: MODE_SETS, tabText: (l) => TAB_TEXT[l] ?? TAB_TEXT.en, text, features });
}
const uiLang = () => (S.postLang === 'th_en' ? 'th' : S.postLang);

// ------------------------------------------------------------------ live numbers (only what the chain answers)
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

// ------------------------------------------------------------------ the picture
const iconCache = new Map();
function icon(name, color) {
  const k = `${name}|${color}`;
  if (!iconCache.has(k)) {
    const img = new Image();
    const body = ICONS[name] ?? ICONS.home;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`)}`;
    img.onload = () => draw();
    iconCache.set(k, img);
  }
  return iconCache.get(k);
}
const logo = new Image();
logo.src = 'zetaphy-256.png';
logo.onload = () => draw();
const FONT = 'system-ui, -apple-system, "Segoe UI", "Noto Sans Thai", "Noto Sans", "Noto Sans CJK SC", sans-serif';
function wrap(ctx, s, maxW, maxLines) {
  const words = /[぀-ヿ㐀-鿿가-힯฀-๿]/.test(s) && !/\s/.test(s.trim()) ? [...s] : s.split(/(\s+)/);
  const out = [];
  let line = '';
  for (const w of words) {
    const test = line + w;
    if (ctx.measureText(test).width > maxW && line.trim()) {
      out.push(line.trim());
      line = w.trimStart();
      if (out.length === maxLines) break;
    } else line = test;
  }
  if (out.length < maxLines && line.trim()) out.push(line.trim());
  // a word longer than the line (Thai has no spaces): cut by characters
  return out.flatMap((l) => {
    if (ctx.measureText(l).width <= maxW) return [l];
    const parts = []; let cur = '';
    for (const ch of l) { if (ctx.measureText(cur + ch).width > maxW && cur) { parts.push(cur); cur = ch; } else cur += ch; }
    if (cur) parts.push(cur);
    return parts;
  }).slice(0, maxLines);
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function draw() {
  if (!post) return;
  const cv = $('card');
  const [W, H] = ASPECTS[S.aspect];
  if (cv.width !== W) cv.width = W;
  if (cv.height !== H) cv.height = H;
  const ctx = cv.getContext('2d');
  const th = THEMES[S.theme];
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, th.bg[0]); g.addColorStop(1, th.bg[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.1, 0, W * 0.85, H * 0.1, W * 0.6);
  glow.addColorStop(0, `${th.accent}55`); glow.addColorStop(1, `${th.accent}00`);
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  const P = Math.round(W * 0.06);
  const u = W / 1200;
  // top: the logo and name, the badge (the system)
  if (logo.complete && logo.naturalWidth) ctx.drawImage(logo, P, P, 64 * u, 64 * u);
  ctx.fillStyle = th.fg; ctx.font = `800 ${30 * u}px ${FONT}`; ctx.textBaseline = 'middle';
  ctx.fillText('ZETAPHY', P + 78 * u, P + 32 * u);
  if (post.badge) {
    ctx.font = `700 ${22 * u}px ${FONT}`;
    const bw = ctx.measureText(post.badge).width + 36 * u;
    roundRect(ctx, W - P - bw, P + 12 * u, bw, 42 * u, 21 * u); ctx.fillStyle = th.accent; ctx.fill();
    ctx.fillStyle = S.theme === 'light' ? '#fff' : '#0b0a1a'; ctx.fillText(post.badge, W - P - bw + 18 * u, P + 33 * u);
  }
  // the headline (the edited one), the status line
  let y = P + 120 * u;
  ctx.textBaseline = 'top';
  ctx.fillStyle = th.fg; ctx.font = `800 ${58 * u}px ${FONT}`;
  for (const l of wrap(ctx, $('headline').value || post.headline, W - 2 * P, 3)) { ctx.fillText(l, P, y); y += 70 * u; }
  ctx.fillStyle = th.accent; ctx.font = `700 ${30 * u}px ${FONT}`;
  for (const l of wrap(ctx, post.sub, W - 2 * P, 2)) { ctx.fillText(l, P, y + 6 * u); y += 42 * u; }
  y += 24 * u;
  const bottom = H - P - 70 * u;
  if (post.tiles.length > 1) {
    // the systems / capabilities as tiles
    const cols = W > H ? 3 : 2;
    const tw = (W - 2 * P - (cols - 1) * 16 * u) / cols; const tH = 64 * u;
    const rows = Math.max(1, Math.floor((bottom - y + 16 * u) / (tH + 16 * u)));
    post.tiles.slice(0, cols * rows).forEach((tile, i) => {
      const x = P + (i % cols) * (tw + 16 * u); const ty = y + Math.floor(i / cols) * (tH + 16 * u);
      roundRect(ctx, x, ty, tw, tH, 14 * u); ctx.fillStyle = S.theme === 'light' ? '#ffffffcc' : '#ffffff14'; ctx.fill();
      ctx.strokeStyle = `${th.accent}66`; ctx.lineWidth = 2 * u; ctx.stroke();
      const ic = icon(tile.icon, th.accent);
      if (ic.complete && ic.naturalWidth) ctx.drawImage(ic, x + 14 * u, ty + 14 * u, 36 * u, 36 * u);
      ctx.fillStyle = tile.soon ? th.muted : th.fg; ctx.font = `600 ${22 * u}px ${FONT}`; ctx.textBaseline = 'middle';
      const label = wrap(ctx, `${tile.label}${tile.soon ? ' ⏳' : ''}`, tw - 70 * u, 1)[0] ?? '';
      ctx.fillText(label, x + 60 * u, ty + tH / 2);
      ctx.textBaseline = 'top';
    });
  } else {
    // one capability: its icon and its points
    const tile = post.tiles[0];
    if (tile) { const ic = icon(tile.icon, th.accent); if (ic.complete && ic.naturalWidth) ctx.drawImage(ic, W - P - 120 * u, y - 10 * u, 120 * u, 120 * u); }
    ctx.fillStyle = th.muted; ctx.font = `500 ${28 * u}px ${FONT}`;
    for (const p of post.points) {
      for (const l of wrap(ctx, p, W - 2 * P - (tile ? 140 * u : 0), 3)) { if (y + 36 * u > bottom) break; ctx.fillText(l, P, y); y += 38 * u; }
      y += 10 * u;
      if (y > bottom) break;
    }
  }
  // the foot: the link
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = th.accent; ctx.fillRect(P, H - P - 46 * u, 60 * u, 4 * u);
  ctx.fillStyle = th.fg; ctx.font = `700 ${26 * u}px ${FONT}`;
  ctx.fillText(post.link.replace(/^https:\/\//, '').replace(/\/$/, ''), P, H - P);
  cv.setAttribute('aria-label', `${$('headline').value || post.headline}. ${post.sub}`);
}

// ------------------------------------------------------------------ the form
const opt = (value, label) => { const o = document.createElement('option'); o.value = value; o.textContent = label; return o; };
function fillLists() {
  const G = GROUP_NAME[uiLang()] ?? GROUP_NAME.en;
  const sys = systems(items, { soon: S.soon });
  if (!sys.some((g) => g.id === S.group)) S.group = sys[0]?.id ?? null;
  $('group').replaceChildren(...sys.map((g) => opt(g.id, `${G[g.id]} (${g.items.length})`)));
  $('group').value = S.group;
  const inGroup = (sys.find((g) => g.id === S.group)?.items ?? []);
  if (!inGroup.some((i) => i.key === S.key)) S.key = inGroup[0]?.key ?? null;
  $('item').replaceChildren(...inGroup.map((i) => opt(i.key, `${i.name(uiLang())}${i.on ? '' : ` (${t('soonTag')})`}`)));
  $('item').value = S.key;
  $('groupRow').hidden = !['item', 'group'].includes(S.kind);
  $('itemRow').hidden = S.kind !== 'item';
  for (const b of $('kinds').children) b.setAttribute('aria-checked', String(b.dataset.kind === S.kind));
  for (const b of $('aspects').children) b.setAttribute('aria-checked', String(b.dataset.aspect === S.aspect));
  for (const b of $('themes').children) b.setAttribute('aria-checked', String(b.dataset.theme === S.theme));
}
function write() {
  fillLists();
  post = compose({ items, kind: S.kind, key: S.key, group: S.group, lang: S.postLang, platform: S.platform, tags: S.tags, live: S.live ? live : null, honest: S.honest, soon: S.soon });
  $('headline').value = post.headline;
  $('text').value = post.text;
  edited = false;
  count(); links(); draw(); keep();
}
function count() {
  const n = lengthFor(S.platform, $('text').value);
  const max = limitOf(S.platform);
  const c = $('count');
  c.textContent = max ? t('chars', { n, max }) : t('charsFree', { n });
  c.className = `count${max && n > max ? ' bad' : ''}`;
  $('shareState').textContent = max && n > max ? t('over', { p: PLATFORMS.find((p) => p.id === S.platform).name }) : '';
  $('shareState').className = `state${max && n > max ? ' bad' : ''}`;
}
function links() {
  const L2 = shareLinks($('text').value, post.link);
  $('nets').replaceChildren(...PLATFORMS.filter((p) => L2[p.id]).map((p) => {
    const a = document.createElement('a');
    a.href = L2[p.id]; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = p.name; a.dataset.net = p.id;
    return a;
  }));
}

function applyLang() {
  document.documentElement.lang = L;
  for (const n of document.querySelectorAll('[data-t]')) n.textContent = t(n.dataset.t);
  $('lang').value = L;
  $('platform').replaceChildren(...PLATFORMS.map((p) => opt(p.id, p.name ?? t('general'))));
  $('platform').value = S.platform;
  write();
}

$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(LANG_KEY, L); applyLang(); });
$('kinds').addEventListener('click', (e) => { const k = e.target.closest('button')?.dataset.kind; if (k) { S.kind = k; write(); } });
$('aspects').addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.aspect; if (a) { S.aspect = a; fillLists(); draw(); keep(); } });
$('themes').addEventListener('click', (e) => { const x = e.target.closest('button')?.dataset.theme; if (x) { S.theme = x; fillLists(); draw(); keep(); } });
$('group').addEventListener('change', () => { S.group = $('group').value; S.key = null; write(); });
$('item').addEventListener('change', () => { S.key = $('item').value; write(); });
$('postLang').addEventListener('change', () => { S.postLang = $('postLang').value; write(); });
$('platform').addEventListener('change', () => { S.platform = $('platform').value; write(); });
for (const [id, k] of [['optTags', 'tags'], ['optLive', 'live'], ['optHonest', 'honest'], ['optSoon', 'soon']]) {
  $(id).checked = S[k];
  $(id).addEventListener('change', () => { S[k] = $(id).checked; write(); });
}
$('headline').addEventListener('input', () => draw());
$('text').addEventListener('input', () => { edited = true; count(); links(); });
$('regen').addEventListener('click', async () => { await refreshLive(); write(); });
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('text').value); } catch { $('text').select(); document.execCommand?.('copy'); }
  $('shareState').textContent = t('copied'); $('shareState').className = 'state ok';
});
const fileName = () => `zetaphy-${S.kind}${S.kind === 'item' && S.key ? `-${S.key.replace(/\W+/g, '-')}` : S.kind === 'group' ? `-${S.group}` : ''}-${S.aspect}.png`;
$('download').addEventListener('click', () => {
  $('card').toBlob((b) => {
    if (!b) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = fileName();
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }, 'image/png');
});
if (navigator.share) {
  $('native').hidden = false;
  $('native').addEventListener('click', () => {
    $('card').toBlob(async (b) => {
      const files = b ? [new File([b], fileName(), { type: 'image/png' })] : [];
      const data = { text: $('text').value, ...(files.length && navigator.canShare?.({ files }) ? { files } : {}) };
      try { await navigator.share(data); } catch { /* cancelled */ }
    }, 'image/png');
  });
}
$('themes').replaceChildren(...Object.entries(THEMES).map(([id, th]) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'sw'; b.dataset.theme = id; b.title = id; b.setAttribute('aria-label', id);
  b.style.background = `linear-gradient(135deg, ${th.bg[1]}, ${th.accent})`;
  return b;
}));
$('postLang').replaceChildren(...POST_LANGS.map(([c, n]) => opt(c, n)));
$('postLang').value = S.postLang;

async function refreshLive() {
  $('liveState').textContent = t('loading'); $('liveState').className = 'state';
  live = await readLive().catch(() => null);
  $('liveState').textContent = live ? '' : t('noLive');
  $('liveState').className = `state${live ? '' : ' bad'}`;
}

build();
applyLang();
(async () => {
  try {
    const c = await getJson('hub-config.json');
    const m = c?.mainnet?.chainId === NET.chainId ? c.mainnet : null;
    if (Array.isArray(m?.features)) for (const f of m.features) if (typeof f === 'string') features.add(f);
    routes = (m?.saphan?.routes ?? []).filter((r) => /^0x[0-9a-fA-F]{40}$/.test(r?.vault ?? '') && /^0x[0-9a-fA-F]{40}$/.test(r?.synthetic ?? '') && /^https:\/\//.test(r?.rpc?.[0] ?? ''));
  } catch { /* the built-in list */ }
  build();
  if (!edited) write();
  await refreshLive();
  if (!edited) write(); else draw();
})();
