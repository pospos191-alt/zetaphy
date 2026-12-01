// swd.html, "SWD, the SAWASDEE coin": the one official mint, the official links, the safety rules and the airdrop link.
// Texts in 8 languages (swd-i18n.js); the mint and the links are in the page. No wallet and no network call: the only
// things stored are the chosen language (the hub's own key), and "Copy" writes the mint to the clipboard.
import { SW } from './swd-i18n.js';

const LANGS = Object.keys(SW);
const LANG_KEY = 'zetaphy-hub:lang';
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
const t = (k) => SW[L][k] ?? SW.en[k] ?? k;

function applyLang() {
  document.documentElement.lang = L;
  $('lang').value = L;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  $('copyState').textContent = '';
}
$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(LANG_KEY, L); applyLang(); });
$('copy').addEventListener('click', async () => {
  const mint = $('mint').textContent.trim();
  try {
    await navigator.clipboard.writeText(mint);
    $('copyState').textContent = t('copied');
  } catch {
    // no clipboard (permission, old browser): select the mint so the person can copy it themselves
    const r = document.createRange();
    r.selectNodeContents($('mint'));
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }
});
applyLang();
