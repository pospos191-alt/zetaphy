// swap-any.html's rules, no DOM and no network (the page and the tests use them): swap ZTPHY (bridged by Saphan to BNB
// Chain and Base) for any coin through LI.FI's public API (li.quest, no key). ZETAPHY makes no pool: LI.FI routes
// through the DEXes and bridges that already exist. Before the wallet is asked, every field of LI.FI's answer is checked
// against what the person asked for (checkQuote): the transaction goes to LI.FI's own contract on the asked chain,
// with the asked coins, amount and recipient, and an ERC-20 is approved for exactly that amount to that contract only.
export const API = 'https://li.quest/v1';
/** LI.FI's contract (the "LiFiDiamond"), the same address on every EVM chain it supports. */
export const LIFI_DIAMOND = '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE';
export const NATIVE = '0x0000000000000000000000000000000000000000';
/** ZTPHY on the chains Saphan bridges it to (zetaphy-launch/state: the synthetic, the same address on both). */
export const ZTPHY = '0x68aa0f0144605024eCe1aDccFCC1626352779569';
export const FROM_CHAINS = {
  56: { name: 'BNB Chain', hex: '0x38', explorer: 'https://bscscan.com', neuro: 'bsc',
    tokens: { BNB: NATIVE, USDT: '0x55d398326f99059fF775485246999027B3197955', USDC: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d' } },
  8453: { name: 'Base', hex: '0x2105', explorer: 'https://basescan.org', neuro: 'base',
    tokens: { ETH: NATIVE, USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' } },
};
/** Where the other coin can be (a cross-chain swap goes through a bridge LI.FI picks). */
export const TO_CHAINS = { 56: 'BNB Chain', 8453: 'Base', 1: 'Ethereum', 42161: 'Arbitrum', 10: 'Optimism', 137: 'Polygon' };
const ADDR = /^0x[0-9a-fA-F]{40}$/;
const same = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();
const isNative = (a) => same(a, NATIVE) || same(a, '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE');

/** "1.5" with `decimals` -> smallest units (BigInt), or null if it is not a positive amount with at most that many decimals. */
export function toUnits(text, decimals) {
  const m = /^(\d{1,30})(?:\.(\d+))?$/.exec(String(text ?? '').trim());
  if (!m || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) return null;
  const frac = m[2] ?? '';
  if (frac.length > decimals) return null;
  const v = BigInt(m[1] + frac.padEnd(decimals, '0'));
  return v > 0n ? v : null;
}
/** Smallest units -> a short decimal string (at most 6 decimals shown). */
export function fromUnits(v, decimals) {
  const b = BigInt(v); const base = 10n ** BigInt(decimals);
  const frac = (b % base).toString().padStart(decimals, '0').slice(0, 6).replace(/0+$/, '');
  return `${(b / base).toLocaleString('en-US')}${frac ? `.${frac}` : ''}`;
}

/**
 * What the person asked for, checked: { fromChain, toChain, fromToken, toToken, amount (text), slippage (percent) }
 * where one side is ZTPHY on fromChain. Returns { ok, error } (error: a text key).
 */
export function checkForm(f) {
  if (!FROM_CHAINS[f.fromChain]) return { ok: false, error: 'badChain' };
  if (!TO_CHAINS[f.toChain]) return { ok: false, error: 'badChain' };
  if (!ADDR.test(f.fromToken) || !ADDR.test(f.toToken)) return { ok: false, error: 'badToken' };
  const ztphySide = same(f.fromToken, ZTPHY) || (same(f.toToken, ZTPHY) && Number(f.toChain) === Number(f.fromChain));
  if (!ztphySide) return { ok: false, error: 'needZtphy' };
  if (same(f.fromToken, f.toToken) && Number(f.fromChain) === Number(f.toChain)) return { ok: false, error: 'sameToken' };
  const s = Number(f.slippage);
  if (!(s >= 0.1 && s <= 5)) return { ok: false, error: 'badSlippage' };
  return { ok: true };
}

/** The quote request (GET) for LI.FI. */
export function quoteUrl({ fromChain, toChain, fromToken, toToken, fromAmount, from, slippage }) {
  const q = new URLSearchParams({ fromChain: String(fromChain), toChain: String(toChain), fromToken, toToken,
    fromAmount: String(fromAmount), fromAddress: from, toAddress: from, slippage: String(Number(slippage) / 100) });
  return `${API}/quote?${q}`;
}
export const tokenUrl = (chain, token) => `${API}/token?${new URLSearchParams({ chain: String(chain), token })}`;
/** LI.FI's own status page for a (cross-chain) transaction. */
export const statusUrl = (hash) => `https://scan.li.fi/tx/${hash}`;

/**
 * LI.FI's answer against the request. Returns { ok, errors[], tx, approval, toAmount, toAmountMin, tool, seconds }:
 * tx is what the wallet sends; approval { token, spender, amount } when an ERC-20 must be approved first.
 */
export function checkQuote(q, req) {
  const errors = [];
  const a = q?.action ?? {}; const e = q?.estimate ?? {}; const tx = q?.transactionRequest ?? {};
  if (!same(tx.to, LIFI_DIAMOND)) errors.push(`the transaction goes to ${tx.to ?? 'nothing'}, not LI.FI's contract ${LIFI_DIAMOND}`);
  if (Number(tx.chainId ?? a.fromChainId) !== Number(req.fromChain)) errors.push(`the transaction is for chain ${tx.chainId}, not ${req.fromChain}`);
  if (Number(a.fromChainId) !== Number(req.fromChain) || Number(a.toChainId) !== Number(req.toChain)) errors.push('the chains are not the ones asked for');
  if (!same(a.fromToken?.address, req.fromToken) && !(isNative(a.fromToken?.address) && isNative(req.fromToken))) errors.push('the coin given is not the one asked for');
  if (!same(a.toToken?.address, req.toToken) && !(isNative(a.toToken?.address) && isNative(req.toToken))) errors.push('the coin received is not the one asked for');
  if (String(a.fromAmount) !== String(req.fromAmount)) errors.push('the amount is not the one asked for');
  if (!same(a.fromAddress, req.from) || !same(a.toAddress ?? a.fromAddress, req.from)) errors.push('the coins would not come back to your own address');
  if (tx.from != null && !same(tx.from, req.from)) errors.push('the transaction is from another address');
  let value = 0n;
  try { value = BigInt(tx.value ?? '0'); } catch { errors.push('the transaction value is not a number'); }
  const native = isNative(req.fromToken);
  if (native ? value !== BigInt(req.fromAmount) : value !== 0n) errors.push(`the transaction sends ${value} of the chain's coin, expected ${native ? req.fromAmount : 0}`);
  if (typeof tx.data !== 'string' || !/^0x[0-9a-fA-F]{8,}$/.test(tx.data)) errors.push('the transaction has no call data');
  let toAmount = 0n; let toAmountMin = 0n;
  try { toAmount = BigInt(e.toAmount); toAmountMin = BigInt(e.toAmountMin); } catch { errors.push('no amount out in the quote'); }
  if (toAmountMin <= 0n || toAmountMin > toAmount) errors.push('the minimum amount out is not usable');
  let approval = null;
  if (!native) {
    if (e.approvalAddress != null && !same(e.approvalAddress, LIFI_DIAMOND)) errors.push(`the approval would go to ${e.approvalAddress}, not LI.FI's contract`);
    approval = { token: req.fromToken, spender: LIFI_DIAMOND, amount: BigInt(req.fromAmount) };
  }
  return {
    ok: errors.length === 0, errors, approval,
    tx: { from: req.from, to: LIFI_DIAMOND, data: tx.data, value: '0x' + value.toString(16), ...(tx.gasLimit ? { gas: tx.gasLimit } : {}) },
    toAmount, toAmountMin, toDecimals: a.toToken?.decimals, toSymbol: a.toToken?.symbol, tool: q?.toolDetails?.name ?? q?.tool ?? '', seconds: Number(e.executionDuration ?? 0),
  };
}

/** ERC-20 calls: allowance(owner, spender) and approve(spender, exact amount). */
const word = (v) => BigInt(v).toString(16).padStart(64, '0');
const addr = (a) => a.toLowerCase().replace(/^0x/, '').padStart(64, '0');
export const allowanceData = (owner, spender) => '0xdd62ed3e' + addr(owner) + addr(spender);
export const approveData = (spender, amount) => '0x095ea7b3' + addr(spender) + word(amount);
