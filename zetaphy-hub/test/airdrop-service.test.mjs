// airdrop-service-core.js: the list rules (addresses, checksums, amounts, duplicates, header), the tree and the
// published list file, the calls and decoders against the contracts' ABI (ethers), the service addresses against
// zetaphy-create/deployments/airdrop-service.json, the campaign link, the URL rule, Neuro's gate, and the page's
// words in 8 languages. The contracts themselves run against this code in zetaphy-create/test/airdrop-service.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Interface, keccak256, getBytes, getAddress, hexlify, randomBytes, AbiCoder, id } from 'ethers';
import * as C from '../airdrop-service-core.js';
import { AS } from '../airdrop-service-i18n.js';

const kec = (b) => getBytes(keccak256(b));
const art = (n) => JSON.parse(readFileSync(new URL(`../../zetaphy-create/artifacts/${n}.json`, import.meta.url), 'utf8'));
const F = new Interface(art('AirdropFactory').abi);
const CA = new Interface(art('AirdropCampaign').abi);
const M = new Interface(art('Multisend').abi);
const rand = () => hexlify(randomBytes(20));

test('the service addresses and code hashes are the deploy record\'s (same on every chain)', () => {
  const rec = JSON.parse(readFileSync(new URL('../../zetaphy-create/deployments/airdrop-service.json', import.meta.url), 'utf8'));
  assert.equal(C.SERVICE.create2Deployer, rec.create2Deployer);
  assert.equal(C.SERVICE.factory, rec.factory.address);
  assert.equal(C.SERVICE.factoryCodeHash, rec.factory.runtimeCodeHash);
  assert.equal(C.SERVICE.multisend, rec.multisend.address);
  assert.equal(C.SERVICE.multisendCodeHash, rec.multisend.runtimeCodeHash);
  assert.equal(C.CAMPAIGN_CREATED, F.getEvent('CampaignCreated').topicHash);
  const sel = { ...Object.fromEntries(['create', 'campaignsOf', 'isCampaign', 'campaignCount'].map((f) => [f, F.getFunction(f).selector])),
    ...Object.fromEntries(['claim', 'info', 'isClaimed', 'sweep', 'abort'].map((f) => [f, CA.getFunction(f).selector])),
    ...Object.fromEntries(['sendNative', 'sendToken'].map((f) => [f, M.getFunction(f).selector])) };
  for (const [k, v] of Object.entries(sel)) assert.equal(C.SEL[k], v, k);
  for (const s of ['approve(address,uint256)', 'allowance(address,address)', 'balanceOf(address)', 'decimals()', 'symbol()', 'name()']) {
    assert.equal(C.SEL[s.split('(')[0]], id(s).slice(0, 10), s);
  }
  const src = readFileSync(new URL('../../zetaphy-create/contracts/portable/AirdropFactory.sol', import.meta.url), 'utf8');
  assert.match(src, new RegExp(`MAX_URI = ${C.LIMITS.maxUri};`));
  assert.match(src, new RegExp(`MAX_WINDOW = ${C.LIMITS.maxDays} days;`));
  assert.match(src, new RegExp(`MAX_START_DELAY = ${C.LIMITS.maxStartDays} days;`));
  assert.match(readFileSync(new URL('../../zetaphy-create/contracts/portable/Multisend.sol', import.meta.url), 'utf8'), new RegExp(`MAX_RECIPIENTS = ${C.LIMITS.pushBatch};`));
});

test('the list: separators, header, comments, amounts with decimals, and each kind of mistake by line', () => {
  const a = rand(), b = rand(), cs = getAddress(rand());
  const text = `address,amount\n# a comment\n${a},1.5\n${b};2\n\n${cs}\t0.000001\n`;
  const p = C.parseList(text, 6, kec);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.rows.map((r) => r.amount), [1_500_000n, 2_000_000n, 1n]);
  assert.equal(p.rows[2].address, cs.toLowerCase());
  const fixed = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed'; // EIP-55's own example
  const typo = `0x5AAeb${fixed.slice(7)}`; // one letter's case changed
  const bad = C.parseList([`${a},1`, 'hello,1', `${b},0`, `${b},1.0000001`, `${a},2`, `0x${'0'.repeat(40)},1`, `${typo},1`, `${b},-1`, `${b},1 2`].join('\n'), 6, kec);
  assert.deepEqual(bad.errors.map((e) => [e.line, e.code]), [[2, 'bad-address'], [3, 'bad-amount'], [4, 'bad-amount'], [5, 'duplicate'], [6, 'bad-address'],
    [7, 'bad-checksum'], [8, 'bad-amount'], [9, 'bad-address']]);
  assert.deepEqual(C.parseList('', 18, kec).errors, [{ line: 0, code: 'empty' }]);
  assert.equal(C.checksum(kec, cs.toLowerCase()), cs);
  assert.equal(C.checksum(kec, fixed.toLowerCase()), fixed);
  assert.equal(C.addressOk(kec, fixed), true);
  assert.equal(C.parseAmount('12.5', 0), null);
  assert.equal(C.parseAmount('1_000', 0), 1000n);
  assert.equal(C.formatAmount(1_500_000n, 6), '1.5');
  assert.equal(C.formatAmount(10n ** 18n, 18), '1');
  assert.equal(C.parseAmount(`${2n ** 128n}`, 0), null, 'over the campaign\'s uint128');
});

test('the tree: same root whatever the order; proofs lead to it; the list file round-trips and nothing else passes', () => {
  const rows = Array.from({ length: 37 }, (_, i) => ({ address: rand(), amount: BigInt(i + 1) }));
  const t1 = C.buildTree(kec, rows);
  const t2 = C.buildTree(kec, [...rows].reverse());
  assert.equal(t1.root, t2.root);
  assert.equal(t1.total, 703n);
  assert.equal(t1.count, 37);
  // the leaf is the contract's: keccak256(bytes.concat(keccak256(abi.encode(index, account, amount))))
  const e = t1.entries[5];
  assert.equal(hexlify(C.leafOf(kec, e.index, e.address, e.amount)), keccak256(keccak256(AbiCoder.defaultAbiCoder().encode(['uint256', 'address', 'uint256'], [e.index, e.address, e.amount]))));
  for (const x of t1.entries) {
    const p = C.proofFor(t1, x.address.toUpperCase().replace('0X', '0x'));
    assert.equal(C.rootOf(kec, p.index, x.address, p.amount, p.proof), t1.root);
  }
  assert.equal(C.proofFor(t1, rand()), null);
  assert.throws(() => C.buildTree(kec, [rows[0], rows[0]]), /duplicate/);
  const file = C.listFile(t1);
  assert.equal(C.readListFile(kec, file).root, t1.root);
  assert.equal(C.readListFile(kec, file.replace(/\n/g, '\r\n')).root, t1.root, 'CRLF from a Windows editor');
  for (const broken of [file.replace('index,address,amount', 'idx,address,amount'), file.replace(/^0,/m, '1,'), file.replace(/,(\d+)\n$/, ',0\n'), file.replace(/0x[0-9a-f]{40}/, (m) => m.toUpperCase().replace('0X', '0x')), 'index,address,amount\n']) {
    assert.throws(() => C.readListFile(kec, broken), /bad-list/);
  }
  const info = { root: t1.root, total: 703n, count: 37 };
  assert.equal(C.checkList(t1, info), 'ok');
  assert.equal(C.checkList(t1, { ...info, total: 702n }), 'total');
  assert.equal(C.checkList(t1, { ...info, count: 36 }), 'count');
  assert.equal(C.checkList(t1, { ...info, root: `0x${'00'.repeat(32)}` }), 'root');
  assert.deepEqual(C.batches(t1.entries, 10).map((b) => b.length), [10, 10, 10, 7]);
});

test('calls and decoders match the contracts\' ABI', () => {
  const a = rand(), b = rand(), root = keccak256('0x02');
  const uri = 'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi/list.csv';
  assert.equal(C.encodeCreate({ token: a, root, total: 9n, count: 3, start: 100, deadline: 200, uri }), F.encodeFunctionData('create', [a, root, 9n, 3n, 100n, 200n, uri]));
  for (const u of ['https://x.org/a.csv', 'https://example.com/' + 'a'.repeat(44)]) assert.equal(C.encodeCreate({ token: a, root, total: 1n, count: 1, start: 0, deadline: 1, uri: u }), F.encodeFunctionData('create', [a, root, 1n, 1n, 0n, 1n, u]));
  assert.equal(C.encodeClaim(0, a, 5n, []), CA.encodeFunctionData('claim', [0n, a, 5n, []]));
  assert.equal(C.encodeSendNative([a, b, a], [1n, 2n, 3n]), M.encodeFunctionData('sendNative', [[a, b, a], [1n, 2n, 3n]]));
  assert.equal(C.encodeSendToken(b, [a], [7n]), M.encodeFunctionData('sendToken', [b, [a], [7n]]));
  assert.equal(C.encodeIsClaimed(300), CA.encodeFunctionData('isClaimed', [300n]));
  assert.equal(C.encodeAllowance(a, b), `${id('allowance(address,address)').slice(0, 10)}${AbiCoder.defaultAbiCoder().encode(['address', 'address'], [a, b]).slice(2)}`);
  const ret = CA.encodeFunctionResult('info', [a, b, root, 10n, 2n, 5n, 9n, 3n, 1n, true, 7n, uri]);
  assert.deepEqual(C.decodeInfo(ret), { token: a, creator: b, root, total: 10n, count: 2, start: 5, deadline: 9, claimed: 3n, claimCount: 1, aborted: true, balance: 7n, uri });
  assert.equal(C.decodeText(AbiCoder.defaultAbiCoder().encode(['string'], ['USD‮T\u0000'])), 'USDT', 'direction overrides and NULs removed');
  assert.equal(C.decodeText(`0x${Buffer.from('MKR').toString('hex').padEnd(64, '0')}`), 'MKR', 'bytes32 symbols');
  assert.equal(C.stateOf({ start: 10, deadline: 20, aborted: false }, 9), 'upcoming');
  assert.equal(C.stateOf({ start: 10, deadline: 20, aborted: false }, 10), 'open');
  assert.equal(C.stateOf({ start: 10, deadline: 20, aborted: false }, 20), 'ended');
  assert.equal(C.stateOf({ start: 10, deadline: 20, aborted: true }, 15), 'aborted');
});

test('the campaign from the receipt: only the factory\'s own log of a successful transaction', () => {
  const c = rand();
  const log = (address) => ({ address, topics: [C.CAMPAIGN_CREATED, `0x${c.slice(2).padStart(64, '0')}`, `0x${'11'.repeat(32)}`, `0x${'22'.repeat(32)}`], data: '0x' });
  assert.equal(C.campaignFromReceipt({ status: '0x1', logs: [log(C.SERVICE.factory.toLowerCase())] }), c);
  assert.equal(C.campaignFromReceipt({ status: '0x1', logs: [log(rand())] }), null, 'a look-alike log from another contract');
  assert.equal(C.campaignFromReceipt({ status: '0x0', logs: [log(C.SERVICE.factory)] }), null);
  assert.equal(C.campaignFromReceipt(null), null);
});

test('links, the list URL rule (as the factory\'s) and Neuro\'s gate', () => {
  const c = rand();
  const href = C.campaignLink('https://app.sawasdeecoin.com/airdrop-service.html', 56, c);
  assert.deepEqual(C.readLink(new URL(href).search), { chainId: 56, campaign: c.toLowerCase() });
  for (const s of ['?chain=0&c=' + c, '?chain=56&c=0x12', '?c=' + c, '?chain=abc&c=' + c]) assert.equal(C.readLink(s), null, s);
  for (const u of ['https://x.org/l.csv', 'ipfs://bafy123/list.csv']) assert.equal(C.listUrlOk(u), true, u);
  for (const u of ['http://x.org/l.csv', 'javascript:alert(1)', 'https://x.org/a b', 'https://x.org/"', "https://x.org/'", 'https://x.org/<', 'https://x.org/`', 'ipfs:/', `https://x.org/${'a'.repeat(250)}`, 'https://x.org/é']) assert.equal(C.listUrlOk(u), false, u);
  assert.equal(C.fetchUrlOf('ipfs://bafy/list.csv'), 'https://ipfs.io/ipfs/bafy/list.csv');
  assert.equal(C.tokenGate({ level: 'info', findings: [{ id: 'nothing-found', severity: 'info' }] }), 'ok');
  assert.equal(C.tokenGate({ level: 'low', findings: [{ id: 'can-mint', severity: 'low' }] }), 'ok');
  assert.equal(C.tokenGate({ level: 'medium', findings: [{ id: 'can-pause', severity: 'medium' }] }), 'warn');
  assert.equal(C.tokenGate({ level: 'high', findings: [{ id: 'sim-cannot-sell', severity: 'high' }] }), 'block');
  assert.equal(C.tokenGate({ level: 'info', findings: [{ id: 'no-code', severity: 'info' }] }), 'block', 'not a contract');
  assert.equal(C.tokenGate(undefined), 'ok');
});

test('the page\'s words: 8 languages, the same keys and placeholders', () => {
  assert.deepEqual(Object.keys(AS).sort(), ['en', 'es', 'ja', 'ko', 'ru', 'th', 'vi', 'zh']);
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  const page = readFileSync(new URL('../airdrop-service.js', import.meta.url), 'utf8') + readFileSync(new URL('../airdrop-service.html', import.meta.url), 'utf8');
  const used = new Set([...page.matchAll(/\bt\('([\w-]+)'/g), ...page.matchAll(/data-(?:t|ph)="([\w-]+)"/g)].map((m) => m[1]));
  for (const code of ['bad-address', 'bad-checksum', 'bad-amount', 'duplicate', 'too-many', 'empty']) used.add(`err_${code}`);
  for (const st of ['upcoming', 'open', 'ended', 'aborted']) used.add(`state_${st}`);
  for (const why of ['no-address', 'zero', 'excluded', 'contract', 'busy', 'dust', 'group', 'module']) used.add(`fWhy_${why}`); // wallet finder reasons
  for (const k of used) assert.ok(k in AS.en, `missing ${k}`);
  for (const [l, words] of Object.entries(AS)) {
    assert.deepEqual(Object.keys(words).sort(), Object.keys(AS.en).sort(), l);
    for (const k of Object.keys(AS.en)) assert.equal(vars(words[k]), vars(AS.en[k]), `${l}.${k}`);
  }
});
