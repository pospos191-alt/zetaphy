// p2p.html: swap any two tokens on ZETAPHY person to person through ZetaphyOrderBook (zetaphy-dex), with no pool.
// The book's address comes from hub-config.json (mainnet.contracts.orderBook, written by build.mjs from the launch
// state); without it the page says it opens soon and asks the wallet nothing. Every transaction is simulated with
// eth_call on ZETAPHY's RPC before the wallet is asked, the wallet must be on chain 3659, and a token is approved for
// exactly the amount, to the book only. Everything shown is set with textContent; stored: only the chosen language.
import { NETWORKS, addChainParams } from './network.js';
import { getJson, rpcCall } from './rpc.js';
import { discoverWallets, openInAppLinks } from './wallet/wallets.js';
import { ZTPHY_NATIVE, ERC20, same, bookOf, orderCountData, ordersData, decodeOrder, decodeUint, decodeSymbol, createOrderData, fillData, cancelData,
  allowanceData, approveData, readOrderForm, canTake, price, fromUnits, neuroUrl, explorerTx } from './p2p-core.js';
import { P2 } from './p2p-i18n.js';

const NET = NETWORKS.mainnet;
const LANGS = Object.keys(P2);
const LANG_KEY = 'zetaphy-hub:lang';
const SHOW = 50; // the newest orders read
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } },
};
let L = [new URLSearchParams(location.search).get('lang'), store.get(LANG_KEY), (navigator.language || 'en').slice(0, 2)].find((x) => LANGS.includes(x)) ?? 'en';
const t = (k, v = {}) => (P2[L][k] ?? P2.en[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
const say = (el, text, cls = '') => { el.textContent = text; el.className = `state ${cls}`.trim(); };
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const call = (to, data, from) => rpcCall(NET.rpc, 'eth_call', [{ ...(from ? { from } : {}), to, data }, 'latest']);

let book = null;
let account = null; // { provider, from, name }
let busy = false;
let orders = [];
const infos = new Map(); // token (lowercase) -> Promise<{ symbol, decimals } | null>

function tokenInfo(token) {
  const k = String(token).toLowerCase();
  if (same(k, ZTPHY_NATIVE)) return Promise.resolve({ symbol: 'ZTPHY', decimals: 18 });
  if (!infos.has(k)) {
    infos.set(k, (async () => {
      const d = decodeUint(await call(token, ERC20.decimals));
      if (d == null || d > 36n) return null;
      const s = decodeSymbol(await call(token, ERC20.symbol).catch(() => '0x'));
      return { symbol: s ?? short(token), decimals: Number(d) };
    })().catch(() => null));
  }
  return infos.get(k);
}

// ---------- the wallet ----------

const wallets = discoverWallets(window, () => renderWallets());
function renderWallets() {
  const list = wallets.list();
  $('wallets').replaceChildren(...(book ? list : []).map((w) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = account?.name === w.name ? '' : 'ghost';
    b.textContent = t('connect', { w: w.name });
    b.disabled = busy;
    b.addEventListener('click', () => connect(w));
    return b;
  }));
  $('inapp').hidden = !book || list.length > 0;
  $('inappLinks').replaceChildren(...openInAppLinks(location.href).map(({ name, href }) => {
    const a = document.createElement('a');
    a.className = 'btn ghost';
    a.href = href;
    a.rel = 'noopener noreferrer';
    a.textContent = name;
    return a;
  }));
  $('me').textContent = account ? t('connected', { a: account.from }) : '';
  $('create').disabled = busy || !book;
}

async function connect(w) {
  try {
    const [from] = await w.provider.request({ method: 'eth_requestAccounts' });
    account = { provider: w.provider, from, name: w.name };
    say($('txState'), '');
  } catch (e) { say($('txState'), e?.code === 4001 ? t('rejected') : t('failed', { e: String(e?.message ?? e).slice(0, 160) }), 'bad'); }
  renderWallets(); renderOrders();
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

async function receipt(hash) {
  for (let i = 0; i < 90; i++) {
    const r = await rpcCall(NET.rpc, 'eth_getTransactionReceipt', [hash]).catch(() => null);
    if (r) { if (r.status !== '0x1') throw new Error(`reverted: ${hash}`); return r; }
    await new Promise((res) => setTimeout(res, 2000));
  }
  throw new Error(`no receipt yet for ${hash}`);
}

/** Send `data` to `to` from the connected wallet: simulated first, then confirmed in the wallet, then waited for. */
async function send(to, data) {
  const { provider, from } = account;
  say($('txState'), t('checking'));
  await call(to, data, from); // throws with the contract's revert
  say($('txState'), t('sending'));
  const hash = await provider.request({ method: 'eth_sendTransaction', params: [{ from, to, data, value: '0x0' }] });
  say($('txState'), t('waiting'));
  await receipt(hash);
  return hash;
}

/** Approve exactly `amount` of `token` to the book when the allowance is short. */
async function allow(token, amount) {
  const have = decodeUint(await call(token, allowanceData(account.from, book))) ?? 0n;
  if (have >= amount) return;
  say($('txState'), t('approving'));
  await send(token, approveData(book, amount));
}

async function act(fn) {
  if (busy) return;
  if (!account) { say($('txState'), t('needWallet'), 'bad'); return; }
  busy = true; renderWallets(); renderOrders();
  $('done').hidden = true;
  try {
    await onZetaphy(account.provider);
    const hash = await fn();
    say($('txState'), '');
    $('txLink').href = explorerTx(hash);
    $('done').hidden = false;
    await loadOrders();
  } catch (e) {
    say($('txState'), e?.code === 4001 ? t('rejected') : t('failed', { e: String(e?.message ?? e).slice(0, 160) }), 'bad');
  } finally { busy = false; renderWallets(); renderOrders(); }
}

// ---------- make an offer ----------

async function readMake() {
  const [si, bi] = await Promise.all([$('sellToken').value, $('buyToken').value].map((a) => (/^0x[0-9a-fA-F]{40}$/.test(a.trim()) ? tokenInfo(a.trim()) : null)));
  $('sellInfo').textContent = si ? si.symbol : '';
  $('buyInfo').textContent = bi ? bi.symbol : '';
  const f = readOrderForm({ sellToken: $('sellToken').value, sellAmount: $('sellAmount').value, sellDecimals: si?.decimals, buyToken: $('buyToken').value,
    buyAmount: $('buyAmount').value, buyDecimals: bi?.decimals, days: $('days').value, taker: $('taker').value }, Date.now() / 1000);
  return f;
}

async function create() {
  const f = await readMake();
  if (f.error) { say($('makeState'), t(f.error), 'bad'); return; }
  say($('makeState'), '');
  await act(async () => {
    await allow(f.sellToken, f.sellAmount);
    return send(book, createOrderData(f));
  });
}

// ---------- the open offers ----------

async function loadOrders() {
  if (!book) return;
  say($('listState'), t('loading'));
  try {
    const n = Number(decodeUint(await call(book, orderCountData())) ?? 0n);
    const ids = Array.from({ length: Math.min(n, SHOW) }, (_, i) => n - i);
    const got = await Promise.all(ids.map(async (id) => decodeOrder(await call(book, ordersData(id)), id)));
    const open = got.filter(Boolean);
    orders = await Promise.all(open.map(async (o) => ({ ...o, si: await tokenInfo(o.sellToken), bi: await tokenInfo(o.buyToken) })));
    say($('listState'), orders.length ? '' : t('empty'));
  } catch (e) { say($('listState'), t('failed', { e: String(e?.message ?? e).slice(0, 160) }), 'bad'); }
  renderOrders();
}

function renderOrders() {
  const now = Date.now() / 1000;
  const me = account?.from;
  $('orders').replaceChildren(...orders.filter((o) => !o.expiry || now < o.expiry || same(o.maker, me)).map((o) => {
    const s = document.createElement('section');
    s.className = 'order';
    s.dataset.id = String(o.id);
    const sd = o.si?.decimals ?? 18, bd = o.bi?.decimals ?? 18;
    const ss = o.si?.symbol ?? short(o.sellToken), bs = o.bi?.symbol ?? short(o.buyToken);
    const p = (text, cls) => { const e = document.createElement('p'); e.textContent = text; if (cls) e.className = cls; return e; };
    s.append(
      p(`#${o.id} · ${t('gives')}: ${fromUnits(o.sellRemaining, sd)} ${ss} · ${t('wants')}: ${fromUnits(o.buyRemaining, bd)} ${bs}`),
      p(`${t('priceL')}: 1 ${ss} = ${price(o, sd, bd)} ${bs}`, 'note'),
      p(`${t('by')}: ${o.maker} · ${t('expires')}: ${o.expiry ? new Date(o.expiry * 1000).toISOString().slice(0, 16).replace('T', ' ') : t('never')}${o.taker ? ` · ${t('forYou')}` : ''}`, 'note mono'),
    );
    const links = document.createElement('p');
    links.className = 'note';
    for (const tok of [o.sellToken, o.buyToken].filter((x) => !same(x, ZTPHY_NATIVE))) {
      const a = document.createElement('a');
      a.href = neuroUrl(tok); a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.textContent = `${t('neuroCheck')} (${same(tok, o.sellToken) ? ss : bs})`;
      links.append(a, ' ');
    }
    if (links.childNodes.length) s.append(links);
    const row = document.createElement('p');
    row.className = 'row';
    if (me && same(o.maker, me)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ghost cancel'; b.textContent = t('cancel'); b.disabled = busy;
      b.addEventListener('click', () => act(() => send(book, cancelData(o.id))));
      row.append(p(t('mine'), 'note'), b);
    } else {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'take'; b.textContent = t('take');
      b.disabled = busy || !o.si || !o.bi || (me ? !canTake(o, me, now) : false);
      b.addEventListener('click', () => act(async () => {
        await allow(o.buyToken, o.buyRemaining);
        return send(book, fillData(o.id, o.buyRemaining, o.sellRemaining));
      }));
      row.append(b);
    }
    s.append(row);
    return s;
  }));
}

function applyLang() {
  document.documentElement.lang = L;
  $('lang').value = L;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  renderWallets(); renderOrders();
  if (!orders.length && book && !$('listState').textContent) say($('listState'), t('empty'));
}

$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(LANG_KEY, L); applyLang(); });
$('sellZtphy').addEventListener('click', () => { $('sellToken').value = ZTPHY_NATIVE; readMake(); });
$('buyZtphy').addEventListener('click', () => { $('buyToken').value = ZTPHY_NATIVE; readMake(); });
for (const id of ['sellToken', 'buyToken']) $(id).addEventListener('change', readMake);
$('create').addEventListener('click', create);
$('refresh').addEventListener('click', loadOrders);
applyLang();
getJson(new URL('hub-config.json', location.href).href).then(bookOf, () => null).then((b) => {
  book = b;
  $('notOpen').hidden = !!book;
  $('make').hidden = !book;
  renderWallets();
  loadOrders();
});
