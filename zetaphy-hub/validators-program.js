// validators.html, "Program" tab (#program): free on Oracle Always Free, the chain's numbers now, a Neuro runner on the
// same machine, and the delegation program. Texts: validators-program-i18n.js (data-p), set with textContent, in the
// language validators.js chose (it sets <html lang>). Numbers: the node's own REST (active validators, bonded ZTPHY);
// "your share" is computed here from them. No wallet, no other network call.
import { VP } from './validators-program-i18n.js';
import { activeNetwork } from './network.js';
import { ztphy, shareOf } from './validators-program-core.js';

const $ = (id) => document.getElementById(id);
const net = activeNetwork();
const lang = () => { const l = (document.documentElement.lang || 'en').slice(0, 2); return VP[l] ? l : 'en'; };
const t = (k) => VP[lang()][k] ?? VP.en[k] ?? '';
let live = null; // { count, bonded (BigInt azetaphy) } once read
let failed = false;

function draw() {
  for (const el of document.querySelectorAll('[data-p]')) el.textContent = t(el.dataset.p);
  $('vp-state').textContent = live ? '' : failed ? t('liveErr') : t('liveLoading');
  $('vp-facts').hidden = !live;
  if (live) {
    $('vp-vals').textContent = String(live.count);
    $('vp-bonded').textContent = ztphy(live.bonded);
    $('vp-share').textContent = shareOf($('vp-stake').value, live.bonded);
  }
}

async function read() {
  try {
    const r = await fetch(`${net.rest}/cosmos/staking/v1beta1/validators?status=BOND_STATUS_BONDED&pagination.limit=500`, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    const vals = Array.isArray(j.validators) ? j.validators.filter((v) => v.status === 'BOND_STATUS_BONDED' && !v.jailed) : [];
    live = { count: vals.length, bonded: vals.reduce((a, v) => a + BigInt(/^\d+$/.test(String(v.tokens)) ? v.tokens : 0), 0n) };
  } catch { failed = true; }
  draw();
}

$('vp-stake').addEventListener('input', draw);
new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
draw();
read();
