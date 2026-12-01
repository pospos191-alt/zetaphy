// ai.html, "Use ZETAPHY AI": every way to use Neuro (the web, the add-on, MCP, JSON/SDK/RSS, contracts, other
// chains) on one page. Texts in 8 languages (ai-i18n.js); the code samples are in the page. No wallet, no network
// call: only the chosen language is stored (the hub's own key). Everything shown is set with textContent.
import { AT } from './ai-i18n.js';

const LANGS = Object.keys(AT);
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
const t = (k) => AT[L][k] ?? AT.en[k] ?? k;

function applyLang() {
  document.documentElement.lang = L;
  $('lang').value = L;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
}
$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(LANG_KEY, L); applyLang(); });
applyLang();
