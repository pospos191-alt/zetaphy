// wallet-finder-core.js: source A (Transfer logs in ranges that halve when the node refuses, balances, contracts),
// source B (the BigQuery SQL and the CSV it gives back), source C (Cosmos denom_owners page by page, module accounts
// out, bech32 -> 0x), the filter with its reasons (contract, busy, dust, same-funder groups through Neuro's
// clusterByFunder, busy funders never linking anyone) and the airdrop amounts / list text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getBytes, keccak256, getAddress } from 'ethers';
import * as W from '../wallet-finder-core.js';
import * as C from '../airdrop-service-core.js';
import { toBech32 } from '../chainlib.js';
import { clusterByFunder } from '../../zetaphy-neuro/graph/cluster.js';

const kec = (b) => getBytes(keccak256(b));
const A = (n) => `0x${n.toString(16).padStart(40, '0')}`;
const topic = (a) => `0x${a.slice(2).padStart(64, '0')}`;
const TOKEN = A(0xabc);
const log = (from, to, block) => ({ topics: [W.TRANSFER_TOPIC, topic(from), topic(to)], blockNumber: `0x${block.toString(16)}`, data: '0x01' });

test('A: Transfer logs in ranges that halve on a refusal and grow back; counts, first funder, mints and NFTs skipped', async () => {
  const logs = [log(A(0), A(1), 10), log(A(9), A(1), 12), log(A(1), A(2), 15), log(A(8), A(2), 14), log(A(9), A(3), 40),
    { topics: [W.TRANSFER_TOPIC, topic(A(9)), topic(A(4)), topic(A(77))], blockNumber: '0x29' }]; // ERC-721: 4 topics
  const asked = [];
  const rpc = async (m, [f]) => {
    assert.equal(m, 'eth_getLogs');
    assert.equal(f.address, TOKEN);
    assert.deepEqual(f.topics, [W.TRANSFER_TOPIC]);
    const a = Number(f.fromBlock), b = Number(f.toBlock);
    asked.push([a, b]);
    if (b - a + 1 > 16) throw new Error('query returned more than 10000 results');
    return logs.filter((l) => Number(l.blockNumber) >= a && Number(l.blockNumber) <= b);
  };
  const r = await W.scanTransfers(rpc, { token: TOKEN, fromBlock: 0, toBlock: 63, chunk: 64 });
  assert.equal(r.truncated, false);
  assert.equal(r.scannedTo, 63);
  assert.ok(asked.some(([a, b]) => b - a + 1 === 64) && asked.some(([a, b]) => b - a + 1 === 16), 'halved after the refusal');
  assert.equal(r.seen.get(A(1)).txs, 3);
  assert.equal(r.seen.get(A(1)).funder, A(9), 'a mint (from 0x0) is not a funder');
  assert.equal(r.seen.get(A(2)).funder, A(8), 'the earliest sender in the window');
  assert.equal(r.seen.get(A(2)).fundedBlock, 14);
  assert.equal(r.seen.has(A(4)), false, 'ERC-721 transfers are not read');
  assert.equal(r.seen.has(A(0)), false);
  // the cap on logs stops the scan and says where
  const capped = await W.scanTransfers(async () => logs.slice(0, 5), { token: TOKEN, fromBlock: 0, toBlock: 1000, chunk: 10, maxLogs: 5 });
  assert.deepEqual([capped.truncated, capped.scannedTo], [true, 9]);
  // a node that refuses even one block is an error, not a silent empty list
  await assert.rejects(W.scanTransfers(async () => { throw new Error('down'); }, { token: TOKEN, fromBlock: 0, toBlock: 3, chunk: 4 }), /down/);
  await assert.rejects(W.scanTransfers(rpc, { token: 'nope', fromBlock: 0, toBlock: 1 }), /bad-token/);
  await assert.rejects(W.scanTransfers(rpc, { token: TOKEN, fromBlock: 5, toBlock: 1 }), /bad-range/);
});

test('A: balances (token and native), contracts (a 7702-delegated key is not one), block times', async () => {
  const rpc = async (m, p) => {
    if (m === 'eth_call') { assert.match(p[0].data, /^0x70a082310{24}/); return p[0].data.endsWith('1') ? `0x${(5n * 10n ** 18n).toString(16).padStart(64, '0')}` : '0x'; }
    if (m === 'eth_getBalance') return '0x10';
    if (m === 'eth_getCode') return { [A(1)]: '0x6080', [A(2)]: `0xef0100${'ab'.repeat(20)}`, [A(3)]: '0x' }[p[0]];
    throw new Error(m);
  };
  const t = await W.readBalances(rpc, TOKEN, [A(1), A(2)], { batch: 1 });
  assert.equal(t.get(A(1)), 5n * 10n ** 18n);
  assert.equal(t.get(A(2)), 0n);
  assert.equal((await W.readBalances(rpc, null, [A(3)])).get(A(3)), 16n);
  assert.equal((await W.readBalances(async () => { throw new Error('x'); }, null, [A(3)])).get(A(3)), null, 'unread stays null');
  assert.deepEqual([...await W.contractsAmong(rpc, [A(1), A(2), A(3)])], [A(1)]);
  assert.equal(W.blockTime(150, { number: 100, time: 1000 }, { number: 200, time: 2000 }), 1500);
  assert.equal(W.blockTime(null, { number: 1, time: 1 }, { number: 2, time: 2 }), null);
});

test('B: the BigQuery SQL holds only checked literals, prunes by time, leaves contracts out; the CSV comes back', () => {
  const sql = W.bigQuerySql({ token: getAddress(TOKEN), months: 6, maxTxs: 5000, limit: 1000 });
  assert.match(sql, /crypto_ethereum\.token_transfers/);
  assert.match(sql, new RegExp(`token_address = '${TOKEN}'`), 'lower case, as the dataset stores it');
  assert.match(sql, /INTERVAL 6 MONTH/);
  assert.match(sql, /block_timestamp >= /);
  assert.match(sql, /crypto_ethereum\.contracts/);
  assert.match(sql, /Maximum bytes billed/);
  assert.match(sql, /LIMIT 1000;/);
  assert.match(W.bigQuerySql({ months: 3 }), /crypto_ethereum\.transactions`\n {2}WHERE block_timestamp >= .* AND receipt_status = 1/);
  assert.throws(() => W.bigQuerySql({ token: "0x1'; DROP TABLE x; --" }), /bad-token/);
  for (const bad of [{ months: 0 }, { months: 99 }, { limit: 0 }, { limit: 1e9 }, { maxTxs: 'x' }]) assert.throws(() => W.bigQuerySql(bad), /bad-number/);

  const csv = `address,txs,funder,funded_at,funder_txs
${A(1)},4,${A(9)},2026-03-04 05:06:07 UTC,12
"${A(2)}",7,,,
${A(1)},4,,,
nope,1,,,
`;
  const p = W.parseFinderCsv(csv);
  assert.deepEqual(p.errors, [{ line: 5, code: 'bad-address' }]);
  assert.deepEqual(p.rows[0], { address: A(1), txs: 4, funder: A(9), fundedAt: 1772600767, funderTxs: 12 });
  assert.deepEqual(p.rows[1], { address: A(2), txs: 7, funder: null, fundedAt: null, funderTxs: null });
  assert.equal(p.rows.length, 2, 'a repeated address once');
  assert.deepEqual(W.parseFinderCsv(`${A(1)}\n`).errors, [{ line: 1, code: 'no-header' }]);
  assert.deepEqual(W.parseFinderCsv('address\n').errors, [{ line: 0, code: 'empty' }]);
  assert.equal(W.parseTime('1772600767'), 1772600767);
  assert.equal(W.parseTime('soon'), null);
});

test('C: Cosmos holders page by page, module accounts out with their name, accounts as 0x', async () => {
  const h = (n) => toBech32(A(n));
  const urls = [];
  const pages = {
    '': { denom_owners: [{ address: h(1), balance: { amount: '100' } }, { address: h(50), balance: { amount: '999' } }], pagination: { next_key: 'k/1+=' } },
    'k/1+=': { denom_owners: [{ address: h(2), balance: { amount: '7' } }, { address: 'zetaphy1notvalid', balance: { amount: '1' } }], pagination: { next_key: null } },
  };
  const getJson = async (u) => {
    urls.push(u);
    if (u.endsWith('/module_accounts')) return { accounts: [{ base_account: { address: h(50) }, name: 'bonded_tokens_pool' }] };
    const key = new URL(u).searchParams.get('pagination.key') ?? '';
    return pages[key];
  };
  const r = await W.cosmosHolders(getJson, 'https://rpc.example.org/rest/', 'azetaphy');
  assert.equal(r.truncated, false);
  assert.deepEqual(r.removed, [{ address: h(50), reason: 'module', detail: 'bonded_tokens_pool' }]);
  assert.deepEqual(r.rows.map((x) => [x.address, x.amount]), [[A(1), 100n], [A(2), 7n], [null, 1n]]);
  assert.ok(urls.some((u) => u.includes('pagination.key=k%2F1%2B%3D')), 'the key is sent encoded');
  assert.ok(urls.every((u) => u.startsWith('https://rpc.example.org/rest/cosmos/')));
  const one = await W.cosmosHolders(async (u) => (u.endsWith('module_accounts') ? { accounts: [] } : pages['']), 'https://x.org', 'azetaphy', { maxPages: 1 });
  assert.equal(one.truncated, true);
  await assert.rejects(W.cosmosHolders(getJson, 'http://evil.example', 'azetaphy'), /bad-rest/);
  await assert.rejects(W.cosmosHolders(getJson, 'https://x.org', '../../x?'), /bad-denom/);
  assert.equal(W.bech32ToHex(toBech32(A(3), 'cosmos')), A(3));
  assert.equal(W.bech32ToHex(`${h(3).slice(0, -1)}q`), null, 'a typo fails the checksum');
});

test('filter: contracts, busy, dust, zero, excluded, and a same-funder group keeps only its first wallet', () => {
  const H = 3600;
  const rows = [
    { address: A(1), amount: 100n, txs: 3, funder: A(90), fundedAt: 1000 },
    { address: A(2), amount: 100n, txs: 3, funder: A(90), fundedAt: 1000 + H },
    { address: A(3), amount: 100n, txs: 3, funder: A(90), fundedAt: 1000 + 2 * H },
    { address: A(4), amount: 100n, txs: 3, funder: A(90), fundedAt: 1000 + 30 * 24 * H }, // a month later: not the same run
    { address: A(5), amount: 100n, txs: 3, funder: A(91), fundedAt: 1000, funderTxs: 900_000 }, // an exchange paid out
    { address: A(6), amount: 100n, txs: 3, funder: A(91), fundedAt: 1001, funderTxs: 900_000 },
    { address: A(7), amount: 100n, txs: 3, funder: A(91), fundedAt: 1002, funderTxs: 900_000 },
    { address: A(8), amount: 100n, txs: 99_999 },
    { address: A(9), amount: 1n, txs: 1 },
    { address: A(10), amount: 0n },
    { address: A(11), amount: 100n },
    { address: A(12), amount: 100n },
    { address: null, account: 'zetaphy1…', amount: 5n },
  ];
  const f = W.filterWallets(rows, { min: 10n, maxTxs: 5000, contracts: new Set([A(11)]), exclude: new Set([A(12)]), group: 3, windowSec: 24 * H }, clusterByFunder);
  assert.deepEqual(f.kept.map((r) => r.address), [A(1), A(4), A(5), A(6), A(7)]);
  const why = Object.fromEntries(f.removed.map((r) => [r.address, r.reason]));
  assert.deepEqual(why, { [A(2)]: 'group', [A(3)]: 'group', [A(8)]: 'busy', [A(9)]: 'dust', [A(10)]: 'zero', [A(11)]: 'contract', [A(12)]: 'excluded', 'zetaphy1…': 'no-address' });
  assert.equal(f.removed.find((r) => r.address === A(2)).detail, `${A(90)} (3)`);
  assert.deepEqual(f.groups, [{ source: A(90), members: [A(1), A(2), A(3)] }]);
  assert.deepEqual(W.reasonCounts(f.removed), { busy: 1, dust: 1, zero: 1, contract: 1, excluded: 1, 'no-address': 1, group: 2 });
  // grouping off, or no clusterer: no group removals
  assert.equal(W.filterWallets(rows, { group: 0 }, clusterByFunder).removed.filter((r) => r.reason === 'group').length, 0);
  assert.equal(W.filterWallets(rows, { group: 3 }).groups.length, 0);
  // a contract funder links no one
  assert.equal(W.filterWallets(rows.slice(0, 3), { contracts: new Set([A(90)]) }, clusterByFunder).kept.length, 3);
});

test('amounts: equal, or shared by balance with a cap; the list text is what the airdrop list reads', () => {
  const kept = [{ address: A(1), amount: 300n }, { address: A(2), amount: 100n }, { address: A(3), amount: 0n }];
  assert.deepEqual(W.allocate(kept, { mode: 'equal', each: 5n }).map((r) => r.amount), [5n, 5n, 5n]);
  assert.deepEqual(W.allocate(kept, { mode: 'equal', each: 0n }), []);
  assert.deepEqual(W.allocate(kept, { mode: 'share', total: 1000n }).map((r) => [r.address, r.amount]), [[A(1), 750n], [A(2), 250n]]);
  assert.deepEqual(W.allocate(kept, { mode: 'share', total: 1000n, cap: 500n }).map((r) => r.amount), [500n, 250n]);
  assert.deepEqual(W.allocate([{ address: A(1), amount: 0n }], { mode: 'share', total: 10n }), []);
  const rows = W.allocate(kept.slice(0, 2), { mode: 'share', total: 15n * 10n ** 17n });
  const text = W.listText(rows, 18, (a) => C.checksum(kec, a));
  const back = C.parseList(text, 18, kec);
  assert.deepEqual(back.errors, []);
  assert.deepEqual(back.rows.map((r) => r.amount), rows.map((r) => r.amount));
  assert.equal(text.split('\n')[0], `${getAddress(A(1))},1.125`);
});
