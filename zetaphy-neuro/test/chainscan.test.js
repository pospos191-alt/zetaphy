// Neuro Chain Scanner: registry parsing, the EVM and Cosmos scans (against fake nodes, no network), changes, the
// published file's check, and the daily job's merge with yesterday's store.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  usableUrl, fromEvmRegistry, fromCosmosRegistry, scanEvm, scanCosmos, scanRpcUrl, rpcCall, capabilities,
  changesOf, checkStore, summary, pool, KNOWN_CONTRACTS,
} from '../src/chainscan.js';
import { runScan, readEvmRegistry, readCosmosRegistry } from '../scripts/build-chains.js';
import { UI, CAP } from '../web/chains-i18n.js';
import { LANGS } from '../src/explain.js';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const T = Math.floor(NOW / 1000);
const hex = (n) => `0x${n.toString(16)}`;

/** A fake EVM node. `modern` adds the Prague/Cancun/Shanghai header fields, PUSH0, finalized and Multicall3. */
function evmNode({ chainId = 8453, height = 5000, blockTime = 2, modern = true, stalled = false, archive = true } = {}) {
  const head = stalled ? T - 7200 : T - 1;
  const calls = [];
  const block = (n) => ({
    number: hex(n), timestamp: hex(head - (height - n) * blockTime), transactions: ['0x1', '0x2', '0x3'],
    ...(modern ? { baseFeePerGas: '0x1', withdrawalsRoot: '0x0', excessBlobGas: '0x0', blobGasUsed: '0x0', requestsHash: '0x0' } : {}),
  });
  const handle = ({ method, params }) => {
    calls.push(method);
    switch (method) {
      case 'eth_chainId': return { result: hex(chainId) };
      case 'eth_getBlockByNumber': {
        const [tag] = params;
        if (tag === 'latest') return { result: block(height) };
        if (tag === 'finalized') return modern ? { result: block(height - 64) } : { error: { message: 'invalid block tag' } };
        return { result: block(Number(BigInt(tag))) };
      }
      case 'eth_gasPrice': return { result: hex(3_000_000_000) };
      case 'eth_call': return modern ? { result: '0x' } : { error: { message: 'invalid opcode: opcode 0x5f not defined' } };
      case 'eth_getBalance': return archive ? { result: '0x0' } : { error: { message: 'missing trie node' } };
      case 'eth_getCode': return { result: modern && params[0] === KNOWN_CONTRACTS.multicall3 ? '0x6080' : '0x' };
      default: return { error: { message: 'no' } };
    }
  };
  return { handle, calls };
}

/** fetch that routes JSON-RPC POSTs to fake nodes by URL, and GETs to a map of REST answers. */
function fakeFetch({ evm = {}, rest = {} } = {}) {
  const seen = [];
  const f = async (url, init = {}) => {
    seen.push(`${init.method ?? 'GET'} ${url}`);
    if (init.method === 'POST') {
      const node = evm[url];
      if (!node) throw new TypeError('fetch failed');
      if (node === 'hang') return new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
      const body = JSON.parse(init.body);
      return { ok: true, json: async () => ({ jsonrpc: '2.0', id: body.id, ...node.handle(body) }) };
    }
    const u = new URL(url);
    const key = Object.keys(rest).find((k) => new URL(k).origin === u.origin);
    if (!key) return { ok: false, status: 404, json: async () => ({}) };
    const ans = rest[key](u.pathname + u.search);
    return ans == null ? { ok: false, status: 501, json: async () => ({}) } : { ok: true, json: async () => ans };
  };
  f.seen = seen;
  return f;
}

function cosmosRest({ chainId = 'osmosis-1', height = 1000, blockTime = 6, stalled = false } = {}) {
  const head = (stalled ? T - 7200 : T - 3);
  const header = (h) => ({ block: { header: { chain_id: chainId, height: String(h), time: new Date((head - (height - h) * blockTime) * 1000).toISOString() }, data: { txs: ['a', 'b'] } } });
  return (path) => {
    if (path === '/cosmos/base/tendermint/v1beta1/blocks/latest') return header(height);
    const m = path.match(/^\/cosmos\/base\/tendermint\/v1beta1\/blocks\/(\d+)$/);
    if (m) return header(Number(m[1]));
    if (path === '/cosmos/base/tendermint/v1beta1/node_info') return { application_version: { name: 'osmosis', version: '31.0.0', cosmos_sdk_version: 'v0.50.14' } };
    if (path === '/cosmos/upgrade/v1beta1/module_versions') return { module_versions: [{ name: 'bank' }, { name: 'wasm' }, { name: 'ibc' }, { name: 'tokenfactory' }, { name: 'gov' }] };
    if (path.startsWith('/cosmos/staking/v1beta1/validators')) return { pagination: { total: '150' } };
    if (path.startsWith('/ibc/core/channel/v1/channels')) return { pagination: { total: '420' } };
    return null;
  };
}

test('registry URLs: https only, no key placeholder, no credentials, no raw IP or local host', () => {
  assert.ok(usableUrl('https://mainnet.base.org/'));
  assert.ok(usableUrl('https://rest.lavenderfive.com:443/osmosis'));
  for (const bad of ['http://x.org', 'wss://x.org', 'https://rpc.x.org/${API_KEY}', 'https://u:p@x.org', 'https://10.0.0.1', 'https://localhost:8545', 'https://a.local', '', 'https://x.org/"><script>']) {
    assert.equal(usableUrl(bad), false, bad);
  }
});

test('ethereum-lists entry: name, symbol, testnet guess, L2 parent, usable RPCs only', () => {
  const c = fromEvmRegistry({
    name: 'Example L2', chain: 'ETH', chainId: 99999, rpc: ['https://rpc.ex.org', 'wss://rpc.ex.org', 'https://x.org/${KEY}', 'https://rpc.ex.org'],
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, explorers: [{ url: 'https://scan.ex.org' }], infoURL: 'https://ex.org',
    parent: { type: 'L2', chain: 'eip155-1' }, status: 'active',
  });
  assert.deepEqual(c, {
    key: 'eip155:99999', family: 'evm', id: 99999, name: 'Example L2', symbol: 'ETH', decimals: 18, testnet: false, status: 'active',
    parent: { type: 'L2', id: 1 }, explorer: 'https://scan.ex.org', info: 'https://ex.org', rpcs: ['https://rpc.ex.org'],
  });
  assert.equal(fromEvmRegistry({ name: 'Foo Sepolia', chainId: 5 }).testnet, true);
  assert.equal(fromEvmRegistry({ name: 'Foo', chainId: 6, faucets: ['https://f'] }).testnet, true);
  assert.equal(fromEvmRegistry({ name: 'x', chainId: -1 }), null);
  assert.equal(fromEvmRegistry({ chainId: 7 }), null);
  assert.equal(fromEvmRegistry({ name: 'Old', chainId: 8, status: 'deprecated' }).status, 'deprecated');
});

test('cosmos chain-registry entry: REST endpoints, SDK / CosmWasm / IBC / EVM from the registry, non-Cosmos skipped', () => {
  const c = fromCosmosRegistry({
    chain_name: 'osmosis', pretty_name: 'Osmosis', chain_id: 'osmosis-1', status: 'live', network_type: 'mainnet', chain_type: 'cosmos',
    bech32_prefix: 'osmo', website: 'https://osmosis.zone/', staking: { staking_tokens: [{ denom: 'uosmo' }] },
    codebase: { sdk: { version: '0.50.14' }, consensus: { type: 'cometbft' }, cosmwasm: { enabled: true }, ibc: { version: '8.7.0' } },
    apis: { rest: [{ address: 'https://lcd.osmosis.zone/' }, { address: 'http://plain.org' }] }, explorers: [{ url: 'https://mintscan.io/osmosis' }],
  });
  assert.equal(c.key, 'cosmos:osmosis-1');
  assert.deepEqual(c.rest, ['https://lcd.osmosis.zone']);
  assert.deepEqual(c.registry, { sdk: '0.50.14', consensus: 'cometbft', cosmwasm: true, ibc: '8.7.0', evm: false, bech32: 'osmo' });
  assert.equal(c.testnet, false);
  assert.equal(fromCosmosRegistry({ chain_id: 'x-1', chain_type: 'eip155' }), null);
  assert.equal(fromCosmosRegistry({ chain_id: 'osmo-test-5', network_type: 'testnet' }).testnet, true);
  assert.equal(fromCosmosRegistry({ chain_id: 'dead-1', status: 'killed' }).status, 'deprecated');
});

test('EVM scan of a modern chain: height, block time, txs, gas, Prague/Cancun/Shanghai, PUSH0, finalized, archive, Multicall3', async () => {
  const node = evmNode();
  const fetchImpl = fakeFetch({ evm: { 'https://rpc.a': node } });
  const s = await scanEvm({ id: 8453, rpcs: ['https://rpc.a'] }, { fetchImpl, now: NOW });
  assert.equal(s.ok, true);
  assert.equal(s.rpc, 'rpc.a');
  assert.equal(s.height, 5000);
  assert.equal(s.blockTime, 2);
  assert.equal(s.txs, 3);
  assert.equal(s.gasGwei, 3);
  assert.equal(s.live, 'live');
  assert.deepEqual(s.features, { eip1559: true, shanghai: true, cancun: true, prague: true, push0: true, finalized: true, archive: true });
  assert.equal(s.contracts.multicall3, true);
  assert.equal(s.contracts.permit2, false);
  const READ = ['eth_chainId', 'eth_getBlockByNumber', 'eth_gasPrice', 'eth_call', 'eth_getBalance', 'eth_getCode', 'web3_clientVersion', 'rpc_modules', 'eth_accounts'];
  assert.ok(node.calls.every((m) => READ.includes(m)), `read methods only: ${node.calls.filter((m) => !READ.includes(m))}`);
});

test('EVM scan of an old chain: no new header fields, PUSH0 refused, no finalized tag, not archive, stalled', async () => {
  const fetchImpl = fakeFetch({ evm: { 'https://rpc.b': evmNode({ chainId: 61, modern: false, stalled: true, archive: false }) } });
  const s = await scanEvm({ id: 61, rpcs: ['https://rpc.b'] }, { fetchImpl, now: NOW });
  assert.equal(s.live, 'stalled');
  assert.deepEqual(s.features, { eip1559: false, shanghai: false, cancun: false, prague: false, push0: false, finalized: false, archive: false });
});

test('EVM scan: an RPC of the wrong chain is skipped, a dead one moves on, all dead = not ok with a reason', async () => {
  const fetchImpl = fakeFetch({ evm: { 'https://wrong': evmNode({ chainId: 1 }), 'https://good': evmNode({ chainId: 10 }) } });
  const s = await scanEvm({ id: 10, rpcs: ['https://dead', 'https://wrong', 'https://good'] }, { fetchImpl, now: NOW });
  assert.equal(s.ok, true);
  assert.equal(s.rpc, 'good');
  const none = await scanEvm({ id: 10, rpcs: ['https://wrong'] }, { fetchImpl, now: NOW });
  assert.deepEqual(none, { ok: false, error: 'wrong chain id 1' });
  assert.deepEqual(await scanEvm({ id: 10, rpcs: [] }, { fetchImpl }), { ok: false, error: 'no usable RPC in the registry' });
  const hang = await scanEvm({ id: 10, rpcs: ['https://hang'] }, { fetchImpl: fakeFetch({ evm: { 'https://hang': 'hang' } }), timeoutMs: 30 });
  assert.deepEqual(hang, { ok: false, error: 'timeout' });
});

test('only read methods can be called', async () => {
  await assert.rejects(rpcCall('https://rpc.a', 'eth_sendRawTransaction', ['0x00'], { fetchImpl: fakeFetch() }), /not allowed/);
});

test('Cosmos scan: height, block time, SDK, modules, bonded validators, IBC channels; wrong chain id skipped', async () => {
  const fetchImpl = fakeFetch({ rest: { 'https://lcd.wrong': cosmosRest({ chainId: 'other-1' }), 'https://lcd.osmo': cosmosRest() } });
  const s = await scanCosmos({ id: 'osmosis-1', rest: ['https://lcd.wrong', 'https://lcd.osmo'] }, { fetchImpl, now: NOW });
  assert.equal(s.ok, true);
  assert.equal(s.rpc, 'lcd.osmo');
  assert.equal(s.height, 1000);
  assert.equal(s.blockTime, 6);
  assert.equal(s.txs, 2);
  assert.equal(s.sdk, 'v0.50.14');
  assert.equal(s.app, 'osmosis 31.0.0');
  assert.deepEqual(s.modules, ['bank', 'wasm', 'ibc', 'tokenfactory', 'gov']);
  assert.equal(s.validators, 150);
  assert.equal(s.ibcChannels, 420);
  assert.ok(fetchImpl.seen.every((x) => x.startsWith('GET ')), 'GETs only');
});

test('a chain in no registry: scanned by its URL, EVM first, then Cosmos REST', async () => {
  const fetchImpl = fakeFetch({ evm: { 'https://new.evm': evmNode({ chainId: 777777 }) }, rest: { 'https://new.cosmos': cosmosRest({ chainId: 'newchain-1' }) } });
  const a = await scanRpcUrl('https://new.evm/', { fetchImpl, now: NOW });
  assert.equal(a.family, 'evm');
  assert.equal(a.id, 777777);
  const b = await scanRpcUrl('https://new.cosmos', { fetchImpl, now: NOW });
  assert.equal(b.family, 'cosmos');
  assert.equal(b.id, 'newchain-1');
  assert.deepEqual(await scanRpcUrl('http://insecure.org', { fetchImpl }), { ok: false, error: 'https URL only' });
});

test('capabilities: EVM features and contracts that are present; Cosmos from registry + modules', () => {
  const evm = { family: 'evm', parent: { type: 'L2', id: 1 }, scan: { ok: true, features: { eip1559: true, prague: true, push0: null, archive: false }, contracts: { multicall3: true, permit2: false } } };
  assert.deepEqual(capabilities(evm), ['evm', 'eip1559', 'prague', 'multicall3', 'l2']);
  const cos = { family: 'cosmos', registry: { cosmwasm: false, evm: true, ibc: null }, scan: { ok: true, modules: ['wasm', 'tokenfactory'], ibcChannels: 3 } };
  assert.deepEqual(capabilities(cos), ['cosmos', 'wasm', 'evm', 'ibc', 'tokenfactory']);
  assert.deepEqual(capabilities({ family: 'evm', parent: null, scan: { ok: false } }), ['evm']);
});

test('changes: new chain, stalled / resumed, a feature or contract or module that appeared', () => {
  const d = '2026-12-16';
  const evm = (live, f, c) => ({ key: 'eip155:1', family: 'evm', scan: { ok: true, live, features: f, contracts: c } });
  assert.deepEqual(changesOf(undefined, evm('live', {}, {}), d), [{ date: d, key: 'eip155:1', kind: 'new' }]);
  assert.deepEqual(changesOf(evm('live', { prague: false }, { permit2: false }), evm('stalled', { prague: true }, { permit2: true }), d), [
    { date: d, key: 'eip155:1', kind: 'stalled' },
    { date: d, key: 'eip155:1', kind: 'feature', detail: 'prague' },
    { date: d, key: 'eip155:1', kind: 'contract', detail: 'permit2' },
  ]);
  assert.deepEqual(changesOf(evm('stalled', { prague: null }, {}), evm('live', { prague: true }, {}), d), [{ date: d, key: 'eip155:1', kind: 'resumed' }], 'unknown -> yes is not a change');
  const cos = (mods) => ({ key: 'cosmos:x-1', family: 'cosmos', scan: { ok: true, live: 'live', modules: mods } });
  assert.deepEqual(changesOf(cos(['bank']), cos(['bank', 'evm']), d), [{ date: d, key: 'cosmos:x-1', kind: 'module', detail: 'evm' }]);
});

test('pool runs everything with bounded concurrency', async () => {
  let active = 0; let peak = 0;
  const out = await pool([1, 2, 3, 4, 5, 6, 7], 3, async (x) => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 5)); active--; return x * 2; });
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12, 14]);
  assert.ok(peak <= 3);
});

function writeRegistries() {
  const dir = mkdtempSync(join(tmpdir(), 'chains-'));
  const el = join(dir, 'el', '_data', 'chains'); mkdirSync(el, { recursive: true });
  writeFileSync(join(el, 'eip155-8453.json'), JSON.stringify({ name: 'Base', chainId: 8453, rpc: ['https://rpc.a'], nativeCurrency: { symbol: 'ETH', decimals: 18 } }));
  writeFileSync(join(el, 'eip155-61.json'), JSON.stringify({ name: 'Ethereum Classic', chainId: 61, rpc: ['https://rpc.b'] }));
  writeFileSync(join(el, 'eip155-9.json'), JSON.stringify({ name: 'Gone', chainId: 9, status: 'deprecated', rpc: ['https://rpc.c'] }));
  writeFileSync(join(el, 'README.md'), 'not a chain');
  const cr = join(dir, 'cr');
  mkdirSync(join(cr, 'osmosis'), { recursive: true }); mkdirSync(join(cr, 'testnets', 'osmosistestnet'), { recursive: true }); mkdirSync(join(cr, '_IBC'), { recursive: true });
  writeFileSync(join(cr, 'osmosis', 'chain.json'), JSON.stringify({ chain_id: 'osmosis-1', pretty_name: 'Osmosis', network_type: 'mainnet', apis: { rest: [{ address: 'https://lcd.osmo' }] } }));
  writeFileSync(join(cr, 'testnets', 'osmosistestnet', 'chain.json'), JSON.stringify({ chain_id: 'osmo-test-5', network_type: 'testnet' }));
  return { el: join(dir, 'el'), cr };
}

test('daily job: reads both registries, skips deprecated chains, merges with yesterday, records changes, passes its own check', async () => {
  const { el, cr } = writeRegistries();
  const evm = readEvmRegistry(el);
  const cosmos = readCosmosRegistry(cr);
  assert.deepEqual(evm.map((c) => c.id).sort((a, b) => a - b), [9, 61, 8453]);
  assert.deepEqual(cosmos.map((c) => c.id).sort(), ['osmo-test-5', 'osmosis-1']);
  const fetchImpl = fakeFetch({ evm: { 'https://rpc.a': evmNode({ modern: false }), 'https://rpc.b': evmNode({ chainId: 61 }) }, rest: { 'https://lcd.osmo': cosmosRest() } });

  const day1 = await runScan({ evm, cosmos, fetchImpl, now: NOW - 86400_000, concurrency: 2 });
  assert.equal(day1.chains.length, 4, 'the deprecated chain is not scanned');
  assert.equal(day1.changes.length, 0, 'the first run lists no "new" chains');
  assert.ok(checkStore(day1));
  assert.ok(day1.chains.every((c) => (c.rpcs ?? c.rest).length <= 2), 'two endpoints kept per chain');
  assert.deepEqual(day1.counts, { total: 4, evm: 2, cosmos: 2, mainnet: 3, live: 3, stalled: 0, unreachable: 1 });

  // day 2: Base gets the new header fields; a chain is added to the registry
  const evm2 = [...evm, fromEvmRegistry({ name: 'Brand New', chainId: 4242, rpc: ['https://rpc.new'] })];
  const fetch2 = fakeFetch({ evm: { 'https://rpc.a': evmNode(), 'https://rpc.b': evmNode({ chainId: 61 }), 'https://rpc.new': evmNode({ chainId: 4242 }) }, rest: { 'https://lcd.osmo': cosmosRest() } });
  const day2 = await runScan({ evm: evm2, cosmos, prev: day1, fetchImpl: fetch2, now: NOW });
  assert.ok(checkStore(day2));
  const kinds = day2.changes.map((c) => `${c.key} ${c.kind}${c.detail ? ` ${c.detail}` : ''}`).sort();
  assert.deepEqual(kinds, [
    'eip155:4242 new',
    'eip155:8453 contract multicall3',
    'eip155:8453 feature cancun', 'eip155:8453 feature eip1559', 'eip155:8453 feature finalized',
    'eip155:8453 feature prague', 'eip155:8453 feature push0', 'eip155:8453 feature shanghai',
  ]);
  const base = day2.chains.find((c) => c.key === 'eip155:8453');
  assert.equal(base.firstSeen, '2026-12-15');
  assert.equal(base.lastSeen, '2026-12-16');
  const tn = day2.chains.find((c) => c.key === 'cosmos:osmo-test-5');
  assert.equal(tn.scan.ok, false);
  assert.equal(tn.lastSeen, null);
});

test('the published file check refuses wrong shapes', () => {
  const good = { version: 1, scannedAt: '2026-12-16T00:00:00Z', chains: [{ key: 'eip155:1', family: 'evm', name: 'Ethereum', symbol: 'ETH', testnet: false, explorer: null, info: null, lastSeen: null, scan: { ok: false, error: 'timeout' } }], changes: [] };
  assert.ok(checkStore(good));
  const bad = (mut) => { const s = structuredClone(good); mut(s); return s; };
  assert.throws(() => checkStore(bad((s) => { s.version = 2; })), /version/);
  assert.throws(() => checkStore(bad((s) => { s.chains[0].key = 'x:1'; })), /key/);
  assert.throws(() => checkStore(bad((s) => { s.chains.push(structuredClone(s.chains[0])); })), /key/);
  assert.throws(() => checkStore(bad((s) => { s.chains[0].explorer = 'javascript:alert(1)'; })), /url/);
  assert.throws(() => checkStore(bad((s) => { s.chains[0].name = 'x'.repeat(200); })), /fields/);
  assert.throws(() => checkStore(bad((s) => { s.chains[0].rpcs = ['http://insecure.org']; })), /rpcs/);
  assert.throws(() => checkStore(bad((s) => { s.changes.push({ key: 'eip155:2', kind: 'new', date: '2026-12-16' }); })), /change/);
  assert.deepEqual(summary(good.chains), { total: 1, evm: 1, cosmos: 0, mainnet: 1, live: 0, stalled: 0, unreachable: 1 });
});

test('the page has every word in each of Neuro\'s languages, and a name for every capability', () => {
  const keys = (o) => Object.keys(o).sort();
  assert.deepEqual(keys(UI), keys(LANGS));
  for (const [l, u] of Object.entries(UI)) {
    assert.deepEqual(keys(u), keys(UI.en), l);
    assert.deepEqual(keys(u.kind), keys(UI.en.kind), l);
    assert.deepEqual(keys(u.sev), keys(UI.en.sev), l);
    for (const v of Object.values(u.sev)) assert.ok(v.trim(), `${l}.sev`);
    for (const [k, v] of Object.entries(u)) if (typeof v === 'string') assert.ok(v.trim(), `${l}.${k}`);
  }
  const caps = new Set([...capabilities({ family: 'evm', parent: { id: 1 }, scan: { ok: true, features: Object.fromEntries(['eip1559', 'shanghai', 'cancun', 'prague', 'push0', 'finalized', 'archive'].map((f) => [f, true])), contracts: Object.fromEntries(Object.keys(KNOWN_CONTRACTS).map((k) => [k, true])) } }),
    ...capabilities({ family: 'cosmos', registry: { cosmwasm: true, evm: true, ibc: '8' }, scan: { ok: true, modules: ['interchainaccounts', 'tokenfactory', 'authz', 'feegrant', 'group', 'nft', 'gov', 'staking', 'circuit'] } })]);
  for (const c of caps) assert.ok(CAP[c], c);
});
