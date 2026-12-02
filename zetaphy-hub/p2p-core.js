// p2p.html's rules, no DOM and no network (the page and the tests use them): the person-to-person order book on
// ZETAPHY mainnet (zetaphy-dex/contracts/ZetaphyOrderBook.sol). A maker escrows one token and asks a fixed amount of
// another; anyone pays that and gets the escrow; the maker cancels the rest at any time. No pool, no owner, no fee.
// ZTPHY itself trades through its ERC-20 precompile (the balance is the native balance), so nothing is wrapped.
import { toUnits, fromUnits } from './swap-any-core.js';

export { toUnits, fromUnits };
/** ZTPHY as an ERC-20 on ZETAPHY (the native precompile, network.js NATIVE_ERC20). */
export const ZTPHY_NATIVE = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
export const CHAIN_ID = 3659;
export const MAX_DAYS = 365;
const U128 = (1n << 128n) - 1n;
const ADDR = /^0x[0-9a-fA-F]{40}$/;
const ZERO = '0x0000000000000000000000000000000000000000';
export const same = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();

/** ZetaphyOrderBook's functions (test/p2p.test.mjs checks them against zetaphy-dex/artifacts/ZetaphyOrderBook.json). */
export const SEL = {
  createOrder: '0x1081ffaf', // createOrder(address,uint256,address,uint256,address,uint64)
  fill: '0x6fe4a448', // fill(uint256,uint256,uint256)
  cancel: '0x40e58ee5', // cancel(uint256)
  orders: '0xa85c38ef', // orders(uint256)
  orderCount: '0x2453ffa8', // orderCount()
  registry: '0x7b103999', // registry()
};
/** ERC-20: balanceOf, allowance, approve, symbol, decimals. */
export const ERC20 = { balanceOf: '0x70a08231', allowance: '0xdd62ed3e', approve: '0x095ea7b3', symbol: '0x95d89b41', decimals: '0x313ce567' };

const word = (v) => BigInt(v).toString(16).padStart(64, '0');
const addr = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0');

export const orderCountData = () => SEL.orderCount;
export const ordersData = (id) => SEL.orders + word(id);
export const cancelData = (id) => SEL.cancel + word(id);
export const fillData = (id, pay, minOut) => SEL.fill + word(id) + word(pay) + word(minOut);
export const createOrderData = ({ sellToken, sellAmount, buyToken, buyAmount, taker = ZERO, expiry = 0 }) =>
  SEL.createOrder + addr(sellToken) + word(sellAmount) + addr(buyToken) + word(buyAmount) + addr(taker || ZERO) + word(expiry);
export const allowanceData = (owner, spender) => ERC20.allowance + addr(owner) + addr(spender);
export const approveData = (spender, amount) => ERC20.approve + addr(spender) + word(amount);
export const balanceOfData = (who) => ERC20.balanceOf + addr(who);

const words = (hex) => {
  const h = String(hex ?? '').replace(/^0x/, '');
  if (!/^[0-9a-fA-F]*$/.test(h) || h.length % 64) return null;
  return Array.from({ length: h.length / 64 }, (_, i) => h.slice(i * 64, i * 64 + 64));
};
const toAddr = (w) => '0x' + w.slice(24);
export function decodeUint(hex) { const w = words(hex); return w?.length ? BigInt('0x' + w[0]) : null; }

/** orders(id) -> the order, or null when it is gone (filled or cancelled: the maker is zero). */
export function decodeOrder(hex, id) {
  const w = words(hex);
  if (!w || w.length < 7) return null;
  const maker = toAddr(w[0]);
  if (same(maker, ZERO)) return null;
  const t = toAddr(w[3]);
  return { id: BigInt(id), maker, sellToken: toAddr(w[1]), buyToken: toAddr(w[2]), taker: same(t, ZERO) ? null : t,
    sellRemaining: BigInt('0x' + w[4]), buyRemaining: BigInt('0x' + w[5]), expiry: Number(BigInt('0x' + w[6])) };
}

/** symbol(): an ABI string, or a bytes32 (old tokens). Only printable ASCII, at most 11 characters. */
export function decodeSymbol(hex) {
  const w = words(hex);
  if (!w?.length) return null;
  let bytes;
  if (w.length >= 3 && BigInt('0x' + w[0]) === 32n) {
    const n = Number(BigInt('0x' + w[1]));
    if (n > 64) return null;
    bytes = (w.slice(2).join('').slice(0, n * 2).match(/../g) ?? []);
  } else bytes = (w[0].match(/../g) ?? []).filter((b) => b !== '00');
  const s = bytes.map((b) => String.fromCharCode(parseInt(b, 16))).join('');
  return /^[\x21-\x7e]{1,11}$/.test(s) ? s : null;
}

/** An order the viewer can take now: not theirs, open to them, not expired. */
export function canTake(o, me, nowSec) {
  if (!o) return false;
  if (o.expiry && nowSec >= o.expiry) return false;
  if (o.taker && !same(o.taker, me)) return false;
  return !same(o.maker, me);
}

/** The price shown: how much of the buy token one whole sell token costs (6 decimals at most). */
export function price(o, sellDecimals, buyDecimals) {
  if (!o || o.sellRemaining === 0n) return '—';
  const scaled = (o.buyRemaining * 10n ** BigInt(sellDecimals) * 10n ** 6n) / o.sellRemaining; // buy units * 1e6 per whole sell
  return fromUnits(scaled, buyDecimals + 6);
}

/**
 * The create form: { sellToken, sellAmount, sellDecimals, buyToken, buyAmount, buyDecimals, days, taker }.
 * Returns { error } (a text key) or the order's values in smallest units with the expiry (unix seconds; 0: none).
 */
export function readOrderForm(f, nowSec) {
  const sellToken = String(f.sellToken ?? '').trim(), buyToken = String(f.buyToken ?? '').trim(), taker = String(f.taker ?? '').trim();
  if (!ADDR.test(sellToken) || !ADDR.test(buyToken)) return { error: 'badToken' };
  if (same(sellToken, buyToken)) return { error: 'sameToken' };
  if (same(sellToken, ZERO) || same(buyToken, ZERO)) return { error: 'badToken' };
  if (taker && !ADDR.test(taker)) return { error: 'badTaker' };
  if (f.sellDecimals == null || f.buyDecimals == null) return { error: 'notToken' };
  const sellAmount = toUnits(f.sellAmount, f.sellDecimals), buyAmount = toUnits(f.buyAmount, f.buyDecimals);
  if (sellAmount == null || buyAmount == null || sellAmount > U128 || buyAmount > U128) return { error: 'badAmount' };
  const d = String(f.days ?? '').trim();
  if (!/^\d{1,3}$/.test(d) || Number(d) > MAX_DAYS) return { error: 'badDays' };
  const expiry = Number(d) === 0 ? 0 : Math.floor(nowSec) + Number(d) * 86400;
  return { sellToken, sellAmount, buyToken, buyAmount, taker: taker || null, expiry };
}

/** The order book's address from hub-config.json (`mainnet.contracts.orderBook`), or null before it is deployed. */
export const bookOf = (cfg) => {
  const m = cfg?.mainnet;
  return m?.chainId === CHAIN_ID && ADDR.test(String(m?.contracts?.orderBook ?? '')) ? m.contracts.orderBook : null;
};
export const neuroUrl = (token) => `https://neuro.sawasdeecoin.com/web/?chain=zetaphyMainnet&address=${token}`;
export const explorerTx = (hash) => `https://explorer.sawasdeecoin.com/?network=mainnet#/tx/${hash}`;
