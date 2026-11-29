// build.html, "Build on ZETAPHY": the developer page. Texts in 8 languages (build-i18n.js); the code samples are in
// the page. One wallet action only: "Add ZETAPHY to <wallet>" sends exactly network.js addChainParams. Stored: the
// chosen language (the hub's own key). Everything shown is set with textContent.
import { NETWORKS, addChainParams } from './network.js';
import { discoverWallets } from './wallet/wallets.js';
import { BT } from './build-i18n.js';

const NET = NETWORKS.mainnet;
const LANGS = Object.keys(BT);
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
const t = (k, vars = {}) => (BT[L][k] ?? BT.en[k] ?? k).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');
const say = (text, cls = '') => { $('addState').textContent = text; $('addState').className = `state ${cls}`.trim(); };

const wallets = discoverWallets(window, () => renderWallets());
function renderWallets() {
  const list = wallets.list();
  $('wallets').replaceChildren(...list.map((w) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t('add', { w: w.name });
    b.addEventListener('click', async () => {
      try { await w.provider.request({ method: 'wallet_addEthereumChain', params: [addChainParams(NET)] }); say(t('added'), 'ok'); } catch (e) { say(String(e?.message ?? e).slice(0, 160), 'bad'); }
    });
    return b;
  }));
  if (!list.length) say(t('noWallet'));
}

function applyLang() {
  document.documentElement.lang = L;
  $('lang').value = L;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  renderWallets();
}
$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(LANG_KEY, L); applyLang(); });
applyLang();
