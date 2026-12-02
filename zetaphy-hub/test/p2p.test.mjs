// p2p-core.js: the calls match ZetaphyOrderBook's ABI (zetaphy-dex/artifacts), orders decode, the form's rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Interface, AbiCoder } from 'ethers';
import { SEL, ERC20, ZTPHY_NATIVE, createOrderData, fillData, cancelData, ordersData, orderCountData, approveData, allowanceData, decodeOrder, decodeSymbol, decodeUint,
  readOrderForm, canTake, price, bookOf } from '../p2p-core.js';
import { NATIVE_ERC20 } from '../network.js';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const BOOK = new Interface(JSON.parse(readFileSync(join(HERE, '..', 'zetaphy-dex', 'artifacts', 'ZetaphyOrderBook.json'), 'utf8')).abi);
const ERC = new Interface(['function balanceOf(address) view returns (uint256)', 'function allowance(address,address) view returns (uint256)', 'function approve(address,uint256) returns (bool)',
  'function symbol() view returns (string)', 'function decimals() view returns (uint8)']);
const A = '0x' + '11'.repeat(20), B = '0x' + '22'.repeat(20), C = '0x' + '33'.repeat(20);
const ZERO = '0x' + '00'.repeat(20);
const abi = AbiCoder.defaultAbiCoder();

test('the selectors and calldata match ZetaphyOrderBook and ERC-20', () => {
  for (const [k, s] of Object.entries(SEL)) assert.equal(BOOK.getFunction(k).selector, s, k);
  for (const [k, s] of Object.entries(ERC20)) assert.equal(ERC.getFunction(k).selector, s, k);
  assert.equal(ZTPHY_NATIVE, NATIVE_ERC20, 'the same precompile as network.js');
  assert.equal(createOrderData({ sellToken: A, sellAmount: 5n, buyToken: B, buyAmount: 7n, taker: C, expiry: 99 }), BOOK.encodeFunctionData('createOrder', [A, 5n, B, 7n, C, 99]));
  assert.equal(createOrderData({ sellToken: A, sellAmount: 5n, buyToken: B, buyAmount: 7n, taker: null, expiry: 0 }), BOOK.encodeFunctionData('createOrder', [A, 5n, B, 7n, ZERO, 0]));
  assert.equal(fillData(3n, 10n, 9n), BOOK.encodeFunctionData('fill', [3n, 10n, 9n]));
  assert.equal(cancelData(3n), BOOK.encodeFunctionData('cancel', [3n]));
  assert.equal(ordersData(4), BOOK.encodeFunctionData('orders', [4]));
  assert.equal(orderCountData(), BOOK.encodeFunctionData('orderCount', []));
  assert.equal(approveData(B, 12n), ERC.encodeFunctionData('approve', [B, 12n]));
  assert.equal(allowanceData(A, B), ERC.encodeFunctionData('allowance', [A, B]));
});

test('orders(id) decodes; a gone order is null; symbols, uints', () => {
  const ret = BOOK.encodeFunctionResult('orders', [A, B, C, ZERO, 10n ** 18n, 5n * 10n ** 6n, 1_900_000_000n]);
  const o = decodeOrder(ret, 7);
  assert.deepEqual(o, { id: 7n, maker: A, sellToken: B, buyToken: C, taker: null, sellRemaining: 10n ** 18n, buyRemaining: 5n * 10n ** 6n, expiry: 1_900_000_000 });
  assert.equal(decodeOrder(BOOK.encodeFunctionResult('orders', [ZERO, ZERO, ZERO, ZERO, 0n, 0n, 0n]), 1), null);
  assert.equal(decodeOrder('0x1234', 1), null);
  assert.equal(decodeSymbol(abi.encode(['string'], ['USDT'])), 'USDT');
  assert.equal(decodeSymbol('0x' + Buffer.from('MKR').toString('hex').padEnd(64, '0')), 'MKR', 'bytes32 symbols');
  assert.equal(decodeSymbol(abi.encode(['string'], ['<script>'])), '<script>', 'printable ASCII only, shown with textContent');
  assert.equal(decodeSymbol(abi.encode(['string'], ['a very long symbol'])), null);
  assert.equal(decodeUint(abi.encode(['uint256'], [18n])), 18n);
});

test('the form: addresses, amounts in the tokens\' decimals, days, taker', () => {
  const now = 1_800_000_000;
  const f = { sellToken: ZTPHY_NATIVE, sellAmount: '1.5', sellDecimals: 18, buyToken: B, buyAmount: '3', buyDecimals: 6, days: '7', taker: '' };
  assert.deepEqual(readOrderForm(f, now), { sellToken: ZTPHY_NATIVE, sellAmount: 15n * 10n ** 17n, buyToken: B, buyAmount: 3_000_000n, taker: null, expiry: now + 7 * 86400 });
  assert.equal(readOrderForm({ ...f, days: '0' }, now).expiry, 0);
  assert.equal(readOrderForm({ ...f, buyToken: ZTPHY_NATIVE }, now).error, 'sameToken');
  assert.equal(readOrderForm({ ...f, buyToken: 'nope' }, now).error, 'badToken');
  assert.equal(readOrderForm({ ...f, buyToken: ZERO }, now).error, 'badToken');
  assert.equal(readOrderForm({ ...f, buyDecimals: undefined }, now).error, 'notToken');
  assert.equal(readOrderForm({ ...f, buyAmount: '0.0000001' }, now).error, 'badAmount', 'more decimals than the token');
  assert.equal(readOrderForm({ ...f, sellAmount: '0' }, now).error, 'badAmount');
  assert.equal(readOrderForm({ ...f, days: '366' }, now).error, 'badDays');
  assert.equal(readOrderForm({ ...f, days: '1.5' }, now).error, 'badDays');
  assert.equal(readOrderForm({ ...f, taker: '0x12' }, now).error, 'badTaker');
  assert.equal(readOrderForm({ ...f, taker: C }, now).taker, C);
});

test('who can take it, the price, the book address from hub-config.json', () => {
  const o = { maker: A, taker: null, expiry: 100, sellRemaining: 2n * 10n ** 18n, buyRemaining: 3_000_000n };
  assert.equal(canTake(o, B, 50), true);
  assert.equal(canTake(o, A, 50), false, 'not your own');
  assert.equal(canTake(o, B, 100), false, 'expired');
  assert.equal(canTake({ ...o, taker: C }, B, 50), false, 'for another address');
  assert.equal(canTake({ ...o, taker: C }, C, 50), true);
  assert.equal(canTake({ ...o, expiry: 0 }, B, 1e12), true, 'no expiry');
  assert.equal(price(o, 18, 6), '1.5');
  assert.equal(bookOf({ mainnet: { chainId: 3659, contracts: { orderBook: A } } }), A);
  assert.equal(bookOf({ mainnet: { chainId: 9000, contracts: { orderBook: A } } }), null);
  assert.equal(bookOf({ mainnet: { chainId: 3659, contracts: {} } }), null);
  assert.equal(bookOf(null), null);
});
