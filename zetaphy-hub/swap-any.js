// swap-any.html: swap ZTPHY (BNB Chain, Base) for any coin through LI.FI (li.quest, no key). ZETAPHY makes no pool and
// takes no fee. The page asks LI.FI for a quote, checks every field of the answer against the form
// (swap-any-core.js checkQuote), approves an ERC-20 for exactly the amount to LI.FI's contract only, and sends what was
// checked, from the person's own wallet on the asked chain. Everything shown is set with textContent; stored: the language.
import { SA } from './swap-any-i18n.js';
import { FROM_CHAINS, TO_CHAINS, ZTPHY, NATIVE, checkForm, checkQuote, quoteUrl, tokenUrl, statusUrl, toUnits, fromUnits, allowanceData, approveData } from './swap-any-core.js';
import { discoverWallets, openInAppLinks } from './wallet/wallets.js';

const LANGS = Object.keys(SA);
const LANG_KEY = 'zetaphy-hub:lang';
const NEURO = { 56: 'bsc', 8453: 'base', 1: 'eth', 42161: 'arbitrum' };
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } },
};
let L = [new URLSearchParams(location.search).get('lang'), store.get(LANG_KEY), (navigator.language || 'en').slice(0, 2)].find((x) => LANGS.includes(x)) ?? 'en';
const t = (k, v = {}) => (SA[L][k] ?? SA.en[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
const say = (el, text, cls = '') => { el.textContent = text; el.className = `state ${cls}`.trim(); };

let checked = null; // { req, q } once a quote passed the checks
let busy = false;

function fillChains() {
  const from = Number($('fromChain').value);
  const keep = $('toChain').value;
  $('toChain').replaceChildren(...Object.entries(TO_CHAINS).map(([id, name]) => new Option(name, id)));
  $('toChain').value = TO_CHAINS[keep] ? keep : String(from);
  if ($('dirBuy').checked) $('toChain').value = String(from); // buying ZTPHY: it arrives on its own chain
  $('toChain').disabled = $('dirBuy').checked;
  fillPresets();
}
function fillPresets() {
  const chain = Number($('dirBuy').checked ? $('fromChain').value : $('toChain').value);
  const list = Object.entries(FROM_CHAINS[chain]?.tokens ?? { [TO_CHAINS[chain] ? 'Native' : '?']: NATIVE });
  $('preset').replaceChildren(new Option('—', ''), ...list.map(([sym, a]) => new Option(sym, a)));
}

function form() {
  const fromChain = Number($('fromChain').value);
  const buy = $('dirBuy').checked;
  const other = $('other').value.trim();
  const f = buy
    ? { fromChain, toChain: fromChain, fromToken: other, toToken: ZTPHY, amount: $('amount').value, slippage: $('slip').value }
    : { fromChain, toChain: Number($('toChain').value), fromToken: ZTPHY, toToken: other, amount: $('amount').value, slippage: $('slip').value };
  return f;
}

async function getJson(url) {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j?.message ?? `HTTP ${r.status}`); e.status = r.status; e.code = j?.code; throw e; }
  return j;
}

async function getQuote(from) {
  const f = form();
  const c = checkForm(f);
  $('result').hidden = true; checked = null;
  if (!c.ok) { say($('state'), t(c.error), 'bad'); return; }
  const decimals = f.fromToken.toLowerCase() === ZTPHY.toLowerCase() ? 18 : Number((await getJson(tokenUrl(f.fromChain, f.fromToken)).catch(() => ({}))).decimals);
  const fromAmount = toUnits(f.amount, decimals);
  if (fromAmount == null) { say($('state'), t('badAmount'), 'bad'); return; }
  say($('state'), t('quoting'));
  const req = { ...f, fromAmount, from };
  let q;
  try { q = await getJson(quoteUrl(req)); } catch (e) {
    say($('state'), e.status === 404 || /no (available )?(quotes|routes)/i.test(e.message) ? t('noRoute') : t('quoteFailed', { e: String(e.message).slice(0, 160) }), 'bad');
    return;
  }
  const r = checkQuote(q, req);
  if (!r.ok) { say($('state'), t('refused', { why: r.errors.join('; ') }), 'bad'); return; }
  say($('state'), '');
  checked = { req, r };
  $('youGet').textContent = `${fromUnits(r.toAmount, r.toDecimals ?? 18)} ${r.toSymbol ?? ''}`.trim();
  $('minGet').textContent = `${fromUnits(r.toAmountMin, r.toDecimals ?? 18)} ${r.toSymbol ?? ''}`.trim();
  $('via').textContent = r.tool || 'LI.FI';
  $('time').textContent = r.seconds ? t('time', { s: r.seconds }) : '';
  const otherChain = $('dirBuy').checked ? f.fromChain : f.toChain;
  const other = $('dirBuy').checked ? f.fromToken : f.toToken;
  const nk = NEURO[otherChain];
  $('neuroLink').hidden = !nk || other.toLowerCase() === NATIVE;
  if (nk) $('neuroLink').href = `https://neuro.sawasdeecoin.com/web/?chain=${nk}&address=${other.toLowerCase()}`;
  $('done').hidden = true;
  $('result').hidden = false;
  renderWallets();
}

async function onChain(provider, chainId) {
  const want = FROM_CHAINS[chainId].hex;
  if (String(await provider.request({ method: 'eth_chainId' })).toLowerCase() === want) return;
  say($('txState'), t('switching', { c: FROM_CHAINS[chainId].name }));
  await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: want }] });
  if (String(await provider.request({ method: 'eth_chainId' })).toLowerCase() !== want) throw new Error(`the wallet is not on ${FROM_CHAINS[chainId].name}: nothing was sent`);
}

async function waitFor(provider, hash) {
  for (let i = 0; i < 90; i++) {
    const rc = await provider.request({ method: 'eth_getTransactionReceipt', params: [hash] }).catch(() => null);
    if (rc) { if (rc.status === '0x0') throw new Error(`reverted: ${hash}`); return rc; }
    await new Promise((res) => setTimeout(res, 2000));
  }
  return null;
}

async function swap(w) {
  if (busy) return;
  busy = true; renderWallets();
  const st = $('txState');
  try {
    const [from] = await w.provider.request({ method: 'eth_requestAccounts' });
    // the quote was made for this address: ask again if the wallet is another one
    if (!checked || checked.req.from.toLowerCase() !== String(from).toLowerCase()) { busy = false; await getQuote(from); if (!checked) return; busy = true; }
    const { req, r } = checked;
    await onChain(w.provider, req.fromChain);
    if (r.approval) {
      const have = BigInt(await w.provider.request({ method: 'eth_call', params: [{ to: r.approval.token, data: allowanceData(from, r.approval.spender) }, 'latest'] }));
      if (have < r.approval.amount) {
        say(st, t('approving'));
        const ah = await w.provider.request({ method: 'eth_sendTransaction', params: [{ from, to: r.approval.token, data: approveData(r.approval.spender, r.approval.amount), value: '0x0' }] });
        await waitFor(w.provider, ah);
      }
    }
    say(st, t('swapping'));
    const hash = await w.provider.request({ method: 'eth_sendTransaction', params: [{ ...r.tx, from }] });
    say(st, t('waiting'));
    await waitFor(w.provider, hash);
    say(st, '');
    $('txLink').href = `${FROM_CHAINS[req.fromChain].explorer}/tx/${hash}`;
    $('liLink').href = statusUrl(hash);
    $('liLink').hidden = req.fromChain === req.toChain;
    $('done').hidden = false;
  } catch (e) {
    say(st, e?.code === 4001 ? t('rejected') : t('failed', { e: String(e?.message ?? e).slice(0, 160) }), 'bad');
  } finally { busy = false; renderWallets(); }
}

const wallets = discoverWallets(window, () => renderWallets());
function renderWallets() {
  const list = wallets.list();
  $('wallets').replaceChildren(...list.map((w) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t('swapWith', { w: w.name });
    b.disabled = busy;
    b.addEventListener('click', () => swap(w));
    return b;
  }));
  $('inapp').hidden = list.length > 0;
  $('inappLinks').replaceChildren(...openInAppLinks(location.href).map(({ name, href }) => {
    const a = document.createElement('a'); a.className = 'btn ghost'; a.href = href; a.rel = 'noopener noreferrer'; a.textContent = name; return a;
  }));
}

function applyLang() {
  document.documentElement.lang = L;
  $('lang').value = L;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  document.title = t('title');
  if (checked) $('time').textContent = checked.r.seconds ? t('time', { s: checked.r.seconds }) : '';
  renderWallets();
}

$('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(LANG_KEY, L); applyLang(); });
$('fromChain').addEventListener('change', fillChains);
$('toChain').addEventListener('change', fillPresets);
for (const id of ['dirSell', 'dirBuy']) $(id).addEventListener('change', fillChains);
$('preset').addEventListener('change', () => { if ($('preset').value) $('other').value = $('preset').value; });
// a quote needs the address the coins come back to: ask the first wallet found (no wallet: none can be made)
$('quote').addEventListener('click', async () => {
  const w = wallets.list()[0];
  if (!w) { say($('state'), t('noWallet'), 'bad'); renderWallets(); $('result').hidden = false; return; }
  try { const [from] = await w.provider.request({ method: 'eth_requestAccounts' }); await getQuote(from); } catch (e) {
    say($('state'), e?.code === 4001 ? t('rejected') : t('quoteFailed', { e: String(e?.message ?? e).slice(0, 160) }), 'bad');
  }
});
fillChains();
applyLang();
