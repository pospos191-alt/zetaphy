// create-token.html: the pure parts (no DOM, no network). The rules are SafeTokenFactory's own
// (zetaphy-create/contracts/SafeTokenFactory.sol), checked here first so the page explains a refusal before any
// wallet is asked; the factory refuses the same inputs on chain anyway. test/create-token.test.mjs checks the
// calldata against ethers and the rules against the contract's constants.

export const CREATE_SELECTOR = '0x3ca6d100'; // create(string,string,uint256)
export const TOKEN_CREATED = '0x6e6ae68e7d7d45fbd855c40d1eaafa8de46c5fbec3ee26f1af88730e400bc92c'; // TokenCreated(address,address,string,string,uint256)
export const IS_SAFE_TOKEN = '0x848b99d5'; // isSafeToken(address)
export const MAX_NAME = 32, MAX_SYMBOL = 11, MAX_SUPPLY_WHOLE = 10n ** 15n;
const ADDR = /^0x[0-9a-fA-F]{40}$/;

/** { name, symbol, supply (bigint, whole tokens) } or { error: key } (a key of the page's texts). */
export function readForm({ name, symbol, supply }) {
  const n = String(name ?? '');
  const s = String(symbol ?? '');
  if (!n.length) return { error: 'nameEmpty' };
  if (n.length > MAX_NAME) return { error: 'nameLong' };
  if (n !== n.trim()) return { error: 'nameSpace' };
  if (!/^[A-Za-z0-9 _-]+$/.test(n)) return { error: 'nameChars' };
  if (!s.length) return { error: 'symbolEmpty' };
  if (s.length > MAX_SYMBOL) return { error: 'symbolLong' };
  if (!/^[A-Za-z0-9]+$/.test(s)) return { error: 'symbolChars' };
  const raw = String(supply ?? '').replace(/[,_\s]/g, '');
  if (!/^\d{1,16}$/.test(raw)) return { error: 'supplyBad' };
  const whole = BigInt(raw);
  if (whole < 1n || whole > MAX_SUPPLY_WHOLE) return { error: 'supplyBad' };
  return { name: n, symbol: s, supply: whole };
}

const word = (n) => BigInt(n).toString(16).padStart(64, '0');
function strData(str) {
  const hex = Array.from(new TextEncoder().encode(str), (b) => b.toString(16).padStart(2, '0')).join('');
  return word(hex.length / 2) + hex.padEnd(Math.ceil(hex.length / 64) * 64 || 0, '0');
}

/** Calldata of SafeTokenFactory.create(name, symbol, supplyWhole). */
export function createCall({ name, symbol, supply }) {
  const a = strData(name), b = strData(symbol);
  return CREATE_SELECTOR + word(0x60) + word(0x60 + a.length / 2) + word(supply) + a + b;
}

/** Calldata of SafeTokenFactory.isSafeToken(token). */
export const isSafeTokenCall = (token) => {
  if (!ADDR.test(String(token))) throw new Error('not an address');
  return IS_SAFE_TOKEN + token.slice(2).toLowerCase().padStart(64, '0');
};

/** The new token's address from the creation receipt: the factory's TokenCreated log, or null. */
export function tokenFromReceipt(receipt, factory) {
  if (!receipt || receipt.status !== '0x1' || !ADDR.test(String(factory))) return null;
  for (const l of receipt.logs ?? []) {
    if (String(l.address).toLowerCase() !== factory.toLowerCase()) continue;
    if (String(l.topics?.[0]).toLowerCase() !== TOKEN_CREATED) continue;
    const t = '0x' + String(l.topics[1] ?? '').slice(26);
    if (ADDR.test(t)) return t;
  }
  return null;
}

/** The factory address from create-token-config.json (written by build.mjs from zetaphy-create/deployments/3659.json), or null. */
export const factoryOf = (cfg) => (cfg?.chainId === 3659 && ADDR.test(String(cfg?.safeTokenFactory ?? '')) ? cfg.safeTokenFactory : null);

/** Links for a made token (all public pages; nothing here is signed). */
export const tokenLinks = (token) => ({
  neuro: `https://neuro.sawasdeecoin.com/web/?chain=zetaphyMainnet&address=${token}`,
  explorer: `https://explorer.sawasdeecoin.com/?network=mainnet#/address/${token}`,
  pool: 'https://app.sawasdeecoin.com/?tab=swap',
});

/** wallet_watchAsset parameters (EIP-747) for a made token. */
export const watchParams = (token, symbol) => ({ type: 'ERC20', options: { address: token, symbol: String(symbol).slice(0, 11), decimals: 18 } });
