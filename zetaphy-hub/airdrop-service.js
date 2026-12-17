// airdrop-service.html: anyone airdrops any coin on any EVM chain, free (gas only), from their own wallet, with the
// airdrop service of zetaphy-create/contracts/portable/ (AirdropFactory + AirdropCampaign + Multisend, the same address
// on every chain). Four modes:
//   create  a claim campaign: coin (native, or a token Neuro has read: a high risk blocks), the list, the window, the
//           list file published by the creator (checked at its link before anything is sent), then approve + create
//   claim   ?chain=<id>&c=<campaign>: the campaign's own numbers (isCampaign on the factory first), the published list
//           downloaded and rebuilt here (root, total and count must equal the chain's), the proof made here, one claim
//   push    send now, straight from the wallet to everyone, 500 per transaction (Multisend)
//   mine    the wallet's campaigns on this chain: cancel before any claim, return what is left after the end
//   find    find wallets for the list (wallet-finder-core.js): this chain's Transfer logs, a BigQuery CSV, or a Cosmos
//           chain's holders; Neuro's filter removes contracts, busy, dust and same-funder groups, each with a reason
// Every send is simulated with eth_call first; the wallet must be on the chosen chain (switched or added first). The
// campaign page never shows the creator's words or links: only the chain's numbers, the token's symbol (cleaned) and
// Neuro's reading. Everything is set with textContent. Stored: only the chosen language. docs/AIRDROP-SERVICE.md.
import { rpcCall, getJson } from './rpc.js';
import { discoverWallets, openInAppLinks } from './wallet/wallets.js';
import { keccak256 } from './neuro/src/keccak.js';
import * as C from './airdrop-service-core.js';
import { AS } from './airdrop-service-i18n.js';
import * as W from './wallet-finder-core.js';
import { clusterByFunder } from './neuro/graph/cluster.js';

const LANGS = Object.keys(AS);
const LANG_KEY = 'zetaphy-hub:lang';
const MODES = ['create', 'claim', 'push', 'mine', 'find'];
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } },
};
const kec = (b) => keccak256(b);
const hexOf = (b) => C.hex.bytesToHex(b);
const toHex = (n) => `0x${BigInt(n).toString(16)}`;

function startLang() {
  const q = new URLSearchParams(location.search).get('lang');
  if (LANGS.includes(q)) return q;
  const s = store.get(LANG_KEY);
  if (LANGS.includes(s)) return s;
  const n = (navigator.language || 'en').slice(0, 2).toLowerCase();
  return LANGS.includes(n) ? n : 'en';
}
let L = startLang();
const t = (k, vars = {}) => (AS[L][k] ?? AS.en[k] ?? k).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');
const say = (el, text, cls = '') => { el.textContent = text; el.className = `state ${cls}`.trim(); };
const el = (tag, props = {}, text) => { const e = document.createElement(tag); Object.assign(e, props); if (text != null) e.textContent = text; return e; };
const errText = (e) => (e?.code === 4001 ? t('rejected') : t('failed', { e: String(e?.shortMessage ?? e?.message ?? e).slice(0, 180) }));

// ---------- state ----------
const link = C.readLink(location.search);
let mode = link ? 'claim' : (MODES.includes(new URLSearchParams(location.search).get('mode')) ? new URLSearchParams(location.search).get('mode') : 'create');
let chainId = link?.chainId ?? 3659;
let wallet = null; // { w, from }
let busy = false;
const service = new Map(); // chainId -> true/false (code at the common address checked)
const coin = { kind: 'native', token: null, meta: null, gate: 'ok', ack: false, findings: [] };
let list = null;    // { rows, errors, tree }
let uriOk = false;  // the file at the link matched this list
let campaign = null; // { address, info, meta, tree, state }

const chainOf = (id) => C.chainById(id) ?? { id, name: `${t('chain')} ${id}`, symbol: t('nativeCoin'), rpc: null, explorer: null };

// ---------- reading and sending ----------
async function walletChain() {
  if (!wallet) return null;
  return Number(BigInt(await wallet.w.provider.request({ method: 'eth_chainId' })));
}
/** A read on `id`: through the wallet when it is on that chain, else the chain's public RPC. */
async function read(id, method, params) {
  if (wallet && (await walletChain()) === id) return wallet.w.provider.request({ method, params });
  const c = C.chainById(id);
  if (!c?.rpc) throw new Error(t('needWallet'));
  return rpcCall(c.rpc, method, params);
}
const call = (id, to, data, from) => read(id, 'eth_call', [{ to, data, ...(from ? { from } : {}) }, 'latest']);

async function onChain(id) {
  const w = wallet.w.provider;
  if ((await walletChain()) === id) return;
  const c = C.chainById(id);
  say($('txState'), t('switching', { chain: chainOf(id).name }));
  try { await w.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: toHex(id) }] }); } catch (e) {
    if (e?.code === 4001 || !c?.rpc) throw e;
    await w.request({ method: 'wallet_addEthereumChain', params: [{ chainId: toHex(id), chainName: c.name, nativeCurrency: { name: c.symbol, symbol: c.symbol, decimals: 18 }, rpcUrls: [c.rpc], ...(c.explorer ? { blockExplorerUrls: [c.explorer] } : {}) }] });
  }
  if ((await walletChain()) !== id) throw new Error(t('wrongChain', { chain: chainOf(id).name }));
}

/** Simulate, send, wait: the receipt (status 1) or a thrown Error. */
async function send(to, data, value = 0n) {
  const from = wallet.from;
  const tx = { from, to, data, value: toHex(value) };
  say($('txState'), t('checking'));
  await wallet.w.provider.request({ method: 'eth_call', params: [tx, 'latest'] }); // throws with the contract's revert
  say($('txState'), t('sending'));
  const hash = await wallet.w.provider.request({ method: 'eth_sendTransaction', params: [tx] });
  say($('txState'), t('waiting'));
  for (let i = 0; i < 150; i++) {
    const r = await wallet.w.provider.request({ method: 'eth_getTransactionReceipt', params: [hash] }).catch(() => null);
    if (r) { if (r.status !== '0x1' && r.status !== 1) throw new Error(`reverted (${hash})`); return r; }
    await new Promise((res) => setTimeout(res, 2000));
  }
  throw new Error(`no receipt yet for ${hash}`);
}

/** The chain's own clock (the latest block), so a campaign's state is the contract's; the device clock if it fails. */
async function chainNow(id) {
  try { return Number(BigInt((await read(id, 'eth_getBlockByNumber', ['latest', false])).timestamp)); } catch { return Math.floor(Date.now() / 1000); }
}

async function serviceOn(id) {
  if (service.has(id)) return service.get(id);
  const [f, m] = await Promise.all([read(id, 'eth_getCode', [C.SERVICE.factory, 'latest']), read(id, 'eth_getCode', [C.SERVICE.multisend, 'latest'])]);
  const hash = (code) => (code && code !== '0x' ? hexOf(kec(C.hex.hexToBytes(code))) : null);
  const on = { factory: hash(f) === C.SERVICE.factoryCodeHash, multisend: hash(m) === C.SERVICE.multisendCodeHash };
  service.set(id, on);
  return on;
}

async function tokenMeta(id, token, owner) {
  const [dec, sym, name, bal] = await Promise.all([
    call(id, token, C.SEL.decimals), call(id, token, C.SEL.symbol).catch(() => '0x'), call(id, token, C.SEL.name).catch(() => '0x'),
    owner ? call(id, token, C.encodeAddr(C.SEL.balanceOf, owner)).catch(() => '0x0') : '0x0',
  ]);
  const decimals = Number(C.decodeUint(dec));
  if (!Number.isInteger(decimals) || decimals > 36) throw new Error('decimals');
  const text = (h) => { try { return C.decodeText(h); } catch { return ''; } };
  return { decimals, symbol: text(sym) || '?', name: text(name) || '?', balance: owner ? C.decodeUint(bal) : null };
}
async function nativeMeta(id, owner) {
  const bal = owner ? BigInt(await read(id, 'eth_getBalance', [owner, 'latest'])) : null;
  return { decimals: 18, symbol: chainOf(id).symbol, name: chainOf(id).name, balance: bal };
}

/** Neuro reads the token: on a chain it knows, with its own endpoints (and the trade simulation); else through this
 *  chain's public RPC, or the wallet. report.analysis = { level, findings }. */
async function neuroRead(id, token) {
  const { readContract } = await import('./neuro/src/reader.js');
  const c = C.chainById(id);
  if (c?.neuro) return readContract(c.neuro, token);
  if (c?.rpc) return readContract('evm', token, { chainConfig: { kind: 'evm', id, name: c.name, rpcs: [c.rpc] } });
  return readContract('evm', token, { chainConfig: { kind: 'evm', id, name: `chain ${id}`, rpcs: [] }, rpc: { call: (m, p) => wallet.w.provider.request({ method: m, params: p }) } });
}
const riskIds = (findings, level) => [...new Set(findings.filter((f) => f.severity === level).map((f) => f.id))].join(', ');
function neuroLink(id, token) {
  const c = C.chainById(id);
  if (!c?.neuro || !C.isAddr(token)) return null;
  return `neuro/web/?chain=${encodeURIComponent(c.neuro)}&address=${encodeURIComponent(String(token).toLowerCase())}`;
}

// ---------- shared: chain and wallet ----------
function renderChains() {
  const sel = $('chain');
  const opts = C.CHAINS.map((c) => el('option', { value: String(c.id) }, `${c.name} (${c.id})`));
  const known = C.chainById(chainId);
  if (!known) opts.push(el('option', { value: String(chainId) }, `${t('chain')} ${chainId}`));
  opts.push(el('option', { value: 'wallet' }, t('chainWallet')));
  sel.replaceChildren(...opts);
  sel.value = String(chainId);
}
async function renderService() {
  const s = $('serviceState');
  const id = chainId;
  say(s, t('checking'));
  try {
    const on = await serviceOn(id);
    if (id !== chainId) return; // another chain was chosen meanwhile
    const need = mode === 'push' ? on.multisend : on.factory;
    say(s, need ? t('here') : t('notHere'), need ? 'ok' : 'bad');
  } catch (e) { if (id === chainId) say(s, mode === 'claim' && !wallet ? '' : errText(e), 'bad'); }
}

const wallets = discoverWallets(window, () => renderWallets());
function renderWallets() {
  const listW = wallets.list();
  $('who').textContent = wallet ? t('connected', { a: wallet.from }) : '';
  $('wallets').replaceChildren(...listW.map((w) => {
    const b = el('button', { type: 'button', disabled: busy, className: wallet?.w === w ? 'ghost' : '' }, t('connect', { w: w.name }));
    b.addEventListener('click', () => connect(w));
    return b;
  }));
  $('inapp').hidden = listW.length > 0;
  $('inappLinks').replaceChildren(...openInAppLinks(location.href).map(({ name, href }) => el('a', { className: 'btn ghost', href, rel: 'noopener noreferrer' }, name)));
  for (const b of document.querySelectorAll('[data-send]')) b.disabled = busy || !wallet;
}
async function connect(w) {
  try {
    const [from] = await w.provider.request({ method: 'eth_requestAccounts' });
    wallet = { w, from: String(from).toLowerCase() };
    if ($('chain').value === 'wallet') { chainId = await walletChain(); renderChains(); }
    renderWallets();
    await refresh();
  } catch (e) { say($('txState'), errText(e), 'bad'); }
}

// ---------- create / push: the coin and the list ----------
async function readCoin() {
  const s = $('coinState');
  coin.kind = $('coinToken').checked ? 'token' : 'native';
  $('tokenBox').hidden = coin.kind !== 'token';
  coin.meta = null; coin.gate = 'ok'; coin.ack = false; coin.findings = [];
  $('ackBox').hidden = true; $('ack').checked = false; $('neuroLink').hidden = true;
  say($('neuroState'), '');
  try {
    if (coin.kind === 'native') {
      coin.token = C.ZERO;
      coin.meta = await nativeMeta(chainId, wallet?.from);
    } else {
      const a = $('token').value.trim();
      if (!a) { say(s, ''); return renderList(); }
      if (!C.addressOk(kec, a)) { say(s, t('err_bad-checksum'), 'bad'); return renderList(); }
      coin.token = a.toLowerCase();
      say(s, t('checking'));
      coin.meta = await tokenMeta(chainId, coin.token, wallet?.from);
      say($('neuroState'), t('neuroChecking'));
      const href = neuroLink(chainId, coin.token);
      if (href) { $('neuroLink').href = href; $('neuroLink').hidden = false; }
      try {
        const report = await neuroRead(chainId, coin.token);
        coin.findings = report.analysis?.findings ?? [];
        coin.gate = C.tokenGate(report.analysis);
        if (coin.gate === 'block') say($('neuroState'), t('neuroBlock', { ids: riskIds(coin.findings, 'high') || 'no-code' }), 'bad');
        else if (coin.gate === 'warn') { say($('neuroState'), t('neuroWarn', { ids: riskIds(coin.findings, 'medium') })); $('ackBox').hidden = false; }
        else say($('neuroState'), t('neuroOk'), 'ok');
      } catch (e) { coin.gate = 'warn'; $('ackBox').hidden = false; say($('neuroState'), t('neuroFail', { e: String(e?.message ?? e).slice(0, 120) }), 'bad'); }
    }
    const m = coin.meta;
    say(s, t('coinRead', { name: m.name, sym: m.symbol, dec: m.decimals, bal: m.balance == null ? '–' : C.formatAmount(m.balance, m.decimals) }));
  } catch (e) { coin.meta = null; say(s, t('notToken'), 'bad'); }
  renderList();
}

function renderList() {
  const out = $('listState');
  const errs = $('listErrors');
  uriOk = false; say($('uriState'), '');
  if (!coin.meta) { list = null; say(out, ''); errs.replaceChildren(); return renderGo(); }
  const p = C.parseList($('list').value, coin.meta.decimals, kec);
  errs.replaceChildren(...p.errors.slice(0, 12).map((e) => el('li', {}, e.line ? t('listErr', { line: e.line, what: t(`err_${e.code}`, { dec: coin.meta.decimals }) }) : t(`err_${e.code}`))));
  if (p.errors.length > 12) errs.append(el('li', {}, t('moreErrors', { n: p.errors.length - 12 })));
  if (p.errors.length || !p.rows.length) { list = null; say(out, ''); return renderGo(); }
  const tree = C.buildTree(kec, p.rows);
  list = { rows: p.rows, tree };
  const enough = coin.meta.balance == null || coin.meta.balance >= tree.total;
  say(out, `${t('listSum', { n: tree.count.toLocaleString(), total: C.formatAmount(tree.total, coin.meta.decimals), sym: coin.meta.symbol })}${enough ? '' : ` — ${t('notEnough')}`}`, enough ? 'ok' : 'bad');
  renderGo();
}

function windowOf() {
  const start = $('start').value ? Math.floor(new Date($('start').value).getTime() / 1000) : Math.floor(Date.now() / 1000);
  const days = Number($('days').value);
  if (!Number.isInteger(days) || days < C.LIMITS.minDays || days > C.LIMITS.maxDays || !Number.isFinite(start)) return null;
  const now = Math.floor(Date.now() / 1000);
  const s = Math.max(start, now);
  if (s > now + C.LIMITS.maxStartDays * 86400) return null;
  return { start: s, deadline: s + days * 86400 };
}

function renderGo() {
  const why = (() => {
    if (!wallet) return t('needWallet');
    if (!coin.meta) return t('needCoin');
    if (coin.gate === 'block') return t('blocked');
    if (coin.gate === 'warn' && !$('ack').checked) return t('needAck');
    if (!list) return t('needList');
    if (coin.meta.balance != null && coin.meta.balance < list.tree.total) return t('notEnough');
    return '';
  })();
  const createWhy = why || (!windowOf() ? t('badWindow') : !uriOk ? t('needUri') : '');
  $('createBtn').disabled = busy || !!createWhy;
  say($('createWhy'), createWhy);
  $('download').disabled = !list;
  $('uriCheck').disabled = busy || !list;
  const b = list ? C.batches(list.tree.entries).length : 0;
  $('pushBtn').textContent = t('pushBtn', { n: list ? list.tree.count.toLocaleString() : 0, b });
  $('pushBtn').disabled = busy || !!why;
  say($('pushWhy'), why);
}

async function checkUri() {
  const s = $('uriState');
  uriOk = false;
  const uri = $('uri').value.trim();
  if (!C.listUrlOk(uri)) { say(s, t('badUri'), 'bad'); return renderGo(); }
  say(s, t('checking'));
  try {
    const r = await fetch(C.fetchUrlOf(uri), { cache: 'no-store', credentials: 'omit' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const tree = C.readListFile(kec, await r.text());
    const why = tree.root === list.tree.root ? 'ok' : 'root';
    uriOk = why === 'ok';
    say(s, uriOk ? t('uriOk') : t('uriBad', { why }), uriOk ? 'ok' : 'bad');
  } catch (e) { say(s, t('uriBad', { why: String(e?.message ?? e).slice(0, 100) }), 'bad'); }
  renderGo();
}

async function create() {
  const win = windowOf();
  if (busy || !wallet || !list || !uriOk || !win) return;
  busy = true; renderWallets(); renderGo();
  const s = $('txState');
  try {
    await onChain(chainId);
    if (!(await serviceOn(chainId)).factory) throw new Error(t('notHere'));
    const total = list.tree.total;
    if (coin.kind === 'token') {
      const allowance = C.decodeUint(await call(chainId, coin.token, C.encodeAllowance(wallet.from, C.SERVICE.factory)));
      if (allowance < total) {
        say(s, t('approving', { total: C.formatAmount(total, coin.meta.decimals), sym: coin.meta.symbol }));
        await send(coin.token, C.encodeApprove(C.SERVICE.factory, total));
      }
    }
    const data = C.encodeCreate({ token: coin.token, root: list.tree.root, total, count: list.tree.count, start: win.start, deadline: win.deadline, uri: $('uri').value.trim() });
    const receipt = await send(C.SERVICE.factory, data, coin.kind === 'native' ? total : 0n);
    const c = C.campaignFromReceipt(receipt);
    if (!c) throw new Error('no CampaignCreated log');
    say(s, '');
    const href = C.campaignLink(`${location.origin}${location.pathname}`, chainId, c);
    $('done').hidden = false;
    $('doneLink').textContent = href;
    $('doneLink').href = href;
  } catch (e) { say(s, errText(e), 'bad'); } finally { busy = false; renderWallets(); renderGo(); }
}

async function push() {
  if (busy || !wallet || !list) return;
  busy = true; renderWallets(); renderGo();
  const s = $('txState');
  try {
    await onChain(chainId);
    if (!(await serviceOn(chainId)).multisend) throw new Error(t('notHere'));
    const parts = C.batches(list.tree.entries);
    if (coin.kind === 'token') {
      const allowance = C.decodeUint(await call(chainId, coin.token, C.encodeAllowance(wallet.from, C.SERVICE.multisend)));
      if (allowance < list.tree.total) {
        say(s, t('approving', { total: C.formatAmount(list.tree.total, coin.meta.decimals), sym: coin.meta.symbol }));
        await send(coin.token, C.encodeApprove(C.SERVICE.multisend, list.tree.total));
      }
    }
    for (let i = 0; i < parts.length; i++) {
      $('pushState').textContent = t('pushing', { i: i + 1, b: parts.length });
      const to = parts[i].map((e) => e.address);
      const amounts = parts[i].map((e) => e.amount);
      if (coin.kind === 'native') await send(C.SERVICE.multisend, C.encodeSendNative(to, amounts), amounts.reduce((a, b) => a + b, 0n));
      else await send(C.SERVICE.multisend, C.encodeSendToken(coin.token, to, amounts));
    }
    say(s, '');
    $('pushState').textContent = t('pushed', { n: list.tree.count.toLocaleString() });
  } catch (e) { say(s, errText(e), 'bad'); } finally { busy = false; renderWallets(); renderGo(); }
}

// ---------- claim ----------
async function openCampaign(id, address) {
  const s = $('claimState');
  campaign = null;
  $('claimBox').hidden = true;
  say($('claimList'), ''); say($('youState'), '');
  try {
    say(s, t('checking'));
    if (!C.decodeBool(await call(id, C.SERVICE.factory, C.encodeAddr(C.SEL.isCampaign, address)))) { say(s, t('notCampaign'), 'bad'); return; }
    const info = C.decodeInfo(await call(id, address, C.SEL.info));
    const meta = info.token === C.ZERO ? await nativeMeta(id) : await tokenMeta(id, info.token);
    campaign = { id, address, info, meta, tree: null };
    $('claimBox').hidden = false;
    say(s, '');
    const fmt = (v) => C.formatAmount(v, meta.decimals);
    $('cCoin').textContent = info.token === C.ZERO ? `${meta.symbol} · ${chainOf(id).name}` : `${meta.symbol} · ${info.token} · ${chainOf(id).name}`;
    $('cNums').textContent = t('cInfo', { sym: meta.symbol, claimed: fmt(info.claimed), total: fmt(info.total), count: info.claimCount.toLocaleString(), n: info.count.toLocaleString() });
    const d = (x) => new Date(x * 1000).toLocaleString(L);
    const st = C.stateOf(info, await chainNow(id));
    campaign.state = st;
    say($('cWhen'), `${t(`state_${st}`)} · ${t('cWindow', { from: d(info.start), to: d(info.deadline) })}`, st === 'open' ? 'ok' : st === 'upcoming' ? '' : 'bad');
    const href = info.token === C.ZERO ? null : neuroLink(id, info.token);
    $('cNeuro').hidden = !href;
    if (href) $('cNeuro').href = href;
    if (info.token !== C.ZERO) {
      say($('cRisk'), t('neuroChecking'));
      neuroRead(id, info.token).then((r) => {
        const g = C.tokenGate(r.analysis);
        const f = r.analysis?.findings ?? [];
        say($('cRisk'), g === 'block' ? t('cRiskHigh', { ids: riskIds(f, 'high') || 'no-code' }) : g === 'warn' ? t('neuroWarn', { ids: riskIds(f, 'medium') }) : t('neuroOk'), g === 'block' ? 'bad' : g === 'ok' ? 'ok' : '');
      }, () => say($('cRisk'), ''));
    } else say($('cRisk'), '');
    // the published list: downloaded, rebuilt here, and compared with the chain's numbers before it is used
    if (!C.listUrlOk(info.uri)) { say($('claimList'), t('listBad', { why: 'uri' }), 'bad'); return; }
    say($('claimList'), t('listLoading'));
    try {
      const r = await fetch(C.fetchUrlOf(info.uri), { cache: 'no-store', credentials: 'omit' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const tree = C.readListFile(kec, await r.text());
      const why = C.checkList(tree, info);
      if (why !== 'ok') { say($('claimList'), t('listBad', { why }), 'bad'); return; }
      campaign.tree = tree;
      say($('claimList'), t('listOk', { n: tree.count.toLocaleString() }), 'ok');
    } catch (e) { say($('claimList'), t('listNoFetch', { e: String(e?.message ?? e).slice(0, 100) }), 'bad'); return; }
    if (!$('whoAddr').value && wallet) $('whoAddr').value = wallet.from;
    await renderYou();
  } catch (e) { say(s, errText(e), 'bad'); }
}

async function renderYou() {
  const s = $('youState');
  $('claimBtn').hidden = true;
  if (!campaign?.tree) return;
  const a = $('whoAddr').value.trim();
  if (!a) { say(s, ''); return; }
  if (!C.addressOk(kec, a)) { say(s, t('err_bad-address'), 'bad'); return; }
  const p = C.proofFor(campaign.tree, a);
  if (!p) { say(s, t('notListed'), 'bad'); return; }
  if (C.rootOf(kec, p.index, a, p.amount, p.proof) !== campaign.info.root.toLowerCase()) { say(s, t('listBad', { why: 'proof' }), 'bad'); return; }
  const done = C.decodeBool(await call(campaign.id, campaign.address, C.encodeIsClaimed(p.index)));
  const amt = `${C.formatAmount(p.amount, campaign.meta.decimals)} ${campaign.meta.symbol}`;
  if (done) { say(s, `${t('youGet', { amt })} ${t('alreadyClaimed')}`); return; }
  say(s, t('youGet', { amt }), 'ok');
  $('claimBtn').hidden = campaign.state !== 'open';
}

async function claim() {
  if (busy || !wallet || !campaign?.tree) return;
  const a = $('whoAddr').value.trim().toLowerCase();
  const p = C.proofFor(campaign.tree, a);
  if (!p) return;
  busy = true; renderWallets();
  try {
    await onChain(campaign.id);
    await send(campaign.address, C.encodeClaim(p.index, a, p.amount, p.proof));
    say($('txState'), t('claimed'), 'ok');
    await openCampaign(campaign.id, campaign.address);
  } catch (e) { say($('txState'), errText(e), 'bad'); } finally { busy = false; renderWallets(); }
}

// ---------- mine ----------
async function renderMine() {
  const box = $('mineList');
  if (!wallet) { box.replaceChildren(el('li', {}, t('needWallet'))); return; }
  try {
    if (!(await serviceOn(chainId)).factory) { box.replaceChildren(el('li', {}, t('notHere'))); return; }
    const mine = C.decodeAddresses(await call(chainId, C.SERVICE.factory, C.encodeAddr(C.SEL.campaignsOf, wallet.from)));
    if (!mine.length) { box.replaceChildren(el('li', {}, t('mineNone'))); return; }
    const now = await chainNow(chainId);
    const items = await Promise.all(mine.slice(-50).reverse().map(async (addr) => {
      const info = C.decodeInfo(await call(chainId, addr, C.SEL.info));
      const meta = info.token === C.ZERO ? await nativeMeta(chainId) : await tokenMeta(chainId, info.token);
      const st = C.stateOf(info, now);
      const li = el('li');
      const href = C.campaignLink(`${location.origin}${location.pathname}`, chainId, addr);
      li.append(el('a', { href, className: 'mono' }, addr), el('br'),
        document.createTextNode(`${t(`state_${st}`)} · ${t('cInfo', { sym: meta.symbol, claimed: C.formatAmount(info.claimed, meta.decimals), total: C.formatAmount(info.total, meta.decimals), count: info.claimCount, n: info.count })} · ${t('left', { v: C.formatAmount(info.balance, meta.decimals), sym: meta.symbol })}`));
      const row = el('div', { className: 'row' });
      if (!info.aborted && info.claimCount === 0) {
        const b = el('button', { type: 'button', className: 'ghost' }, t('abortBtn'));
        b.dataset.send = '1';
        b.addEventListener('click', () => act(addr, C.SEL.abort));
        row.append(b);
      }
      if ((info.aborted || now >= info.deadline) && info.balance > 0n) {
        const b = el('button', { type: 'button' }, t('sweepBtn'));
        b.dataset.send = '1';
        b.addEventListener('click', () => act(addr, C.SEL.sweep));
        row.append(b);
      }
      li.append(row);
      return li;
    }));
    box.replaceChildren(...items);
    renderWallets();
  } catch (e) { box.replaceChildren(el('li', {}, errText(e))); }
}
async function act(addr, sel) {
  if (busy || !wallet) return;
  busy = true; renderWallets();
  try { await onChain(chainId); await send(addr, sel); say($('txState'), t('done'), 'ok'); } catch (e) { say($('txState'), errText(e), 'bad'); } finally { busy = false; renderWallets(); renderMine(); }
}

// ---------- find wallets (wallet-finder-core.js) ----------
const finder = { rows: null, contracts: new Set(), removedAtSource: [], dec: 18, sym: '', removed: [], kept: [], alloc: [], running: false };
const fSource = () => ($('fSrcBq').checked ? 'bq' : $('fSrcCosmos').checked ? 'cosmos' : 'logs');
const wholeOr0 = (text, dec) => { const s = String(text).trim(); if (!s || /^0*(\.0*)?$/.test(s)) return 0n; return C.parseAmount(s, dec); };
const fSay = (text, cls) => say($('fState'), text, cls);

function renderFindSource() {
  const s = fSource();
  $('fLogs').hidden = s !== 'logs';
  $('fBq').hidden = s !== 'bq';
  $('fCosmos').hidden = s !== 'cosmos';
}

/** Run one source: the rows to filter (with balances), or a message on the page. */
async function findRun(fn) {
  if (finder.running) return;
  finder.running = true;
  for (const b of ['fScan', 'fHolders']) $(b).disabled = true;
  try { await fn(); } catch (e) { finder.rows = null; fSay(t('fFailed', { e: String(e?.message ?? e).slice(0, 180) }), 'bad'); }
  finally { finder.running = false; for (const b of ['fScan', 'fHolders']) $(b).disabled = false; renderFind(); }
}

/** Contracts among the wallets that hold something (the others are removed anyway); the checkbox decides if they go. */
async function contractsOf(id, rows) {
  const holding = rows.filter((r) => r.address && r.amount != null && r.amount > 0n).map((r) => r.address);
  fSay(t('fCode', { n: holding.length.toLocaleString() }));
  return W.contractsAmong((m, p) => read(id, m, p), holding);
}

async function findLogs() {
  const token = $('fToken').value.trim();
  if (!C.isAddr(token)) { fSay(t('notToken'), 'bad'); return; }
  const blocks = Math.trunc(Number($('fBlocks').value));
  if (!(blocks >= 1 && blocks <= W.FIND.maxBlocks)) { fSay(t('fBadNumber'), 'bad'); return; }
  const id = chainId;
  const rpc = (m, p) => read(id, m, p);
  const meta = await tokenMeta(id, token);
  const latest = Number(BigInt(await rpc('eth_blockNumber', [])));
  const from = Math.max(0, latest - blocks + 1);
  const scan = await W.scanTransfers(rpc, { token, fromBlock: from, toBlock: latest, onProgress: (p) => fSay(t('fScanning', { at: p.at.toLocaleString(), to: p.to.toLocaleString(), n: p.wallets.toLocaleString() })) });
  const [a, b] = await Promise.all([from, scan.scannedTo].map((n) => rpc('eth_getBlockByNumber', [`0x${n.toString(16)}`, false]).then((x) => ({ number: n, time: Number(BigInt(x.timestamp)) }))));
  let list = [...scan.seen.values()];
  const cut = list.length > W.FIND.maxCandidates;
  if (cut) list = list.sort((x, y) => x.txs - y.txs).slice(0, W.FIND.maxCandidates);
  const bal = await W.readBalances(rpc, token, list.map((r) => r.address), { onProgress: (p) => fSay(t('fBalances', { done: p.done.toLocaleString(), of: p.of.toLocaleString() })) });
  const rows = list.map((r) => ({ address: r.address, amount: bal.get(r.address), txs: r.txs, funder: r.funder, fundedAt: W.blockTime(r.fundedBlock, a, b), funderTxs: r.funder ? scan.seen.get(r.funder)?.txs ?? null : null }));
  const contracts = await contractsOf(id, rows);
  Object.assign(finder, { rows, contracts, dec: meta.decimals, sym: meta.symbol, removedAtSource: [] });
  fSay(`${t('fFound', { n: rows.length.toLocaleString(), sym: meta.symbol, chain: chainOf(id).name, logs: scan.logs.toLocaleString() })}${scan.truncated ? ` ${t('fTruncated', { at: scan.scannedTo.toLocaleString() })}` : ''}${cut ? ` ${t('fCut', { n: W.FIND.maxCandidates.toLocaleString() })}` : ''}`, scan.truncated || cut ? '' : 'ok');
}

function makeSql() {
  const token = $('fBqToken').value.trim();
  try {
    $('fSqlOut').value = W.bigQuerySql({ token: token || null, months: $('fMonths').value, maxTxs: $('fMaxTxs').value, limit: $('fLimit').value });
    $('fSqlOut').hidden = false; $('fSqlCopy').hidden = false;
    fSay(t('fSqlReady'), 'ok');
  } catch (e) { $('fSqlOut').hidden = true; $('fSqlCopy').hidden = true; fSay(e.message === 'bad-token' ? t('notToken') : t('fBadNumber'), 'bad'); }
}

async function findCsv(text) {
  const p = W.parseFinderCsv(text);
  if (p.errors.some((e) => e.code === 'no-header' || e.code === 'empty')) { fSay(t('fCsvBad'), 'bad'); return; }
  const token = $('fBqToken').value.trim() || null;
  if (token && !C.isAddr(token)) { fSay(t('notToken'), 'bad'); return; }
  const rpc = (m, q) => read(1, m, q);
  const meta = token ? await tokenMeta(1, token) : { decimals: 18, symbol: 'ETH' };
  const bal = await W.readBalances(rpc, token, p.rows.map((r) => r.address), { onProgress: (q) => fSay(t('fBalances', { done: q.done.toLocaleString(), of: q.of.toLocaleString() })) });
  const rows = p.rows.map((r) => ({ ...r, amount: bal.get(r.address) }));
  Object.assign(finder, { rows, contracts: new Set(), dec: meta.decimals, sym: meta.symbol, removedAtSource: [] });
  fSay(`${t('fFound', { n: rows.length.toLocaleString(), sym: meta.symbol, chain: 'Ethereum', logs: '—' })}${p.errors.length ? ` ${t('fCsvSkipped', { n: p.errors.length })}` : ''}`, 'ok');
}

async function findCosmos() {
  const dec = Math.trunc(Number($('fDec').value));
  if (!(dec >= 0 && dec <= 36)) { fSay(t('fBadNumber'), 'bad'); return; }
  const denom = $('fDenom').value.trim();
  const r = await W.cosmosHolders((u) => getJson(u), $('fRest').value.trim(), denom, { onProgress: (p) => fSay(t('fPages', { pages: p.pages, n: p.holders.toLocaleString() })) });
  Object.assign(finder, { rows: r.rows, contracts: new Set(), dec, sym: denom, removedAtSource: r.removed });
  fSay(`${t('fFound', { n: r.rows.length.toLocaleString(), sym: denom, chain: 'Cosmos', logs: '—' })}${r.truncated ? ` ${t('fCut', { n: r.rows.length.toLocaleString() })}` : ''}`, r.truncated ? '' : 'ok');
}

/** Filter + amounts, from what the page holds; nothing is read here. */
function renderFind() {
  renderFindSource();
  const share = $('fShare').checked;
  $('fEachBox').hidden = share; $('fShareBox').hidden = !share; $('fCapBox').hidden = !share;
  const none = () => { finder.kept = []; finder.alloc = []; $('fUse').disabled = true; $('fDownload').disabled = true; };
  if (!finder.rows) { say($('fSum'), ''); $('fWhy').replaceChildren(); $('fRemoved').replaceChildren(); say($('fAllocState'), ''); return none(); }
  const min = wholeOr0($('fMin').value, finder.dec);
  const maxTxs = Number($('fMaxTxs').value);
  const group = Math.trunc(Number($('fGroup').value));
  const hours = Number($('fHours').value);
  if (min === null || !(maxTxs >= 1) || !(group >= 0) || !(hours > 0)) { say($('fSum'), t('fBadNumber'), 'bad'); return none(); }
  const exclude = new Set(($('fExclude').value.match(/0x[0-9a-fA-F]{40}/g) ?? []).map((a) => a.toLowerCase()));
  const f = W.filterWallets(finder.rows, { min, maxTxs, contracts: $('fNoContracts').checked ? finder.contracts : new Set(), group, windowSec: hours * 3600, exclude }, clusterByFunder);
  finder.kept = f.kept;
  finder.removed = [...finder.removedAtSource, ...f.removed];
  const counts = W.reasonCounts(finder.removed);
  say($('fSum'), t('fKept', { kept: f.kept.length.toLocaleString(), all: (finder.rows.length + finder.removedAtSource.length).toLocaleString() }), f.kept.length ? 'ok' : 'bad');
  $('fWhy').replaceChildren(...Object.entries(counts).map(([k, n]) => el('li', {}, `${t(`fWhy_${k}`)}: ${n.toLocaleString()}`)),
    ...(f.groups.length ? [el('li', {}, t('fGroups', { n: f.groups.length.toLocaleString() }))] : []));
  $('fRemoved').replaceChildren(...finder.removed.slice(0, 200).map((r) => el('li', {}, `${r.address} — ${t(`fWhy_${r.reason}`)}${r.detail ? ` (${r.detail})` : ''}`)));
  // amounts, in the airdrop coin (the one chosen under "Claim campaign" / "Send now"; 18 decimals until one is read)
  const dec = coin.meta?.decimals ?? 18;
  const opts = share
    ? { mode: 'share', total: wholeOr0($('fTotal').value, dec), cap: wholeOr0($('fCap').value, dec) }
    : { mode: 'equal', each: wholeOr0($('fEach').value, dec) };
  if (Object.values(opts).some((v) => v === null)) { say($('fAllocState'), t('fBadNumber'), 'bad'); finder.alloc = []; }
  else {
    finder.alloc = W.allocate(f.kept, opts).slice(0, C.LIMITS.maxRows);
    const total = finder.alloc.reduce((s, r) => s + r.amount, 0n);
    say($('fAllocState'), finder.alloc.length ? t('fAlloc', { n: finder.alloc.length.toLocaleString(), total: C.formatAmount(total, dec), dec }) : t('fNoAlloc'), finder.alloc.length ? 'ok' : 'bad');
  }
  $('fUse').disabled = !finder.alloc.length;
  $('fDownload').disabled = !finder.rows.length;
}

function useFound() {
  if (!finder.alloc.length) return;
  $('list').value = W.listText(finder.alloc, coin.meta?.decimals ?? 18, (a) => C.checksum(kec, a));
  mode = 'create';
  refresh();
  $('h-list').scrollIntoView({ block: 'start' });
}

function downloadReport() {
  const kept = finder.kept.map((r) => [r.address ?? r.account, 'kept', '', '']);
  const gone = finder.removed.map((r) => [r.address, 'removed', r.reason, r.detail ?? '']);
  const csv = ['address,status,reason,detail', ...[...kept, ...gone].map((x) => x.map((v) => String(v ?? '').replace(/[,\n\r"]/g, ' ')).join(','))].join('\n');
  const a = el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'wallet-finder-report.csv' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

// ---------- page ----------
function renderMode() {
  for (const m of MODES) {
    $(`m-${m}`).setAttribute('aria-selected', String(m === mode));
    $(`p-${m}`).hidden = m !== mode;
  }
  $('p-coin').hidden = mode !== 'create' && mode !== 'push';
  $('p-when').hidden = mode !== 'create';
}
async function refresh() {
  renderMode();
  renderService();
  if (mode === 'create' || mode === 'push') await readCoin();
  if (mode === 'mine') await renderMine();
  if (mode === 'claim' && campaign) await renderYou();
  if (mode === 'find') renderFind();
}

function applyLang() {
  document.documentElement.lang = L;
  $('lang').value = L;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t(e.dataset.t);
  for (const e of document.querySelectorAll('[data-ph]')) e.placeholder = t(e.dataset.ph);
  renderChains(); renderWallets(); renderGo(); renderFind();
  if (campaign) openCampaign(campaign.id, campaign.address);
}

$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(LANG_KEY, L); applyLang(); });
for (const m of MODES) $(`m-${m}`).addEventListener('click', () => { mode = m; refresh(); });
$('chain').addEventListener('change', async () => {
  const v = $('chain').value;
  if (v === 'wallet') {
    if (!wallet) { say($('txState'), t('needWallet'), 'bad'); renderChains(); return; }
    chainId = await walletChain();
  } else chainId = Number(v);
  renderChains();
  refresh();
});
$('coinNative').addEventListener('change', readCoin);
$('coinToken').addEventListener('change', readCoin);
let tokenTimer = 0;
$('token').addEventListener('input', () => { clearTimeout(tokenTimer); tokenTimer = setTimeout(readCoin, 500); });
$('ack').addEventListener('change', renderGo);
$('list').addEventListener('input', renderList);
$('listFile').addEventListener('change', async () => {
  const f = $('listFile').files?.[0];
  if (!f) return;
  if (f.size > 5_000_000) { say($('listState'), t('err_too-many'), 'bad'); return; }
  $('list').value = await f.text();
  renderList();
});
for (const id of ['start', 'days']) $(id).addEventListener('input', renderGo);
$('uri').addEventListener('input', () => { uriOk = false; say($('uriState'), ''); renderGo(); });
$('uriCheck').addEventListener('click', checkUri);
$('download').addEventListener('click', () => {
  if (!list) return;
  const a = el('a', { href: URL.createObjectURL(new Blob([C.listFile(list.tree)], { type: 'text/csv' })), download: `airdrop-list-${list.tree.root.slice(2, 10)}.csv` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
});
$('createBtn').addEventListener('click', create);
$('pushBtn').addEventListener('click', push);
$('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('doneLink').href); $('copy').textContent = t('copied'); } catch { /* the link is on the page */ } });
$('openBtn').addEventListener('click', () => {
  const v = $('campaignIn').value.trim();
  let l = null;
  try { l = C.readLink(new URL(v).search); } catch { if (C.isAddr(v)) l = { chainId, campaign: v.toLowerCase() }; }
  if (!l) { say($('claimState'), t('badLink'), 'bad'); return; }
  chainId = l.chainId; renderChains();
  openCampaign(l.chainId, l.campaign);
});
$('whoAddr').addEventListener('input', () => renderYou().catch(() => {}));
$('claimBtn').addEventListener('click', claim);
for (const id of ['fSrcLogs', 'fSrcBq', 'fSrcCosmos']) $(id).addEventListener('change', () => { finder.rows = null; fSay(''); renderFind(); });
$('fScan').addEventListener('click', () => findRun(findLogs));
$('fHolders').addEventListener('click', () => findRun(findCosmos));
$('fSql').addEventListener('click', makeSql);
$('fSqlCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('fSqlOut').value); $('fSqlCopy').textContent = t('copied'); } catch { $('fSqlOut').select(); } });
$('fCsv').addEventListener('change', () => {
  const f = $('fCsv').files?.[0];
  if (!f) return;
  if (f.size > 20_000_000) { fSay(t('fCsvBad'), 'bad'); return; }
  findRun(async () => findCsv(await f.text()));
});
for (const id of ['fMin', 'fMaxTxs', 'fGroup', 'fHours', 'fExclude', 'fEach', 'fTotal', 'fCap']) $(id).addEventListener('input', renderFind);
for (const id of ['fNoContracts', 'fEqual', 'fShare']) $(id).addEventListener('change', renderFind);
$('fUse').addEventListener('click', useFound);
$('fDownload').addEventListener('click', downloadReport);

applyLang();
refresh();
if (link) { $('campaignIn').value = location.href; openCampaign(link.chainId, link.campaign); }
