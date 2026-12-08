// neuro-accuracy.html: Neuro's model metrics in the open, from neuro-accuracy.json (build.mjs neuroAccuracy, a copy of
// zetaphy-neuro/ml/metrics.json written by training). Shown as they are, with the weak spots marked and the training's
// own caveat. Texts in 8 languages (neuro-accuracy-i18n.js). Everything shown is set with textContent; stored: only
// the chosen language (the hub's own key).
import { NA } from './neuro-accuracy-i18n.js';

const LANGS = Object.keys(NA);
const LANG_KEY = 'zetaphy-hub:lang';
const WEAK = 0.9; // a family whose recall at 1% false alarms is below this is marked
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } },
};
function startLang() {
  const q = new URLSearchParams(location.search).get('lang');
  if (LANGS.includes(q)) return q;
  const s = store.get(LANG_KEY);
  if (LANGS.includes(s)) return s;
  const n = (navigator.language || 'en').slice(0, 2).toLowerCase();
  return LANGS.includes(n) ? n : 'en';
}
let L = startLang();
let data = null;
const t = (k, vars = {}) => (NA[L][k] ?? NA.en[k] ?? k).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');
/** 0.6624 -> "66.2%", null -> "—" (a missing number is never shown as 0). */
export const pct = (x) => (typeof x === 'number' && Number.isFinite(x) ? `${(Math.round(x * 1000) / 10).toFixed(1)}%` : '—');

function row(cells, weak = false) {
  const tr = document.createElement('tr');
  cells.forEach((c, i) => {
    const td = document.createElement('td');
    td.textContent = c;
    if (i > 0) td.className = 'n';
    if (weak && i === cells.length - 1) td.classList.add('weak');
    tr.append(td);
  });
  return tr;
}

function render() {
  document.documentElement.lang = L;
  $('lang').value = L;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  if (!data) return;
  $('modelBody').textContent = t('modelBody', { id: data.modelId, trees: data.trees ?? '—', features: data.features ?? '—', rows: data.data?.rows ?? '—' });
  const h = data.heldOut;
  $('heldRows').replaceChildren(
    row([t('cases'), String(h.n ?? '—')]),
    row([t('auc'), pct(h.auc)]),
    row([t('recall1'), pct(h.recallAt1Fpr)]),
    row([t('recall5'), pct(h.recallAt5Fpr)]),
  );
  const r = data.real;
  $('realNone').hidden = !!r;
  $('realRows').replaceChildren(...(r ? [
    row([t('cases'), String(r.n ?? '—')]),
    row([t('realMix'), `${r.positives ?? '—'} / ${r.negatives ?? '—'}`]),
    row([t('auc'), pct(r.auc)]),
    row([t('recall1'), pct(r.recallAt1Fpr)]),
    row([t('recall5'), pct(r.recallAt5Fpr)]),
  ] : []));
  $('famRows').replaceChildren(...data.families.map((f) => row([f.name, String(f.n ?? '—'), pct(f.recallAt1Fpr)], typeof f.recallAt1Fpr === 'number' && f.recallAt1Fpr < WEAK)));
  const a = data.alarm;
  $('alarmRows').replaceChildren(...(a ? [row([t('rulesRow'), pct(a.rules.recall), pct(a.rules.fpr)]), row([t('combinedRow'), pct(a.combined.recall), pct(a.combined.fpr)])] : []));
  $('caveat').textContent = data.caveat;
}

$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(LANG_KEY, L); render(); });
render();
fetch(new URL('neuro-accuracy.json', location.href), { cache: 'no-cache' })
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
  .then((d) => { data = d; $('body').hidden = false; $('state').textContent = ''; render(); })
  .catch(() => { $('state').textContent = t('noData'); });
