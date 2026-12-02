// swap-any-core.js: the form rules, units, the LI.FI quote checks (every field against the request, LI.FI's own
// contract only, exact approvals) and the ERC-20 call data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Interface } from 'ethers';
import { checkForm, checkQuote, quoteUrl, toUnits, fromUnits, allowanceData, approveData, LIFI_DIAMOND, NATIVE, ZTPHY, FROM_CHAINS } from '../swap-any-core.js';

const ME = '0x' + '11'.repeat(20);
const USDT = FROM_CHAINS[56].tokens.USDT;
const req = { fromChain: 56, toChain: 56, fromToken: ZTPHY, toToken: USDT, fromAmount: 1000n * 10n ** 18n, from: ME };
const quote = (o = {}) => ({
  tool: '1inch', toolDetails: { name: '1inch' },
  action: { fromChainId: 56, toChainId: 56, fromToken: { address: ZTPHY, decimals: 18, symbol: 'ZTPHY' }, toToken: { address: USDT, decimals: 18, symbol: 'USDT' },
    fromAmount: String(req.fromAmount), fromAddress: ME, toAddress: ME, ...o.action },
  estimate: { toAmount: '100000000000000000', toAmountMin: '99000000000000000', approvalAddress: LIFI_DIAMOND, executionDuration: 30, ...o.estimate },
  transactionRequest: { to: LIFI_DIAMOND, from: ME, chainId: 56, data: '0x4630a0d8' + '00'.repeat(64), value: '0x0', gasLimit: '0x7a120', ...o.tx },
});

test('ZTPHY is the Saphan synthetic of the launch state (both routes)', () => {
  const s = JSON.parse(readFileSync(new URL('../../zetaphy-chain/hyperlane/mainnet/saphan-mainnet-state.json', import.meta.url), 'utf8'));
  assert.equal(s.steps['bsc-synthetic'].synthetic, ZTPHY);
  assert.equal(s.steps['base-synthetic'].synthetic, ZTPHY);
});

test('units', () => {
  assert.equal(toUnits('1.5', 18), 15n * 10n ** 17n);
  assert.equal(toUnits('0', 18), null);
  assert.equal(toUnits('1.1234567', 6), null, 'too many decimals');
  assert.equal(toUnits('-1', 18), null);
  assert.equal(toUnits('1e3', 18), null);
  assert.equal(fromUnits(1234567891n * 10n ** 9n, 18), '1.234567');
});

test('checkForm: one side is ZTPHY on the chain it is on; known chains; sane slippage', () => {
  assert.equal(checkForm({ fromChain: 56, toChain: 56, fromToken: ZTPHY, toToken: USDT, slippage: 1 }).ok, true);
  assert.equal(checkForm({ fromChain: 56, toChain: 56, fromToken: USDT, toToken: ZTPHY, slippage: 1 }).ok, true, 'buy ZTPHY');
  assert.equal(checkForm({ fromChain: 56, toChain: 1, fromToken: ZTPHY, toToken: NATIVE, slippage: 1 }).ok, true, 'ZTPHY to ETH on Ethereum');
  assert.equal(checkForm({ fromChain: 56, toChain: 1, fromToken: USDT, toToken: ZTPHY, slippage: 1 }).error, 'needZtphy', 'ZTPHY is not on Ethereum');
  assert.equal(checkForm({ fromChain: 1, toChain: 56, fromToken: ZTPHY, toToken: USDT, slippage: 1 }).error, 'badChain');
  assert.equal(checkForm({ fromChain: 56, toChain: 56, fromToken: ZTPHY, toToken: ZTPHY, slippage: 1 }).error, 'sameToken');
  assert.equal(checkForm({ fromChain: 56, toChain: 56, fromToken: ZTPHY, toToken: '0x12', slippage: 1 }).error, 'badToken');
  assert.equal(checkForm({ fromChain: 56, toChain: 56, fromToken: ZTPHY, toToken: USDT, slippage: 20 }).error, 'badSlippage');
});

test('quoteUrl: both addresses are the person\'s own, slippage as a fraction', () => {
  const u = new URL(quoteUrl({ ...req, slippage: 1 }));
  assert.equal(u.origin + u.pathname, 'https://li.quest/v1/quote');
  assert.equal(u.searchParams.get('fromAddress'), ME);
  assert.equal(u.searchParams.get('toAddress'), ME);
  assert.equal(u.searchParams.get('slippage'), '0.01');
  assert.equal(u.searchParams.get('fromAmount'), String(req.fromAmount));
});

test('checkQuote: a good quote passes; every changed field is refused', () => {
  const ok = checkQuote(quote(), req);
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.tx.to, LIFI_DIAMOND);
  assert.equal(ok.tx.value, '0x0');
  assert.deepEqual(ok.approval, { token: ZTPHY, spender: LIFI_DIAMOND, amount: req.fromAmount }, 'exactly the amount, to LI.FI only');
  const bad = [
    [{ tx: { to: '0x' + '66'.repeat(20) } }, /not LI\.FI's contract/],
    [{ tx: { chainId: 1 } }, /chain 1/],
    [{ action: { toToken: { address: '0x' + '77'.repeat(20) } } }, /coin received/],
    [{ action: { fromAmount: '1' } }, /amount is not/],
    [{ action: { toAddress: '0x' + '88'.repeat(20) } }, /your own address/],
    [{ tx: { value: '0x1' } }, /sends 1 of the chain's coin/],
    [{ estimate: { approvalAddress: '0x' + '99'.repeat(20) } }, /approval would go to/],
    [{ estimate: { toAmountMin: '0' } }, /minimum amount out/],
    [{ tx: { data: '0x' } }, /no call data/],
  ];
  for (const [o, re] of bad) {
    const r = checkQuote(quote(o), req);
    assert.equal(r.ok, false, String(re));
    assert.ok(r.errors.some((e) => re.test(e)), `${re}: ${r.errors}`);
  }
  // paying with the chain's own coin: the value must be the amount, no approval
  const nreq = { ...req, fromToken: NATIVE, toToken: ZTPHY, fromAmount: 10n ** 17n };
  const n = checkQuote(quote({ action: { fromToken: { address: NATIVE }, toToken: { address: ZTPHY }, fromAmount: String(10n ** 17n) }, tx: { value: '0x' + (10n ** 17n).toString(16) } }), nreq);
  assert.deepEqual(n.errors, []);
  assert.equal(n.approval, null);
});

test('ERC-20 call data matches the standard ABI', () => {
  const I = new Interface(['function allowance(address,address) view returns (uint256)', 'function approve(address,uint256) returns (bool)']);
  assert.equal(allowanceData(ME, LIFI_DIAMOND), I.encodeFunctionData('allowance', [ME, LIFI_DIAMOND]));
  assert.equal(approveData(LIFI_DIAMOND, 5n), I.encodeFunctionData('approve', [LIFI_DIAMOND, 5n]));
});
