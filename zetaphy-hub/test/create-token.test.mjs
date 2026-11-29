// create-token-core.js: the form rules match SafeTokenFactory's, the calldata matches ethers', the receipt parsing
// finds only the factory's own TokenCreated log.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readForm, createCall, isSafeTokenCall, tokenFromReceipt, factoryOf, tokenLinks, watchParams, CREATE_SELECTOR, TOKEN_CREATED, IS_SAFE_TOKEN, MAX_NAME, MAX_SYMBOL, MAX_SUPPLY_WHOLE } from '../create-token-core.js';

import { Interface } from 'ethers';
const FACTORY = new Interface(JSON.parse(readFileSync(new URL('../../zetaphy-create/artifacts/SafeTokenFactory.json', import.meta.url), 'utf8')).abi);
const F = '0x' + '12'.repeat(20), T = '0x' + 'ab'.repeat(20);

test('selectors, event topic and limits are the factory\'s', () => {
  assert.equal(CREATE_SELECTOR, FACTORY.getFunction('create').selector);
  assert.equal(IS_SAFE_TOKEN, FACTORY.getFunction('isSafeToken').selector);
  assert.equal(TOKEN_CREATED, FACTORY.getEvent('TokenCreated').topicHash);
  const src = readFileSync(new URL('../../zetaphy-create/contracts/SafeTokenFactory.sol', import.meta.url), 'utf8');
  assert.match(src, new RegExp(`MAX_NAME = ${MAX_NAME};`));
  assert.match(src, new RegExp(`MAX_SYMBOL = ${MAX_SYMBOL};`));
  assert.equal(MAX_SUPPLY_WHOLE, 10n ** 15n);
  assert.match(src, /MAX_SUPPLY_WHOLE = 1e15;/);
});

test('createCall encodes exactly as ethers does (ASCII, edge lengths)', () => {
  for (const [n, s, w] of [['Good Coin', 'GOOD', 1000000n], ['x'.repeat(32), 'A'.repeat(11), 10n ** 15n], ['A', 'B', 1n], ['x'.repeat(31), 'Z', 7n]]) {
    assert.equal(createCall({ name: n, symbol: s, supply: w }), FACTORY.encodeFunctionData('create', [n, s, w]));
  }
  assert.equal(isSafeTokenCall(T), FACTORY.encodeFunctionData('isSafeToken', [T]));
  assert.throws(() => isSafeTokenCall('nope'));
});

test('readForm: the factory\'s rules, with a reason for each refusal', () => {
  assert.deepEqual(readForm({ name: 'My-Token_2', symbol: 'MT2', supply: '1,000,000' }), { name: 'My-Token_2', symbol: 'MT2', supply: 1000000n });
  const cases = [
    [{ name: '', symbol: 'A', supply: '1' }, 'nameEmpty'], [{ name: 'x'.repeat(33), symbol: 'A', supply: '1' }, 'nameLong'],
    [{ name: ' a', symbol: 'A', supply: '1' }, 'nameSpace'], [{ name: 'claim.com', symbol: 'A', supply: '1' }, 'nameChars'],
    [{ name: '<b>', symbol: 'A', supply: '1' }, 'nameChars'], [{ name: 'ไทย', symbol: 'A', supply: '1' }, 'nameChars'],
    [{ name: 'a', symbol: '', supply: '1' }, 'symbolEmpty'], [{ name: 'a', symbol: 'A'.repeat(12), supply: '1' }, 'symbolLong'],
    [{ name: 'a', symbol: 'A-B', supply: '1' }, 'symbolChars'], [{ name: 'a', symbol: 'A', supply: '0' }, 'supplyBad'],
    [{ name: 'a', symbol: 'A', supply: '1.5' }, 'supplyBad'], [{ name: 'a', symbol: 'A', supply: '1000000000000001' }, 'supplyBad'],
    [{ name: 'a', symbol: 'A', supply: '-1' }, 'supplyBad'],
  ];
  for (const [input, err] of cases) assert.equal(readForm(input).error, err, JSON.stringify(input));
});

test('tokenFromReceipt: only a successful receipt and only the factory\'s TokenCreated log', () => {
  const log = (address, topic0 = TOKEN_CREATED) => ({ address, topics: [topic0, '0x' + T.slice(2).padStart(64, '0'), '0x' + '00'.repeat(32)] });
  assert.equal(tokenFromReceipt({ status: '0x1', logs: [log(F)] }, F), T);
  assert.equal(tokenFromReceipt({ status: '0x1', logs: [log('0x' + '99'.repeat(20))] }, F), null, 'another contract imitating the event');
  assert.equal(tokenFromReceipt({ status: '0x1', logs: [log(F, '0x' + '00'.repeat(32))] }, F), null);
  assert.equal(tokenFromReceipt({ status: '0x0', logs: [log(F)] }, F), null);
  assert.equal(tokenFromReceipt(null, F), null);
});

test('factoryOf, links and watchAsset', () => {
  assert.equal(factoryOf({ chainId: 3659, safeTokenFactory: F }), F);
  assert.equal(factoryOf({ chainId: 1, safeTokenFactory: F }), null);
  assert.equal(factoryOf(null), null);
  const l = tokenLinks(T);
  assert.equal(new URL(l.neuro).origin, 'https://neuro.sawasdeecoin.com');
  assert.equal(new URL(l.explorer).origin, 'https://explorer.sawasdeecoin.com');
  assert.deepEqual(watchParams(T, 'GOOD'), { type: 'ERC20', options: { address: T, symbol: 'GOOD', decimals: 18 } });
});
