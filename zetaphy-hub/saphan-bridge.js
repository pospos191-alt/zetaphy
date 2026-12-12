// saphan-bridge.html: ZTPHY between ZETAPHY (3659) and each Saphan destination (BNB Chain, Base) on mainnet, through
// ZetaphyTokenVault (ZETAPHY) and SaphanSyntheticToken (the other chain): zetaphy-network/contracts/SaphanTokens.sol,
// docs/SAPHAN-MAINNET.md. The routes come from hub-config.json (mainnet.saphan, build.mjs saphanMainnetHub); without
// one the page says so and asks the wallet nothing. Whether a route is open is read from the chain (paused()), never
// from the config. The pure part (calldata, message ids, payout states, send checks) is saphan-mainnet-core.js.
// Every transaction is simulated with eth_call first; ZTPHY is approved for exactly the amount, to the vault only.
// Everything shown is set with textContent; stored: the chosen language and this browser's own transfers.
import { NETWORKS, addChainParams } from './network.js';
import { getJson, rpcCall } from './rpc.js';
import { discoverWallets, openInAppLinks } from './wallet/wallets.js';
import { keccak256 } from './neuro/src/keccak.js';
import { decodeArgs } from './work-core.js';
import { toUnits, fromUnits } from './swap-any-core.js';
import { NATIVE_TOKEN, ZETAPHY_CHAIN_ID, isAddr, mainnetRoutes, callData, ends, sentFrom, transferId, decodePending, payoutState, sendProblem,
  cleanSaved } from './saphan-mainnet-core.js';
import { SB } from './saphan-bridge-i18n.js';

const NET = NETWORKS.mainnet;
const LANGS = Object.keys(SB);
const LANG_KEY = 'zetaphy-hub:lang';
const SAVED_KEY = 'zetaphy-hub:saphan-bridge';
const k = keccak256;
const $ = (id) => document.getElementById(id);
const store = {
  get: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, v) => { try { localStorage.setItem(key, v); } catch { /* blocked */ } },
};
let L = [new URLSearchParams(location.search).get('lang'), store.get(LANG_KEY), (navigator.language || 'en').slice(0, 2)].find((x) => LANGS.includes(x)) ?? 'en';
const t = (key, v = {}) => (SB[L][key] ?? SB.en[key] ?? key).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
const say = (el, text, cls = '') => { el.textContent = text; el.className = `state ${cls}`.trim(); };
const hex = (n) => `0x${BigInt(n).toString(16)}`;
const u = (h) => { try { return decodeArgs(['uint256'], h)[0]; } catch { return null; } };
const b = (h) => { try { return decodeArgs(['bool'], h)[0]; } catch { return null; } };
const when = (s) => `${new Date(s * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

let routes = [];
let route = null;
let dir = 'out';
let account = null; // { provider, from, name }
let busy = false;
let status = null;  // what readStatus() found for (route, dir)
let saved = (() => { try { return cleanSaved(JSON.parse(store.get(SAVED_KEY) ?? '[]')); } catch { return []; } })();
const states = new Map(); // transfer id -> { state, readyAt }

// ---------- the two chains ----------

/** A JSON-RPC call on ZETAPHY or on the route's chain (its RPCs in order, the first that answers). */
async function rpcOn(chainId, method, params) {
  const urls = chainId === ZETAPHY_CHAIN_ID ? [NET.rpc] : (routes.find((r) => r.chainId === chainId)?.rpc ?? []);
  let last;
  for (const url of urls) {
    try { return await rpcCall(url, method, params); } catch (e) { last = e; if (/revert/i.test(String(e?.message))) throw e; }
  }
  throw last ?? new Error('no RPC');
}
const call = (chainId, to, data, from, value) => rpcOn(chainId, 'eth_call', [{ ...(from ? { from } : {}), to, data, ...(value ? { value: hex(value) } : {}) }, 'latest']);
const chainName = (chainId) => (chainId === ZETAPHY_CHAIN_ID ? 'ZETAPHY' : routes.find((r) => r.chainId === chainId)?.displayName ?? String(chainId));
const explorerTx = (chainId, h) => (chainId === ZETAPHY_CHAIN_ID ? `https://explorer.sawasdeecoin.com/?network=mainnet#/tx/${h}` : `${routes.find((r) => r.chainId === chainId).explorer}/tx/${h}`);
const routeOf = (key) => routes.find((r) => r.key === key) ?? null;

function addParams(chainId) {
  if (chainId === ZETAPHY_CHAIN_ID) return addChainParams(NET);
  const r = routes.find((x) => x.chainId === chainId);
  return { chainId: hex(chainId), chainName: r.displayName, nativeCurrency: { name: r.gasSymbol, symbol: r.gasSymbol, decimals: 18 }, rpcUrls: r.rpc, blockExplorerUrls: [r.explorer] };
}

async function onChain(provider, chainId) {
  const want = hex(chainId);
  if (String(await provider.request({ method: 'eth_chainId' })).toLowerCase() === want) return;
  say($('txState'), t('switching', { c: chainName(chainId) }));
  try { await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: want }] }); } catch (e) {
    if (e?.code === 4001) throw e;
    await provider.request({ method: 'wallet_addEthereumChain', params: [addParams(chainId)] });
  }
  if (String(await provider.request({ method: 'eth_chainId' })).toLowerCase() !== want) throw new Error(`the wallet is not on ${chainName(chainId)} (chain ${chainId}): nothing was sent`);
}

async function receipt(chainId, h) {
  for (let i = 0; i < 120; i++) {
    const r = await rpcOn(chainId, 'eth_getTransactionReceipt', [h]).catch(() => null);
    if (r) { if (r.status !== '0x1') throw new Error(`reverted: ${h}`); return r; }
    await new Promise((res) => setTimeout(res, 2000));
  }
  throw new Error(`no receipt yet for ${h}`);
}

/** Send `data` (with `value`) to `to` on `chainId` from the connected wallet: simulated, confirmed, waited for. */
async function send(chainId, to, data, value = 0n) {
  const { provider, from } = account;
  await onChain(provider, chainId);
  say($('txState'), t('checking'));
  await call(chainId, to, data, from, value); // throws with the contract's revert
  say($('txState'), t('sending'));
  const h = await provider.request({ method: 'eth_sendTransaction', params: [{ from, to, data, value: hex(value) }] });
  say($('txState'), t('waiting'));
  return { hash: h, receipt: await receipt(chainId, h) };
}

// ---------- the route's state ----------

async function readStatus() {
  status = null;
  renderStatus();
  if (!route) return;
  const e = ends(route, dir);
  const at = { route: route.key, dir };
  say($('statusState'), t('loading'));
  const read = (chainId, to, sig, args = []) => call(chainId, to, callData(k, sig, args)).catch(() => null);
  const [srcPaused, dstPaused, delay, remaining, locked, lockCap] = await Promise.all([
    read(e.srcChainId, e.srcContract, 'paused').then(b), read(e.dstChainId, e.dstContract, 'paused').then(b),
    read(e.dstChainId, e.dstContract, 'delay').then(u), read(e.dstChainId, e.dstContract, 'remainingToday').then(u),
    read(ZETAPHY_CHAIN_ID, route.vault, 'locked').then(u), read(ZETAPHY_CHAIN_ID, route.vault, 'lockCap').then(u)]);
  if (at.route !== route?.key || at.dir !== dir) return; // the reader moved on
  status = { srcPaused, dstPaused, delay, remaining, locked, lockCap };
  say($('statusState'), '');
  renderStatus();
  readMine();
}

function renderStatus() {
  const li = (text) => { const e = document.createElement('li'); e.textContent = text; return e; };
  const s = status;
  const open = (p) => (p == null ? t('unknownS') : p ? t('paused') : t('open'));
  $('statusList').replaceChildren(...(s ? [
    li(`${t('srcEnd')}: ${open(s.srcPaused)}`), li(`${t('dstEnd')}: ${open(s.dstPaused)}`),
    li(`${t('delayL')}: ${s.delay == null ? t('unknownS') : t('hours', { n: (Number(s.delay) / 3600).toFixed(1).replace(/\.0$/, '') })}`),
    li(`${t('limitL')}: ${s.remaining == null ? t('unknownS') : `${fromUnits(s.remaining, 18)} ZTPHY`}`),
    ...(dir === 'out' ? [li(`${t('capL')}: ${s.locked == null || s.lockCap == null ? t('unknownS') : `${fromUnits(s.lockCap > s.locked ? s.lockCap - s.locked : 0n, 18)} ZTPHY`}`)] : []),
  ] : []));
  $('dirOut').className = dir === 'out' ? '' : 'ghost';
  $('dirBack').className = dir === 'back' ? '' : 'ghost';
  $('send').disabled = busy || !account || !s;
}

// ---------- the wallet and the send ----------

const wallets = discoverWallets(window, () => renderWallets());
function renderWallets() {
  const list = wallets.list();
  $('wallets').replaceChildren(...(route ? list : []).map((w) => {
    const x = document.createElement('button');
    x.type = 'button';
    x.className = account?.name === w.name ? '' : 'ghost';
    x.textContent = t('connect', { w: w.name });
    x.disabled = busy;
    x.addEventListener('click', () => connect(w));
    return x;
  }));
  $('inapp').hidden = !route || list.length > 0;
  $('inappLinks').replaceChildren(...openInAppLinks(location.href).map(({ name, href }) => {
    const a = document.createElement('a');
    a.className = 'btn ghost';
    a.href = href;
    a.rel = 'noopener noreferrer';
    a.textContent = name;
    return a;
  }));
  $('me').textContent = account ? t('connected', { a: account.from }) : '';
  renderStatus();
}

async function connect(w) {
  try {
    const [from] = await w.provider.request({ method: 'eth_requestAccounts' });
    account = { provider: w.provider, from, name: w.name };
    say($('txState'), '');
  } catch (e) { say($('txState'), e?.code === 4001 ? t('rejected') : t('failed', { e: String(e?.message ?? e).slice(0, 160) }), 'bad'); }
  renderWallets();
  readForm();
}

/** The form as it stands: { amount, to, balance, fee } (null where not known), and the balance / fee lines. */
async function readForm() {
  const amount = toUnits($('amount').value, 18);
  const raw = $('to').value.trim();
  const to = raw === '' ? account?.from ?? null : raw;
  let balance = null, fee = null;
  if (route && account) {
    const e = ends(route, dir);
    balance = dir === 'out'
      ? await rpcOn(ZETAPHY_CHAIN_ID, 'eth_getBalance', [account.from, 'latest']).then((h) => BigInt(h)).catch(() => null)
      : await call(route.chainId, route.synthetic, callData(k, 'balanceOf', [account.from])).then(u).catch(() => null);
    if (amount && isAddr(to)) fee = await call(e.srcChainId, e.srcContract, callData(k, 'quote', [to, amount])).then(u).catch(() => null);
  }
  $('bal').textContent = balance == null ? '' : t('balance', { v: fromUnits(balance, 18) });
  $('fee').textContent = fee == null ? '' : t('fee', { v: fromUnits(fee, 18), g: dir === 'out' ? 'ZTPHY' : route.gasSymbol });
  return { amount, to, balance, fee };
}

async function doSend() {
  if (busy) return;
  if (!account) { say($('txState'), t('needWallet'), 'bad'); return; }
  const f = await readForm();
  if (!isAddr(f.to)) { say($('txState'), t('p_badTo'), 'bad'); return; }
  const s = status ?? {};
  // out: the fee is paid in ZTPHY too, so the balance must cover both
  const spendable = f.balance != null && dir === 'out' && f.fee != null ? (f.balance > f.fee ? f.balance - f.fee : 0n) : f.balance;
  const problem = sendProblem({ dir, amount: f.amount, balance: spendable,
    srcPaused: s.srcPaused, dstPaused: s.dstPaused, locked: s.locked, lockCap: s.lockCap, dailyLimit: s.remaining });
  if (problem) { say($('txState'), t(`p_${problem}`), 'bad'); return; }
  if (f.fee == null) { say($('txState'), t('failed', { e: 'quote' }), 'bad'); return; }
  busy = true; renderWallets();
  $('done').hidden = true;
  const e = ends(route, dir);
  try {
    if (dir === 'out') {
      // ZTPHY is taken with transferFrom on the native-coin ERC-20: approve exactly the amount, to the vault only
      await onChain(account.provider, ZETAPHY_CHAIN_ID);
      const have = u(await call(ZETAPHY_CHAIN_ID, NATIVE_TOKEN, callData(k, 'allowance', [account.from, route.vault]))) ?? 0n;
      if (have < f.amount) { say($('txState'), t('approving')); await send(ZETAPHY_CHAIN_ID, NATIVE_TOKEN, callData(k, 'approve', [route.vault, f.amount])); }
    }
    const r = await send(e.srcChainId, e.srcContract, callData(k, dir === 'out' ? 'lock' : 'sendBack', [f.to, f.amount]), f.fee);
    const sent = sentFrom(k, r.receipt, e.srcContract);
    if (sent) {
      saved = cleanSaved([{ dir, route: route.key, id: transferId(k, route, dir, sent), hash: r.hash, to: sent.to, amount: String(sent.amount) }, ...saved]);
      store.set(SAVED_KEY, JSON.stringify(saved));
    }
    say($('txState'), '');
    $('txLink').href = explorerTx(e.srcChainId, r.hash);
    $('done').hidden = false;
    $('amount').value = '';
  } catch (err) {
    say($('txState'), err?.code === 4001 ? t('rejected') : t('failed', { e: String(err?.message ?? err).slice(0, 160) }), 'bad');
  } finally { busy = false; renderWallets(); readStatus(); }
}

// ---------- this browser's transfers ----------

async function readMine() {
  await Promise.all(saved.map(async (x) => {
    const r = routeOf(x.route);
    if (!r) return;
    const e = ends(r, x.dir);
    const p = await call(e.dstChainId, e.dstContract, callData(k, 'pending', [x.id])).then(decodePending).catch(() => null);
    const paused = await call(e.dstChainId, e.dstContract, callData(k, 'paused')).then(b).catch(() => false);
    states.set(x.id, { state: payoutState(p, { paused: !!paused }), readyAt: p?.readyAt ?? 0 });
  }));
  renderMine();
}

function renderMine() {
  $('list').replaceChildren(...(saved.length ? saved.map((x) => {
    const r = routeOf(x.route);
    const s = document.createElement('section');
    s.className = 'order';
    const p = (text, cls) => { const e = document.createElement('p'); e.textContent = text; if (cls) e.className = cls; return e; };
    const st = states.get(x.id) ?? { state: 'unknown', readyAt: 0 };
    const name = r ? (x.dir === 'out' ? t('dirOut', { c: r.displayName }) : t('dirBack', { c: r.displayName })) : x.route;
    s.append(p(`${name} · ${fromUnits(BigInt(x.amount), 18)} ZTPHY`), p(`${x.to}`, 'note mono'), p(t(`s_${st.state}`, { t: st.readyAt ? when(st.readyAt) : '' }), 'note'));
    if (r && st.state === 'ready') {
      const e = ends(r, x.dir);
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'claim'; btn.textContent = t('claim'); btn.disabled = busy || !account;
      btn.addEventListener('click', async () => {
        if (busy || !account) return;
        busy = true; renderWallets(); renderMine();
        try {
          const res = await send(e.dstChainId, e.dstContract, callData(k, 'claim', [x.id]));
          say($('txState'), '');
          $('txLink').href = explorerTx(e.dstChainId, res.hash);
          $('done').hidden = false;
        } catch (err) { say($('txState'), err?.code === 4001 ? t('rejected') : t('failed', { e: String(err?.message ?? err).slice(0, 160) }), 'bad'); }
        finally { busy = false; renderWallets(); readMine(); }
      });
      s.append(btn);
    }
    return s;
  }) : [Object.assign(document.createElement('p'), { className: 'note', textContent: t('none') })]));
}

// ---------- language, route, direction ----------

function renderRoutes() {
  $('route').replaceChildren(...routes.map((r) => Object.assign(document.createElement('option'), { value: r.key, textContent: r.displayName })));
  if (route) $('route').value = route.key;
  $('dirOut').textContent = route ? t('dirOut', { c: route.displayName }) : '';
  $('dirBack').textContent = route ? t('dirBack', { c: route.displayName }) : '';
}

function applyLang() {
  document.documentElement.lang = L;
  $('lang').value = L;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  renderRoutes(); renderWallets(); renderMine(); readForm();
}

$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(LANG_KEY, L); applyLang(); });
$('route').addEventListener('change', () => { route = routeOf($('route').value); renderRoutes(); readStatus(); readForm(); });
$('dirOut').addEventListener('click', () => { dir = 'out'; readStatus(); readForm(); });
$('dirBack').addEventListener('click', () => { dir = 'back'; readStatus(); readForm(); });
for (const id of ['amount', 'to']) $(id).addEventListener('change', readForm);
$('send').addEventListener('click', doSend);
$('refresh').addEventListener('click', readMine);
applyLang();
getJson(new URL('hub-config.json', location.href).href).then((c) => mainnetRoutes(c?.mainnet?.saphan), () => []).then((list) => {
  routes = list;
  route = routes[0] ?? null;
  $('notOpen').hidden = !!route;
  for (const id of ['bridge', 'walletBox', 'mineBox']) $(id).hidden = !route;
  renderRoutes(); renderWallets(); renderMine();
  readStatus();
});
