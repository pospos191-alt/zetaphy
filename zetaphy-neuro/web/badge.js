// badge.html: a project gets the HTML / Markdown of its Neuro badge. The page reads only this site's own published
// report (/reports/<chain>/<address>/summary.json, same origin); the badge and the report are the ones the report
// builder wrote (scripts/build-reports.js), so nothing here can make a better badge than the published check.
// Everything shown is set with textContent; no wallet, no other network call.
import { BT } from './badge-i18n.js';

const ORIGIN = 'https://neuro.sawasdeecoin.com';
const CHAINS = ['eth', 'bsc', 'base', 'arbitrum'];
const LEVELS = ['high', 'medium', 'low', 'info'];
const LANGS = Object.keys(BT);
const KEY = 'neuro-lang';
const $ = (id) => document.getElementById(id);
const store = {
  get: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  set: (v) => { try { localStorage.setItem(KEY, v); } catch { /* blocked */ } },
};
const q = new URLSearchParams(location.search);
let L = [q.get('lang'), store.get(), (navigator.language || 'en').slice(0, 2)].find((x) => LANGS.includes(x)) ?? 'en';
const t = (k) => BT[L][k] ?? BT.en[k];

/** The embed snippets for a published report (the same HTML the report page offers). */
export function snippets(chain, address, level) {
  const page = `${ORIGIN}/reports/${chain}/${address}/`;
  const img = `${ORIGIN}/reports/${chain}/${address}/badge.svg`;
  return {
    page, img,
    html: `<a href="${page}"><img src="${img}" alt="Neuro check: ${level}" width="190" height="20"></a>`,
    md: `[![Neuro check: ${level}](${img})](${page})`,
  };
}

function apply() {
  document.documentElement.lang = L;
  $('lang').value = L;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  document.title = t('title');
}

async function lookup(ev) {
  ev?.preventDefault();
  const chain = $('chain').value;
  const address = $('address').value.trim().toLowerCase();
  $('out').hidden = true;
  $('state').replaceChildren();
  if (!CHAINS.includes(chain) || !/^0x[0-9a-f]{40}$/.test(address)) { $('state').textContent = t('bad'); return; }
  let r;
  try { r = await fetch(`/reports/${chain}/${address}/summary.json`, { headers: { accept: 'application/json' } }); } catch { r = null; }
  if (!r || (r.status !== 404 && !r.ok)) { $('state').textContent = t('failed'); return; }
  let j = null;
  if (r.ok) { try { j = await r.json(); } catch { j = null; } }
  if (!j || j.chain !== chain || String(j.address).toLowerCase() !== address || !LEVELS.includes(j.level)) {
    const a = document.createElement('a');
    a.href = `./?chain=${encodeURIComponent(chain)}&address=${address}`;
    a.textContent = t('live');
    $('state').append(t('none'), ' ', a);
    return;
  }
  const s = snippets(chain, address, j.level);
  $('previewLink').href = s.page;
  $('preview').src = `/reports/${chain}/${address}/badge.svg`;
  $('preview').alt = `Neuro check: ${j.level}`;
  $('html').textContent = s.html;
  $('md').textContent = s.md;
  $('out').hidden = false;
}

$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(L); apply(); });
$('form').addEventListener('submit', lookup);
for (const b of document.querySelectorAll('button.copy')) {
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($(b.dataset.for).textContent); b.textContent = t('copied'); } catch { /* select it instead */ getSelection().selectAllChildren($(b.dataset.for)); }
  });
}
apply();
if (CHAINS.includes(q.get('chain'))) $('chain').value = q.get('chain');
if (q.get('address')) { $('address').value = q.get('address'); lookup(); }
