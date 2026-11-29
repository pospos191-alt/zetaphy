// create-token.html: anyone creates a SafeToken on ZETAPHY mainnet from their own wallet (zetaphy-create's
// SafeTokenFactory, address in create-token-config.json written by build.mjs from zetaphy-create/deployments/3659.json;
// without it the page says creation opens soon). The form is checked with the factory's own rules first, the
// transaction is simulated with eth_call before the wallet is asked, the wallet must be on chain 3659 (switched or
// added first; nothing is sent from another chain), and the token address is read from the factory's own
// TokenCreated log. Everything shown is set with textContent. Stored: only the chosen language.
import { NETWORKS, addChainParams } from './network.js';
import { getJson, rpcCall } from './rpc.js';
import { discoverWallets, openInAppLinks } from './wallet/wallets.js';
import { readForm, createCall, tokenFromReceipt, factoryOf, tokenLinks, watchParams } from './create-token-core.js';
import { CT } from './create-token-i18n.js';

const NET = NETWORKS.mainnet;
const LANGS = Object.keys(CT);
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
const t = (k, vars = {}) => (CT[L][k] ?? CT.en[k] ?? k).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');
const say = (el, text, cls = '') => { el.textContent = text; el.className = `state ${cls}`.trim(); };

let factory = null;
let busy = false;
let made = null; // { token, symbol }
const config = getJson(new URL('create-token-config.json', location.href).href).then(factoryOf, () => null);

function form() { return readForm({ name: $('name').value, symbol: $('symbol').value, supply: $('supply').value }); }

function renderForm() {
  const f = form();
  say($('formState'), f.error ? t(f.error) : '', f.error ? 'bad' : '');
  return f;
}

const wallets = discoverWallets(window, () => renderWallets());
function renderWallets() {
  const list = wallets.list();
  $('notOpen').hidden = !!factory;
  $('wallets').replaceChildren(...(factory ? list : []).map((w) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t('create', { w: w.name });
    b.disabled = busy;
    b.addEventListener('click', () => create(w));
    return b;
  }));
  $('inapp').hidden = !factory || list.length > 0;
  $('inappLinks').replaceChildren(...openInAppLinks(location.href).map(({ name, href }) => {
    const a = document.createElement('a');
    a.className = 'btn ghost';
    a.href = href;
    a.rel = 'noopener noreferrer';
    a.textContent = name;
    return a;
  }));
}

async function onZetaphy(provider) {
  if (String(await provider.request({ method: 'eth_chainId' })).toLowerCase() === NET.chainIdHex) return;
  say($('txState'), t('switching'));
  try { await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: NET.chainIdHex }] }); } catch (e) {
    if (e?.code === 4001) throw e;
    await provider.request({ method: 'wallet_addEthereumChain', params: [addChainParams(NET)] });
  }
  if (String(await provider.request({ method: 'eth_chainId' })).toLowerCase() !== NET.chainIdHex) throw new Error('the wallet is not on ZETAPHY (chain 3659): nothing was sent');
}

async function create(w) {
  const f = renderForm();
  if (f.error || busy || !factory) return;
  busy = true; renderWallets();
  const state = $('txState');
  try {
    say(state, t('connecting'));
    const [from] = await w.provider.request({ method: 'eth_requestAccounts' });
    await onZetaphy(w.provider);
    const data = createCall(f);
    say(state, t('checking'));
    const bal = BigInt(await rpcCall(NET.rpc, 'eth_getBalance', [from, 'latest']));
    if (bal === 0n) { say(state, t('noGas'), 'bad'); return; }
    await rpcCall(NET.rpc, 'eth_call', [{ from, to: factory, data }, 'latest']); // throws with the factory's revert
    say(state, t('sending'));
    const hash = await w.provider.request({ method: 'eth_sendTransaction', params: [{ from, to: factory, data, value: '0x0' }] });
    say(state, t('waiting'));
    let receipt = null;
    for (let i = 0; i < 90 && !receipt; i++) {
      receipt = await rpcCall(NET.rpc, 'eth_getTransactionReceipt', [hash]).catch(() => null);
      if (!receipt) await new Promise((r) => setTimeout(r, 2000));
    }
    const token = tokenFromReceipt(receipt, factory);
    if (!token) { say(state, t('failed', { e: receipt ? 'reverted' : `no receipt yet for ${hash}` }), 'bad'); return; }
    say(state, '');
    made = { token, symbol: f.symbol, wallet: w };
    renderDone();
  } catch (e) {
    say(state, e?.code === 4001 ? t('rejected') : t('failed', { e: String(e?.message ?? e).slice(0, 160) }), 'bad');
  } finally { busy = false; renderWallets(); }
}

function renderDone() {
  $('done').hidden = !made;
  if (!made) return;
  $('doneText').textContent = t('done', { sym: made.symbol });
  $('tokenAddr').textContent = made.token;
  const l = tokenLinks(made.token);
  $('neuroLink').href = l.neuro;
  $('explorerLink').href = l.explorer;
  $('poolLink').href = l.pool;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ghost';
  b.textContent = t('addWallet', { sym: made.symbol, w: made.wallet.name });
  b.addEventListener('click', () => made.wallet.provider.request({ method: 'wallet_watchAsset', params: watchParams(made.token, made.symbol) }).catch(() => {}));
  $('addWallet').replaceChildren(b);
}

function applyLang() {
  document.documentElement.lang = L;
  $('lang').value = L;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  renderForm(); renderWallets(); renderDone();
}

$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(LANG_KEY, L); applyLang(); });
for (const id of ['name', 'symbol', 'supply']) $(id).addEventListener('input', renderForm);
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(made?.token ?? ''); $('copy').textContent = t('copied'); } catch { /* clipboard blocked: the address is on the page */ }
});
config.then((f) => { factory = f; renderWallets(); });
applyLang();
