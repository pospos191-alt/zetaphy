// Neuro Chain Security: version parsing, OSV lookup (against a stand-in OSV, no network), severity, fixes, visible
// risks, what the public file keeps, and the daily job with security.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cmpVersion, evmClient, packagesOf, osvQuery, osvDetails, matchAdvisories, cvss3, severityOf, fixAbove,
  exposureOf, chainRisks, securityOf, securityAll, securityLive, levelOf, OSV_API,
} from '../src/chainsec.js';
import { goDeps, nakamoto, scanCosmos, scanEvm, checkStore } from '../src/chainscan.js';
import { runScan } from '../scripts/build-chains.js';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const T = Math.floor(NOW / 1000);
const hex = (n) => `0x${n.toString(16)}`;

// A stand-in OSV with two records for the same Cosmos SDK problem (GO- without severity, GHSA- with it), one
// CometBFT advisory rated only by CVSS, and one go-ethereum advisory.
const VULNS = {
  'GO-2025-0001': { id: 'GO-2025-0001', aliases: ['GHSA-aaaa-bbbb-cccc', 'CVE-2025-1111'], summary: 'Chain halt in x/bank', affected: [{ package: { ecosystem: 'Go', name: 'github.com/cosmos/cosmos-sdk' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '0.47.15' }, { introduced: '0.50.0' }, { fixed: '0.50.11' }] }] }] },
  'GHSA-aaaa-bbbb-cccc': { id: 'GHSA-aaaa-bbbb-cccc', aliases: ['GO-2025-0001', 'CVE-2025-1111'], summary: 'Chain halt in x/bank', database_specific: { severity: 'HIGH' }, affected: [{ package: { ecosystem: 'Go', name: 'github.com/cosmos/cosmos-sdk' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0.50.0' }, { fixed: '0.50.11' }] }] }] },
  'GHSA-cmet-0000-0001': { id: 'GHSA-cmet-0000-0001', summary: 'Peer can crash a node', severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:L' }], affected: [{ package: { ecosystem: 'Go', name: 'github.com/cometbft/cometbft' }, ranges: [{ events: [{ introduced: '0.38.0' }, { fixed: '0.38.15' }] }] }] },
  'GHSA-geth-0000-0001': { id: 'GHSA-geth-0000-0001', summary: 'DoS via p2p', database_specific: { severity: 'MODERATE' }, affected: [{ package: { ecosystem: 'Go', name: 'github.com/ethereum/go-ethereum' }, ranges: [{ events: [{ introduced: '0' }, { fixed: '1.14.13' }] }] }] },
};
const AFFECTS = (name, version) => {
  const lt = (a, b) => cmpVersion(a, b) === -1;
  if (name === 'github.com/cosmos/cosmos-sdk' && !lt(version, '0.50.0') && lt(version, '0.50.11')) return ['GO-2025-0001', 'GHSA-aaaa-bbbb-cccc'];
  if (name === 'github.com/cometbft/cometbft' && !lt(version, '0.38.0') && lt(version, '0.38.15')) return ['GHSA-cmet-0000-0001'];
  if (name === 'github.com/ethereum/go-ethereum' && lt(version, '1.14.13')) return ['GHSA-geth-0000-0001'];
  return [];
};

function osvFetch({ down = false } = {}) {
  const log = [];
  const f = async (url, init = {}) => {
    log.push(`${init.method ?? 'GET'} ${url}`);
    if (!url.startsWith(OSV_API)) throw new TypeError('fetch failed');
    if (down) return { ok: false, status: 503, json: async () => ({}) };
    if (url.endsWith('/querybatch')) {
      const { queries } = JSON.parse(init.body);
      for (const q of queries) assert.ok(!q.version.startsWith('v'), 'Go versions go to OSV without the v');
      return { ok: true, json: async () => ({ results: queries.map((q) => ({ vulns: AFFECTS(q.package.name, q.version).map((id) => ({ id })) })) }) };
    }
    const id = decodeURIComponent(url.split('/vulns/')[1]);
    return VULNS[id] ? { ok: true, json: async () => VULNS[id] } : { ok: false, status: 404, json: async () => ({}) };
  };
  f.log = log;
  return f;
}

test('versions compare like semver; a v prefix is ignored; pre-releases come first', () => {
  assert.equal(cmpVersion('v0.50.10', '0.50.11'), -1);
  assert.equal(cmpVersion('1.14.13', 'v1.14.13'), 0);
  assert.equal(cmpVersion('0.50.0-rc.1', '0.50.0'), -1);
  assert.equal(cmpVersion('2.0', '1.99.99'), 1);
  assert.equal(cmpVersion('abc', '1.0.0'), null);
  assert.equal(fixAbove(['0.47.15', '0.50.11'], '0.50.9'), '0.50.11');
  assert.equal(fixAbove(['0.47.15'], '0.50.9'), null);
});

test('EVM client names: go-ethereum only where go-ethereum runs; BNB Chain and Bor map to their own code; others are shown', () => {
  assert.deepEqual(evmClient('Geth/v1.14.11-stable-f3c696fa/linux-amd64/go1.23.2', 1), { name: 'geth', v: '1.14.11', p: 'github.com/ethereum/go-ethereum' });
  assert.deepEqual(evmClient('Geth/v1.101411.2-stable/linux-amd64/go1.22', 10), { name: 'geth', v: '1.101411.2', f: true }, 'op-geth reuses the name');
  assert.deepEqual(evmClient('Geth/v1.4.15-6e6a5f1d/linux-amd64/go1.21', 56), { name: 'bsc', v: '1.4.15', p: 'github.com/bnb-chain/bsc' });
  assert.deepEqual(evmClient('bor/v1.5.3/linux-amd64/go1.22.1', 137), { name: 'bor', v: '1.5.3', p: 'github.com/maticnetwork/bor' });
  assert.deepEqual(evmClient('Nethermind/v1.29.1+4c3a4b8/linux-x64/dotnet8.0.10', 100), { name: 'nethermind', v: '1.29.1' });
  assert.equal(evmClient('no version here', 1), null);
});

test('Cosmos build_deps: watched modules only; a replaced module (no checksum) or a custom build is a modified copy', () => {
  const deps = goDeps([
    { path: 'github.com/cosmos/cosmos-sdk', version: 'v0.50.9', sum: 'h1:x' },
    { path: 'github.com/cometbft/cometbft', version: 'v0.38.12', sum: '' },
    { path: 'github.com/cosmos/ibc-go/v8', version: 'v8.5.1', sum: 'h1:y' },
    { path: 'github.com/CosmWasm/wasmd', version: 'v0.53.0-lsm', sum: 'h1:z' },
    { path: 'github.com/spf13/cobra', version: 'v1.8.1', sum: 'h1:c' },
    { path: 'github.com/cosmos/iavl', version: 'v1.2.1-0.20240725141113-7adc688cf179', sum: 'h1:p' },
  ]);
  assert.deepEqual(deps, [
    { p: 'github.com/cosmos/cosmos-sdk', v: 'v0.50.9' },
    { p: 'github.com/cometbft/cometbft', v: 'v0.38.12', f: true },
    { p: 'github.com/cosmos/ibc-go/v8', v: 'v8.5.1' },
    { p: 'github.com/CosmWasm/wasmd', v: 'v0.53.0-lsm', f: true },
    { p: 'github.com/cosmos/iavl', v: 'v1.2.1-0.20240725141113-7adc688cf179', f: true },
  ]);
});

test('Nakamoto coefficient: fewest validators past 1/3 (halt) and 2/3 (control)', () => {
  assert.deepEqual(nakamoto(['1000']), { halt: 1, control: 1, of: 1 });
  assert.deepEqual(nakamoto(['40', '30', '20', '10']), { halt: 1, control: 2, of: 4 });
  assert.deepEqual(nakamoto(Array(10).fill('10')), { halt: 4, control: 7, of: 10 });
  assert.equal(nakamoto([]), null);
  assert.equal(nakamoto(['x', '0']), null);
});

test('CVSS v3 base score and the severity of an OSV record', () => {
  assert.equal(cvss3('CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H'), 9.8);
  assert.equal(cvss3('CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:L'), 5.3);
  assert.equal(cvss3('CVSS:3.0/AV:N/AC:L/PR:L/UI:N/S:C/C:L/I:L/A:N'), 6.4);
  assert.equal(cvss3('CVSS:4.0/AV:N'), null);
  assert.equal(severityOf({ database_specific: { severity: 'CRITICAL' } }), 'high');
  assert.equal(severityOf({ database_specific: { severity: 'MODERATE' } }), 'medium');
  assert.equal(severityOf({ severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:L' }] }), 'medium');
  assert.equal(severityOf({}), 'unrated');
});

test('OSV lookup: one batch, details fetched once, GO- and GHSA- records of one problem merged, the fix on this line', async () => {
  const fetchImpl = osvFetch();
  const pkgs = [
    { eco: 'Go', name: 'github.com/cosmos/cosmos-sdk', v: 'v0.50.9' },
    { eco: 'Go', name: 'github.com/cometbft/cometbft', v: 'v0.38.12' },
    { eco: 'Go', name: 'github.com/cometbft/cometbft', v: 'v0.38.12' },
    { eco: 'Go', name: 'github.com/cosmos/ibc-go/v8', v: 'v8.5.1' },
    { eco: 'Go', name: 'github.com/cosmos/cosmos-sdk', v: 'v0.50.1-fork', f: true },
    { eco: null, name: 'nethermind', v: '1.29.1' },
  ];
  const hits = await osvQuery(pkgs, { fetchImpl });
  assert.equal(fetchImpl.log.filter((x) => x.startsWith('POST')).length, 1);
  assert.equal(hits.size, 3, 'duplicates, modified copies and packages OSV has no ecosystem for are not asked');
  const details = await osvDetails([...hits.values()].flat(), { fetchImpl });
  const { findings, advisories } = matchAdvisories(pkgs, hits, details);
  assert.deepEqual(findings, [
    { k: 'vuln', id: 'GHSA-aaaa-bbbb-cccc', sev: 'high', pkg: 'github.com/cosmos/cosmos-sdk', v: 'v0.50.9', fix: '0.50.11' },
    { k: 'vuln', id: 'GHSA-cmet-0000-0001', sev: 'medium', pkg: 'github.com/cometbft/cometbft', v: 'v0.38.12', fix: '0.38.15' },
  ]);
  assert.deepEqual(advisories['GHSA-aaaa-bbbb-cccc'], { s: 'Chain halt in x/bank', sev: 'high', cve: 'CVE-2025-1111', aliases: ['GO-2025-0001', 'CVE-2025-1111'] });
});

test('visible risks: risky RPC namespaces, node-held accounts, few validators, stalled', () => {
  const evm = { family: 'evm', id: 5, scan: { ok: true, live: 'live', rpcModules: ['eth', 'net', 'web3', 'admin', 'debug', 'txpool'], accounts: 2 } };
  assert.deepEqual(exposureOf(evm), [
    { k: 'rpc', id: 'admin', sev: 'high' }, { k: 'rpc', id: 'debug', sev: 'medium' }, { k: 'rpc', id: 'txpool', sev: 'low' },
    { k: 'accounts', id: '2', sev: 'high' },
  ]);
  assert.deepEqual(exposureOf({ family: 'evm', scan: { ok: true, rpcModules: ['eth', 'net'], accounts: 0 } }), []);
  assert.deepEqual(chainRisks({ family: 'cosmos', scan: { ok: true, live: 'stalled', nakamoto: { halt: 1, control: 1, of: 1 } } }), [
    { k: 'nakamoto', id: '1/1', sev: 'high' }, { k: 'stalled', id: 'stalled', sev: 'medium' },
  ]);
  assert.equal(chainRisks({ family: 'cosmos', scan: { ok: true, live: 'live', nakamoto: { halt: 3, control: 9, of: 60 } } })[0].sev, 'medium');
  assert.equal(chainRisks({ family: 'cosmos', scan: { ok: true, live: 'live', nakamoto: { halt: 8, control: 30, of: 150 } } })[0].sev, 'low');
  assert.equal(levelOf([]), 'none');
  assert.equal(levelOf([{ sev: 'low' }, { sev: 'medium' }]), 'medium');
});

test('the public record of another chain keeps versions, advisories and chain-wide risks, not its endpoint\'s exposure', () => {
  const rec = { family: 'evm', id: 1, scan: { ok: true, live: 'live', client: 'Geth/v1.14.11-stable/linux', rpcModules: ['admin'], accounts: 1 } };
  const vulns = [{ k: 'vuln', id: 'GHSA-geth-0000-0001', sev: 'medium', pkg: 'github.com/ethereum/go-ethereum', v: '1.14.11', fix: '1.14.13' }];
  const pub = securityOf(rec, vulns, { publish: true, own: false });
  assert.deepEqual(pub.findings.map((f) => f.k), ['vuln']);
  assert.equal(pub.level, 'medium');
  assert.deepEqual(pub.versions, [{ pkg: 'github.com/ethereum/go-ethereum', v: '1.14.11' }]);
  const ours = securityOf(rec, vulns, { publish: true, own: true });
  assert.deepEqual(ours.findings.map((f) => `${f.k}:${f.sev}`), ['rpc:high', 'accounts:high', 'vuln:medium']);
  const live = securityOf(rec, null);
  assert.equal(live.lookup, false, 'no lookup = said so, not "nothing found"');
  assert.equal(live.level, 'high');
});

test('live lookup for one chain; OSV down = versions shown, lookup marked as not done', async () => {
  const rec = { family: 'cosmos', id: 'x-1', scan: { ok: true, live: 'live', deps: [{ p: 'github.com/cosmos/cosmos-sdk', v: 'v0.50.9' }] } };
  const ok = await securityLive(rec, { fetchImpl: osvFetch() });
  assert.equal(ok.level, 'high');
  assert.equal(ok.findings[0].id, 'GHSA-aaaa-bbbb-cccc');
  assert.ok(ok.advisories['GHSA-aaaa-bbbb-cccc']);
  const down = await securityLive(rec, { fetchImpl: osvFetch({ down: true }) });
  assert.equal(down.lookup, false);
  assert.deepEqual(down.versions, [{ pkg: 'github.com/cosmos/cosmos-sdk', v: 'v0.50.9' }]);
  assert.deepEqual(packagesOf({ family: 'cosmos', scan: { ok: true, sdk: 'v0.47.5' } }), [{ eco: 'Go', name: 'github.com/cosmos/cosmos-sdk', v: 'v0.47.5', from: 'cosmos/cosmos-sdk' }]);
  assert.deepEqual(packagesOf({ family: 'cosmos', scan: { ok: false } }), []);
});

// A Cosmos node that reports its build_deps and its whole bonded set; an EVM node with admin_ open.
function nodes() {
  const header = (h) => ({ block: { header: { chain_id: 'hub-1', height: String(h), time: new Date((T - 3 - (2000 - h) * 6) * 1000).toISOString() }, data: { txs: [] } } });
  const rest = (path) => {
    if (path.endsWith('/blocks/latest')) return header(2000);
    const m = path.match(/\/blocks\/(\d+)$/); if (m) return header(Number(m[1]));
    if (path.endsWith('/node_info')) {
      return { default_node_info: { version: '0.38.12' }, application_version: { name: 'hub', version: '21.0.0', cosmos_sdk_version: 'v0.50.9', build_deps: [
        { path: 'github.com/cosmos/cosmos-sdk', version: 'v0.50.9', sum: 'h1:a' }, { path: 'github.com/cometbft/cometbft', version: 'v0.38.12', sum: 'h1:b' }, { path: 'golang.org/x/net', version: 'v0.30.0', sum: 'h1:c' },
      ] } };
    }
    if (path.startsWith('/cosmos/staking/v1beta1/validators')) return { validators: [{ tokens: '500' }, { tokens: '300' }, { tokens: '200' }], pagination: { total: '3' } };
    if (path.includes('/module_versions')) return { module_versions: [{ name: 'bank' }] };
    return null;
  };
  const evm = ({ method }) => {
    const block = { number: hex(900), timestamp: hex(T - 1), transactions: [] };
    return {
      eth_chainId: hex(3659), eth_getBlockByNumber: block, eth_gasPrice: '0x1', eth_call: '0x', eth_getBalance: '0x0', eth_getCode: '0x',
      web3_clientVersion: 'zetaphyd/v1.2.0/linux', rpc_modules: { eth: '1.0', admin: '1.0' }, eth_accounts: [],
    }[method];
  };
  const evm2 = ({ method }) => (method === 'eth_chainId' ? hex(1) : method === 'web3_clientVersion' ? 'Geth/v1.14.11-stable/linux-amd64/go1.23' : method === 'rpc_modules' ? { eth: '1.0', debug: '1.0' } : evm({ method }));
  const osv = osvFetch();
  const f = async (url, init = {}) => {
    if (url.startsWith(OSV_API)) return osv(url, init);
    if (init.method === 'POST') {
      const fn = url === 'https://rpc.zeta' ? evm : url === 'https://rpc.eth' ? evm2 : null;
      if (!fn) throw new TypeError('fetch failed');
      const b = JSON.parse(init.body);
      const r = fn(b);
      return { ok: true, json: async () => (r === undefined ? { id: 1, error: { message: 'no' } } : { id: 1, result: r }) };
    }
    if (new URL(url).hostname === 'lcd.hub') { const a = rest(new URL(url).pathname); return a ? { ok: true, json: async () => a } : { ok: false, status: 501 }; }
    return { ok: false, status: 404 };
  };
  return f;
}

test('scans read the node\'s versions, namespaces and validator set', async () => {
  const fetchImpl = nodes();
  const c = await scanCosmos({ id: 'hub-1', rest: ['https://lcd.hub'] }, { fetchImpl, now: NOW });
  assert.equal(c.consensus, '0.38.12');
  assert.deepEqual(c.deps, [{ p: 'github.com/cosmos/cosmos-sdk', v: 'v0.50.9' }, { p: 'github.com/cometbft/cometbft', v: 'v0.38.12' }]);
  assert.deepEqual(c.nakamoto, { halt: 1, control: 2, of: 3 });
  assert.equal(c.validators, 3);
  const e = await scanEvm({ id: 3659, rpcs: ['https://rpc.zeta'] }, { fetchImpl, now: NOW });
  assert.equal(e.client, 'zetaphyd/v1.2.0/linux');
  assert.deepEqual(e.rpcModules, ['eth', 'admin']);
  assert.equal(e.accounts, 0);
});

test('daily job with security: advisories matched once, other chains\' exposure left out, ours kept, new high advisory listed, file passes its check', async () => {
  const fetchImpl = nodes();
  const evm = [
    { key: 'eip155:3659', family: 'evm', id: 3659, name: 'ZETAPHY', testnet: false, status: 'active', rpcs: ['https://rpc.zeta'] },
    { key: 'eip155:1', family: 'evm', id: 1, name: 'Ethereum', testnet: false, status: 'active', rpcs: ['https://rpc.eth'] },
  ];
  const cosmos = [{ key: 'cosmos:hub-1', family: 'cosmos', id: 'hub-1', name: 'Hub', testnet: false, status: 'active', rest: ['https://lcd.hub'] }];
  // yesterday OSV knew no advisory for these versions; with the lookup off, the record says it did not run
  const off = await runScan({ evm, cosmos, fetchImpl, now: NOW - 86400_000, osv: false });
  assert.ok(checkStore(off));
  assert.equal(off.chains.find((c) => c.key === 'cosmos:hub-1').sec.lookup, false);
  const empty = async (u, i) => (u.endsWith('/querybatch') ? { ok: true, json: async () => ({ results: JSON.parse(i.body).queries.map(() => ({})) }) } : fetchImpl(u, i));
  const day1 = await runScan({ evm, cosmos, fetchImpl: empty, now: NOW - 86400_000 });
  assert.ok(checkStore(day1));
  assert.deepEqual(day1.advisories, {});
  const store = await runScan({ evm, cosmos, prev: day1, fetchImpl, now: NOW });
  assert.ok(checkStore(store));
  const by = Object.fromEntries(store.chains.map((c) => [c.key, c]));
  assert.equal(by['cosmos:hub-1'].sec.level, 'high');
  assert.deepEqual(by['cosmos:hub-1'].sec.findings.map((f) => f.id), ['GHSA-aaaa-bbbb-cccc', '1/2', 'GHSA-cmet-0000-0001']);
  assert.equal(by['eip155:1'].scan.rpcModules, undefined, 'another chain\'s namespaces are not published');
  assert.deepEqual(by['eip155:1'].sec.findings.map((f) => f.id), ['GHSA-geth-0000-0001']);
  assert.deepEqual(by['eip155:3659'].scan.rpcModules, ['eth', 'admin'], 'ours are');
  assert.deepEqual(by['eip155:3659'].sec.findings, [{ k: 'rpc', id: 'admin', sev: 'high' }]);
  assert.ok(store.advisories['GHSA-aaaa-bbbb-cccc'] && store.advisories['GHSA-geth-0000-0001']);
  assert.deepEqual(store.changes.filter((c) => c.kind === 'advisory').map((c) => `${c.key} ${c.detail}`), ['cosmos:hub-1 GHSA-aaaa-bbbb-cccc']);
  // the check refuses a finding whose advisory is missing, and an unknown kind
  const broken = structuredClone(store); delete broken.advisories['GHSA-aaaa-bbbb-cccc'];
  assert.throws(() => checkStore(broken), /sec vuln/);
  const odd = structuredClone(store); odd.chains[0].sec.findings.push({ k: 'shell', id: 'x', sev: 'high' });
  assert.throws(() => checkStore(odd), /sec finding/);
  // with OSV unreachable the day still passes; no lookup = no "advisory" change
  const quiet = await runScan({ evm, cosmos, prev: store, fetchImpl: async (u, i) => (u.startsWith(OSV_API) ? { ok: false, status: 503, json: async () => ({}) } : fetchImpl(u, i)), now: NOW + 86400_000 });
  assert.ok(checkStore(quiet));
  assert.equal(quiet.chains.find((c) => c.key === 'cosmos:hub-1').sec.lookup, false);
  assert.equal(quiet.changes.filter((c) => c.kind === 'advisory' && c.date === '2026-12-17').length, 0);
});

test('securityAll asks OSV once for every chain together', async () => {
  const fetchImpl = osvFetch();
  const recs = [
    { key: 'a', family: 'cosmos', scan: { ok: true, deps: [{ p: 'github.com/cosmos/cosmos-sdk', v: 'v0.50.9' }] } },
    { key: 'b', family: 'cosmos', scan: { ok: true, deps: [{ p: 'github.com/cosmos/cosmos-sdk', v: 'v0.50.9' }] } },
  ];
  const { sec, lookup } = await securityAll(recs, { fetchImpl });
  assert.equal(lookup, true);
  assert.equal(fetchImpl.log.filter((x) => x.startsWith('POST')).length, 1);
  assert.equal(sec.get('b').level, 'high');
});
