// offline-transfers.html: ZetaphyOfflineTransfers on ZETAPHY mainnet (docs/OFFLINE-TRANSFERS.md), in a browser.
//   key   an ML-DSA-44 vault key: a 32-byte seed kept in this browser encrypted with a passphrase (offline-core.js
//         encryptKey: PBKDF2 + AES-GCM), unlocked in memory only and locked again after 10 minutes; a CLI seed
//         (~/.zetaphy/offline-vault.seed) imports, and the backup file is the encrypted blob
//   1     fill(publicKey, token, amount) + ZTPHY as value, from the connected wallet (a token: approved exactly first)
//   2     sign a transfer with no network at all: the ZOTX1: text the CLI reads too (offline-transfers-core.js)
//   3     check a transfer (offline: the signature; online: the vault, the nonce and the contract's own check()),
//         then send it from the connected wallet: the fee goes to whoever sends
//   claim ZTPHY others sent to the connected address (owed)
// The contract comes from hub-config.json (mainnet.offlineTransfers, build.mjs); without it the page says so and asks
// nothing. Every transaction is simulated with eth_call first. Everything shown is set with textContent.
import { NETWORKS, addChainParams } from './network.js';
import { getJson, rpcCall } from './rpc.js';
import { discoverWallets, openInAppLinks } from './wallet/wallets.js';
import { encryptKey, decryptKey } from './offline-core.js';
import { toUnits, fromUnits } from './swap-any-core.js';
import { decodeArgs, toHex, fromHex } from './work-core.js';
import * as ot from './offline-transfers-core.js';
import { OT } from './offline-transfers-i18n.js';

const NET = NETWORKS.mainnet;
const LANGS = Object.keys(OT);
const LANG_KEY = 'zetaphy-hub:lang';
const VAULT_KEY = 'zetaphy-hub:offline-vault';
const LOCK_AFTER_MS = 10 * 60 * 1000;
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* blocked */ } },
};
let L = [new URLSearchParams(location.search).get('lang'), store.get(LANG_KEY), (navigator.language || 'en').slice(0, 2)].find((x) => LANGS.includes(x)) ?? 'en';
const t = (key, v = {}) => (OT[L][key] ?? OT.en[key] ?? key).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
const say = (el, text, cls = '') => { el.textContent = text; el.className = `state ${cls}`.trim(); };
const hex = (n) => `0x${BigInt(n).toString(16)}`;
const err = (e) => (e?.code === 4001 ? t('rejected') : e?.plain ? e.message
  : /quantum-locked/i.test(String(e?.message ?? e)) ? t('qLocked')
  : /insufficient (balance|funds)/i.test(String(e?.message ?? e)) ? t('lowFunds') : t('failed', { e: String(e?.message ?? e).slice(0, 160) }));
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;

let C = null; // { address } of ZetaphyOfflineTransfers on mainnet
let libsP = null;
const libs = () => (libsP ??= import('./wallet/vendor/pqwallet.js').then((w) => ({ k: w.keccak_256, ml: w.ml_dsa44 })));
let account = null; // { provider, from, name }
let walletBal = null; // the connected wallet's ZTPHY on ZETAPHY (wei), shown next to its address
let busy = false;
let vault = null;   // unlocked: { publicKey, secretKey, keyHash }, in memory only
let lockTimer = null;
let inbox = null;   // the transfer being checked, decoded, once it passed

// ---------- the stored key (encrypted seed + its public key and key hash)
const H32 = /^0x[0-9a-f]{64}$/;
const PK = new RegExp(`^0x[0-9a-f]{${ot.PK_BYTES * 2}}$`);
const cleanBlob = (b) => (b && b.v === 1 && H32.test(String(b.kh)) && PK.test(String(b.pk)) && String(b.address) === String(b.kh).slice(0, 42) ? b : null);
const blob = () => { try { return cleanBlob(JSON.parse(store.get(VAULT_KEY) ?? 'null')); } catch { return null; } };

function setVault(v) {
  if (vault) vault.secretKey?.fill(0);
  vault = v;
  clearTimeout(lockTimer);
  if (v) lockTimer = setTimeout(() => { setVault(null); renderKey(); }, LOCK_AFTER_MS);
}

async function saveSeed(seed, pass) {
  const { k, ml } = await libs();
  const { publicKey, secretKey } = ml.keygen(seed);
  const kh = ot.keyHash(k, publicKey);
  const b = { ...(await encryptKey({}, seed, pass, kh.slice(0, 42))), pk: toHex(publicKey), kh };
  seed.fill(0);
  if (!store.set(VAULT_KEY, JSON.stringify(b))) throw new Error('storage');
  setVault({ publicKey, secretKey, keyHash: kh });
}

async function unlock(pass) {
  const b = blob();
  const { k, ml } = await libs();
  const seed = await decryptKey({}, b, pass);
  const { publicKey, secretKey } = ml.keygen(seed);
  seed.fill(0);
  if (ot.keyHash(k, publicKey) !== b.kh) throw new Error('passphrase');
  setVault({ publicKey, secretKey, keyHash: b.kh });
}

// ---------- the chain
const call = (to, data, from, value) => rpcCall(NET.rpc, 'eth_call', [{ ...(from ? { from } : {}), to, data, ...(value ? { value: hex(value) } : {}) }, 'latest']);
const read = async (data) => { const { k } = await libs(); return call(C.address, data(k)); };
const u = (h) => decodeArgs(['uint256'], h)[0];

async function onChain(provider) {
  const want = hex(NET.chainId);
  if (String(await provider.request({ method: 'eth_chainId' })).toLowerCase() === want) return;
  say($('txState'), t('switching'));
  try { await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: want }] }); } catch (e) {
    if (e?.code === 4001) throw e;
    await provider.request({ method: 'wallet_addEthereumChain', params: [addChainParams(NET)] });
  }
  if (String(await provider.request({ method: 'eth_chainId' })).toLowerCase() !== want) throw new Error('the wallet is not on ZETAPHY (3659): nothing was sent');
}

async function receipt(h) {
  for (let i = 0; i < 120; i++) {
    const r = await rpcCall(NET.rpc, 'eth_getTransactionReceipt', [h]).catch(() => null);
    if (r) { if (r.status !== '0x1') throw new Error(`reverted: ${h}`); return r; }
    await new Promise((res) => setTimeout(res, 2000));
  }
  throw new Error(`no receipt yet for ${h}`);
}

/** Simulate, ask the wallet, wait: the tx hash. */
async function send(to, data, value = 0n) {
  const { provider, from } = account;
  await onChain(provider);
  say($('txState'), t('checking'));
  if (value > 0n) {
    // A clear message instead of the node's "insufficient balance for transfer" (the wallet needs value plus gas)
    const bal = BigInt(await rpcCall(NET.rpc, 'eth_getBalance', [from, 'latest']));
    if (bal <= value) throw Object.assign(new Error(t('lowBalance', { have: fromUnits(bal, 18), need: fromUnits(value, 18) })), { plain: true });
  }
  await call(to, data, from, value);
  say($('txState'), t('sending'));
  const h = await provider.request({ method: 'eth_sendTransaction', params: [{ from, to, data, value: hex(value) }] });
  say($('txState'), t('waiting'));
  await receipt(h);
  return h;
}

async function run(fn) {
  if (busy) return;
  if (!account) { say($('txState'), t('needWallet'), 'bad'); return; }
  busy = true; render();
  $('done').hidden = true;
  try {
    const h = await fn();
    say($('txState'), '');
    $('txLink').href = `https://explorer.sawasdeecoin.com/?network=mainnet#/tx/${h}`;
    $('done').hidden = false;
  } catch (e) { say($('txState'), err(e), 'bad'); }
  finally { busy = false; render(); readHeld(); readOwed(); readWallet(); }
}

// ---------- the key box
async function readHeld() {
  const b = blob();
  if (!b || !C) { $('held').textContent = ''; return; }
  const v = await read((k) => ot.heldData(k, b.kh)).then(u).catch(() => null);
  $('held').textContent = v == null ? '' : t('held', { v: fromUnits(v, 18) });
}

function renderKey() {
  const b = blob();
  $('keyNone').hidden = !!b;
  $('keyHave').hidden = !b;
  if (b) $('keyId').textContent = t('keyId', { id: short(b.kh) });
  $('locked').hidden = !!vault;
  $('lock').hidden = !vault;
  $('sign').disabled = !vault;
  if (!vault) say($('signState'), b ? t('needUnlock') : '');
  else if ($('signState').textContent === t('needUnlock')) say($('signState'), '');
}

$('create').addEventListener('click', async () => {
  const p = $('pass').value;
  if (p.length < 10) return say($('keyState'), t('passShort'), 'bad');
  if (p !== $('pass2').value) return say($('keyState'), t('passMismatch'), 'bad');
  say($('keyState'), '…');
  try { await saveSeed(globalThis.crypto.getRandomValues(new Uint8Array(32)), p); $('pass').value = $('pass2').value = ''; say($('keyState'), ''); }
  catch (e) { say($('keyState'), err(e), 'bad'); }
  renderKey(); readHeld();
});
$('import').addEventListener('click', async () => {
  const raw = $('seed').value.trim();
  const p = $('pass').value;
  if (p.length < 10) return say($('keyState'), t('passShort'), 'bad');
  if (p !== $('pass2').value) return say($('keyState'), t('passMismatch'), 'bad');
  if (!/^0x[0-9a-fA-F]{64}$/.test(raw)) return say($('keyState'), t('badSeed'), 'bad');
  say($('keyState'), '…');
  try { await saveSeed(fromHex(raw), p); $('seed').value = $('pass').value = $('pass2').value = ''; say($('keyState'), ''); }
  catch (e) { say($('keyState'), err(e), 'bad'); }
  renderKey(); readHeld();
});
$('unlock').addEventListener('click', async () => {
  say($('keyState'), '…');
  try { await unlock($('unlockPass').value); $('unlockPass').value = ''; say($('keyState'), ''); }
  catch (e) { say($('keyState'), e?.message === 'passphrase' ? t('passWrong') : err(e), 'bad'); }
  renderKey();
});
$('lock').addEventListener('click', () => { setVault(null); renderKey(); });
$('backup').addEventListener('click', () => {
  const b = blob();
  if (!b) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([`${JSON.stringify(b, null, 2)}\n`], { type: 'application/json' }));
  a.download = `zetaphy-offline-vault-${b.kh.slice(2, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('forget').addEventListener('click', () => {
  if (!confirm(t('forgetSure'))) return;
  setVault(null);
  store.del(VAULT_KEY);
  renderKey(); readHeld();
});

// ---------- 1. fill
$('fill').addEventListener('click', () => {
  const b = blob();
  if (!b) { say($('keyState'), t('keyNone'), 'bad'); return; }
  const z = $('fillZtphy').value.trim() === '' ? 0n : toUnits($('fillZtphy').value, 18);
  const token = $('fillToken').value.trim();
  if (z == null || (token && !ot.isAddr(token))) { say($('txState'), t('r_bad'), 'bad'); return; }
  run(async () => {
    const { k } = await libs();
    let amount = 0n;
    if (token) {
      await onChain(account.provider);
      const dec = Number(u(await call(token, ot.callData(k, 'decimals'))));
      amount = toUnits($('fillTokenAmt').value, dec);
      if (!amount) throw new Error(t('r_bad'));
      const have = u(await call(token, ot.callData(k, 'allowance', [account.from, C.address])));
      if (have < amount) { say($('txState'), t('approving')); await send(token, ot.callData(k, 'approve', [C.address, amount])); }
    }
    if (z === 0n && amount === 0n) throw new Error(t('r_bad'));
    return send(C.address, ot.fillData(k, b.pk, token || ot.NATIVE, amount), z);
  });
});

// ---------- 2. sign (no network)
$('sign').addEventListener('click', async () => {
  if (!vault) return say($('signState'), t('needUnlock'), 'bad');
  const to = $('to').value.trim();
  const token = $('signToken').value.trim();
  const dec = token ? Number($('signDecimals').value) : 18;
  const hours = Number($('hours').value);
  const amount = Number.isInteger(dec) && dec >= 0 && dec <= 36 ? toUnits($('amount').value, dec) : null;
  const fee = toUnits($('fee').value || '0', 18);
  if (!ot.isAddr(to) || (token && !ot.isAddr(token)) || !amount || fee == null || !(hours > 0 && hours <= 8784)) return say($('signState'), t('r_bad'), 'bad');
  try {
    const { k, ml } = await libs();
    const s = ot.signTransfer(k, ml, vault, { chainId: NET.chainId, contract: C.address }, {
      token: token || ot.NATIVE, to, amount, fee, nonce: ot.newNonce(), deadline: BigInt(Math.floor(Date.now() / 1000) + Math.round(hours * 3600)) });
    const text = ot.encodeTransfer(s);
    $('signedText').value = text;
    $('signedBox').hidden = false;
    say($('signState'), t('signed', { n: text.length }), 'ok');
  } catch (e) { say($('signState'), err(e), 'bad'); }
});
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('signedText').value); say($('signState'), t('copied'), 'ok'); } catch { $('signedText').select(); }
});
$('save').addEventListener('click', () => {
  let n = 'transfer';
  try { n = `transfer-${ot.decodeTransfer($('signedText').value).transfer.nonce}`; } catch { /* keep */ }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([`${$('signedText').value}\n`], { type: 'text/plain' }));
  a.download = `${n}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

// ---------- 3. check and send
function verdict(reason, ok) {
  $('verdict').textContent = t(`r_${reason}`);
  $('verdict').className = `badge ${ok ? 'ok' : 'bad'}`;
}
async function check() {
  inbox = null;
  $('send').disabled = true;
  $('details').textContent = '';
  let s;
  try { s = ot.decodeTransfer($('inText').value); } catch { verdict('format', false); return; }
  const { k, ml } = await libs();
  const tr = s.transfer;
  const when = new Date(Number(tr.deadline) * 1000).toISOString().slice(0, 16).replace('T', ' ');
  const what = tr.token === ot.NATIVE ? `${fromUnits(tr.amount, 18)} ZTPHY` : `${tr.amount} × ${short(tr.token)}`;
  $('details').textContent = t('details', { a: what, to: tr.to, f: fromUnits(tr.fee, 18), d: `${when} UTC` });
  const offline = ot.checkTransfer(k, ml, s, { chainId: NET.chainId, contract: C.address });
  if (!offline.ok) { verdict(offline.reason, false); return; }
  verdict('sig', true);
  // online: the contract's own answer (vault, nonce, Neuro), when the chain answers
  say($('txState'), t('checking'));
  const code = await call(C.address, ot.checkData(k, s)).then(ot.reasonOf).catch(() => null);
  say($('txState'), '');
  if (code == null) return; // offline: the signature is all that can be known
  verdict(code, code === 'ok');
  if (code === 'ok') { inbox = s; render(); }
}
$('check').addEventListener('click', check);
$('inFile').addEventListener('change', async () => {
  const f = $('inFile').files?.[0];
  if (!f || f.size > ot.MAX_TEXT + 100) { verdict('format', false); return; }
  $('inText').value = (await f.text()).trim();
  $('inFile').value = '';
  check();
});
$('inText').addEventListener('input', () => { inbox = null; render(); });
$('send').addEventListener('click', () => {
  const s = inbox;
  if (!s) return;
  run(async () => { const { k } = await libs(); const h = await send(C.address, ot.sendData(k, s)); inbox = null; verdict('used', false); return h; });
});

// ---------- claim
async function readOwed() {
  if (!account || !C) { $('owed').textContent = ''; $('claim').disabled = true; return; }
  const v = await read((k) => ot.owedData(k, account.from)).then(u).catch(() => null);
  $('owed').textContent = v == null ? '' : v === 0n ? t('nothingOwed') : t('owed', { v: fromUnits(v, 18) });
  $('claim').disabled = busy || !v;
}
$('claim').addEventListener('click', () => run(async () => { const { k } = await libs(); return send(C.address, ot.claimData(k)); }));

// ---------- the wallet
const wallets = discoverWallets(window, () => render());
async function connect(w) {
  try {
    const [from] = await w.provider.request({ method: 'eth_requestAccounts' });
    account = { provider: w.provider, from, name: w.name };
    say($('txState'), '');
  } catch (e) { say($('txState'), err(e), 'bad'); }
  render(); readOwed(); readWallet();
}
async function readWallet() {
  const a = account;
  walletBal = null;
  if (!a) return;
  const v = await rpcCall(NET.rpc, 'eth_getBalance', [a.from, 'latest']).then(BigInt).catch(() => null);
  if (account === a) { walletBal = v; render(); }
}
function render() {
  const list = wallets.list();
  $('wallets').replaceChildren(...list.map((w) => {
    const x = document.createElement('button');
    x.type = 'button';
    x.className = account?.name === w.name ? '' : 'ghost';
    x.textContent = t('connect', { w: w.name });
    x.disabled = busy;
    x.addEventListener('click', () => connect(w));
    return x;
  }));
  $('inapp').hidden = list.length > 0;
  $('inappLinks').replaceChildren(...openInAppLinks(location.href).map(({ name, href }) => {
    const a = document.createElement('a');
    a.className = 'btn ghost'; a.href = href; a.rel = 'noopener noreferrer'; a.textContent = name;
    return a;
  }));
  $('me').textContent = account ? t('connected', { a: account.from }) + (walletBal == null ? '' : ` · ${t('walletBal', { v: fromUnits(walletBal, 18) })}`) : '';
  $('fill').disabled = busy;
  $('send').disabled = busy || !inbox;
}

// ---------- language
function applyLang() {
  document.documentElement.lang = L;
  $('lang').value = L;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  $('pass').placeholder = t('pass'); $('pass2').placeholder = t('pass2'); $('unlockPass').placeholder = t('pass');
  $('inText').placeholder = t('paste');
  for (const id of ['pass', 'pass2', 'unlockPass']) $(id).setAttribute('aria-label', $(id).placeholder);
  $('inText').setAttribute('aria-label', t('paste'));
  renderKey(); render();
  if (C) { readHeld(); readOwed(); }
}
$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(LANG_KEY, L); applyLang(); });
applyLang();
getJson(new URL('hub-config.json', location.href).href).then((c) => c?.mainnet?.offlineTransfers, () => null).then((x) => {
  C = x && ot.isAddr(x.address) ? { address: x.address.toLowerCase() } : null;
  $('notOpen').hidden = !!C;
  $('app').hidden = !C;
  if (C) { readHeld(); readOwed(); }
});
