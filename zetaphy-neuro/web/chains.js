// Chain Scanner page: the daily scan (../chains/chains.json, written by scripts/build-chains.js) plus a live scan
// of any chain from this browser (src/chainscan.js: read-only calls to the chain's own public endpoints).
// Everything shown is set with textContent; links are https only.
import { LANGS, pickLang } from '../src/explain.js';
import { scanChain, scanRpcUrl, capabilities, summary, usableUrl, EVM_FEATURES, KNOWN_CONTRACTS } from '../src/chainscan.js';
import { UI, CAP } from './chains-i18n.js';

const $ = (id) => document.getElementById(id);
const PAGE = 40;
const DATA_URL = '../chains/chains.json';
let lang = 'en';
try { lang = pickLang(localStorage.getItem('neuro-lang') ?? 'en'); } catch { /* storage blocked */ }
let data = null;
let shown = PAGE;
const t = () => UI[lang] ?? UI.en;
const fmt = (n) => (n == null ? '–' : new Intl.NumberFormat(lang).format(n));
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m));

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
  }
  for (const c of kids) if (c != null) e.append(c);
  return e;
}
const link = (url, label) => (url && usableUrl(url) ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: label }) : null);

const stateOf = (rec) => (!rec.scan?.ok ? 'down' : rec.scan.live === 'stalled' ? 'stalled' : 'live');
const idText = (rec) => (rec.family === 'evm' ? `chain ${rec.id}` : String(rec.id));

function card(rec, open = false) {
  const st = stateOf(rec);
  const s = rec.scan ?? {};
  const meta = el('span', { class: 'meta' });
  const add = (label, value) => { if (value != null && value !== '') meta.append(el('span', { text: `${label}: ${value}` })); };
  if (s.ok) {
    add(t().height, fmt(s.height));
    if (s.blockTime != null) add(t().blockTime, `${s.blockTime} ${t().sec}`);
    if (rec.family === 'evm' && s.gasGwei != null) add(t().gas, `${s.gasGwei} ${t().gwei}`);
    if (rec.family === 'cosmos' && s.validators != null) add(t().validators, fmt(s.validators));
  } else if (s.error) {
    add(t().error, s.error);
  }
  const caps = el('span', { class: 'caps' }, ...capabilities(rec).map((c) => el('span', { text: CAP[c] ?? c })));
  const head = el('summary', {},
    el('span', {}, el('span', { class: 'nm', text: rec.name ?? idText(rec) }), ' ', el('span', { class: 'id', text: `${idText(rec)}${rec.symbol ? ` · ${rec.symbol}` : ''}${rec.testnet ? ' · testnet' : ''}` })),
    el('span', { class: `pill ${st}`, text: t()[st] }),
    meta, caps);
  const d = el('details', { class: 'chain', 'data-key': rec.key }, head);
  d.addEventListener('toggle', () => { if (d.open && !d.querySelector('.body')) d.append(body(rec, d)); });
  if (open) { d.open = true; }
  return d;
}

function yn(label, v) {
  const cls = v === true ? 'yes' : v === false ? 'no' : 'unk';
  return el('span', { class: cls }, `${label}: `, el('b', { text: v === true ? t().yes : v === false ? t().notSeen : t().unknown }));
}

function body(rec, details) {
  const s = rec.scan ?? {};
  const dl = el('dl');
  const row = (k, v) => { if (v != null && v !== '') dl.append(el('dt', { text: k }), el('dd', {}, v)); };
  if (s.ok) {
    row(t().height, fmt(s.height));
    row(t().blockTime, s.blockTime != null ? `${s.blockTime} ${t().sec}` : null);
    row(t().txs, s.txs != null ? fmt(s.txs) : null);
    if (rec.family === 'evm') row(t().gas, s.gasGwei != null ? `${s.gasGwei} ${t().gwei}` : null);
    if (rec.family === 'cosmos') {
      row(t().sdk, s.sdk ?? rec.registry?.sdk ?? null);
      row(t().app, s.app);
      row(t().validators, s.validators != null ? fmt(s.validators) : null);
      row(t().ibc, s.ibcChannels != null ? fmt(s.ibcChannels) : null);
    }
    row(t().via, s.rpc);
  } else {
    row(t().error, el('span', { class: 'err', text: s.error ?? '' }));
  }
  if (rec.parent) row('L2', fill(t().l2Of, { id: rec.parent.id }));
  if (rec.stalledSince) row(t().stalled, fill(t().stalledSince, { d: rec.stalledSince }));
  row(t().firstSeen, rec.firstSeen ?? null);
  row(t().lastSeen, rec.lastSeen ?? null);
  row(t().explorer, link(rec.explorer, rec.explorer));
  row(t().site, link(rec.info, rec.info));
  const out = el('div', { class: 'body' }, dl);
  if (rec.family === 'evm' && s.ok) {
    out.append(el('h3', { text: t().features }), el('div', { class: 'yn' }, ...EVM_FEATURES.map((f) => yn(CAP[f], s.features?.[f]))));
    out.append(el('h3', { text: t().contracts }), el('div', { class: 'yn' }, ...Object.keys(KNOWN_CONTRACTS).map((k) => yn(CAP[k], s.contracts?.[k]))));
  }
  if (rec.family === 'cosmos' && s.ok && Array.isArray(s.modules)) {
    out.append(el('h3', { text: t().modules }), el('p', { class: 'muted', text: s.modules.join(', ') }));
  }
  if ((rec.rpcs ?? rec.rest ?? []).length) {
    const b = el('button', { type: 'button', class: 'small', text: t().rescan });
    b.addEventListener('click', async () => {
      b.disabled = true; b.textContent = t().scanning;
      rec.scan = await scanChain(rec);
      details.replaceWith(card(rec, true));
    });
    out.append(el('div', {}, b));
  }
  return out;
}

function matches(rec) {
  const q = $('q').value.trim().toLowerCase();
  if (q && !`${rec.name} ${rec.id} ${rec.symbol ?? ''}`.toLowerCase().includes(q)) return false;
  if ($('fFamily').value && rec.family !== $('fFamily').value) return false;
  const net = $('fNet').value;
  if (net === 'mainnet' && rec.testnet) return false;
  if (net === 'testnet' && !rec.testnet) return false;
  if ($('fStatus').value && stateOf(rec) !== $('fStatus').value) return false;
  if ($('fCap').value && !capabilities(rec).includes($('fCap').value)) return false;
  return true;
}

const ORDER = { live: 0, stalled: 1, down: 2 };
function renderList() {
  const list = $('list');
  list.replaceChildren();
  if (!data) return;
  const hits = data.chains.filter(matches).sort((a, b) => ORDER[stateOf(a)] - ORDER[stateOf(b)] || (b.scan?.txs ?? -1) - (a.scan?.txs ?? -1) || a.name.localeCompare(b.name));
  for (const rec of hits.slice(0, shown)) list.append(card(rec));
  $('shown').textContent = hits.length ? fill(t().shown, { n: fmt(Math.min(shown, hits.length)), total: fmt(hits.length) }) : t().noMatch;
  $('more').hidden = hits.length <= shown;
}

function renderChanges() {
  const ul = $('changes');
  ul.replaceChildren();
  const items = (data?.changes ?? []).slice(0, 40);
  if (!items.length) { ul.append(el('li', { class: 'muted', text: t().noChanges })); return; }
  const byKey = new Map(data.chains.map((c) => [c.key, c]));
  for (const c of items) {
    const rec = byKey.get(c.key);
    const what = `${t().kind[c.kind] ?? c.kind}${c.detail ? ` ${CAP[c.detail] ?? c.detail}` : ''}`;
    ul.append(el('li', { text: `${c.date} · ${rec?.name ?? c.key} — ${what}` }));
  }
}

function renderStatic() {
  const u = t();
  document.documentElement.lang = lang;
  $('lang').value = lang;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = u[e.dataset.t];
  $('q').placeholder = u.search;
  $('scanIn').placeholder = u.scanHint;
  const opts = (sel, labels) => { for (const o of $(sel).options) if (labels[o.value] != null) o.textContent = labels[o.value]; };
  opts('fFamily', { '': u.all, evm: u.evm, cosmos: u.cosmos });
  opts('fNet', { '': u.all, mainnet: u.mainnet, testnet: u.testnet });
  opts('fStatus', { '': u.all, live: u.live, stalled: u.stalled, down: u.down });
  opts('fCap', { '': u.anyCap });
  if (data) {
    const s = data.counts ?? summary(data.chains);
    $('nChains').textContent = fmt(s.total);
    $('nLive').textContent = fmt(s.live);
    $('nStalled').textContent = fmt(s.stalled);
    $('nDown').textContent = fmt(s.unreachable);
    $('scanned').textContent = new Date(data.scannedAt).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';
  }
}

function render() { renderStatic(); renderList(); renderChanges(); }

function findChain(q) {
  if (!data) return null;
  const s = q.trim().toLowerCase();
  return data.chains.find((c) => String(c.id).toLowerCase() === s || c.name.toLowerCase() === s)
    ?? data.chains.find((c) => `${c.name} (${idText(c)})`.toLowerCase() === s) ?? null;
}

$('scanForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const q = $('scanIn').value.trim();
  const out = $('scanOut');
  const btn = $('scanBtn');
  out.replaceChildren(el('p', { class: 'muted', text: t().scanning }));
  btn.disabled = true;
  try {
    const known = findChain(q);
    if (known) {
      const rec = { ...known, scan: await scanChain(known) };
      out.replaceChildren(card(rec, true));
    } else if (/^https:\/\//i.test(q)) {
      const scan = await scanRpcUrl(q);
      if (!scan.ok) { out.replaceChildren(el('p', { class: 'err', text: `${t().error}: ${scan.error}` })); return; }
      const listed = data?.chains.find((c) => c.family === scan.family && String(c.id) === String(scan.id));
      const rec = listed ? { ...listed, scan } : { key: `${scan.family}:${scan.id}`, family: scan.family, id: scan.id, name: new URL(q).hostname, scan, rpcs: scan.family === 'evm' ? [q] : undefined, rest: scan.family === 'cosmos' ? [q] : undefined };
      out.replaceChildren(card(rec, true));
    } else {
      out.replaceChildren(el('p', { class: 'err', text: t().notFound }));
    }
  } finally {
    btn.disabled = false;
  }
});

for (const id of ['q', 'fFamily', 'fNet', 'fStatus', 'fCap']) $(id).addEventListener('input', () => { shown = PAGE; renderList(); });
$('more').addEventListener('click', () => { shown += PAGE; renderList(); });
for (const [code, L] of Object.entries(LANGS)) $('lang').add(new Option(L.NAME, code));
$('lang').addEventListener('change', () => {
  lang = pickLang($('lang').value);
  try { localStorage.setItem('neuro-lang', lang); } catch { /* storage blocked */ }
  render();
});
for (const c of Object.keys(CAP)) $('fCap').add(new Option(CAP[c], c));

async function load() {
  try {
    const res = await fetch(DATA_URL, { cache: 'no-cache' });
    if (!res.ok) throw new Error(String(res.status));
    const json = await res.json();
    if (!Array.isArray(json?.chains)) throw new Error('shape');
    data = json;
    const names = $('chainNames');
    for (const c of data.chains) if (!c.testnet && c.scan?.ok) names.append(new Option(`${c.name} (${idText(c)})`));
    $('status').textContent = '';
  } catch {
    $('status').textContent = t().noData;
  }
  render();
}
render();
load();
