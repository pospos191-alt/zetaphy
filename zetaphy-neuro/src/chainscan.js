// Neuro Chain Scanner: what each blockchain can do and what data it has, read from the chain itself.
//
// Which chains: every chain in the two public registries new chains add themselves to (ethereum-lists/chains for
// EVM chains, cosmos/chain-registry for Cosmos chains), read again every day, so a chain registered yesterday is
// scanned today. A chain that is in no registry can still be scanned by its RPC URL (scanRpcUrl).
//
// How: read-only calls to the chain's own public endpoints, the same in the browser (web/chains.js) and in the daily
// job (scripts/build-chains.js). Nothing is signed or sent: the EVM side allows only the read methods in EVM_READ,
// the Cosmos side only GETs. A value the chain did not give is left out (null), never guessed.
//
// Works in Node 20+ and browsers: fetch is injected (opts.fetchImpl) so the tests run without a network.

import { checkSecurity, checkAdvisories } from './chainsec.js';

export const SCAN_VERSION = 1;

// Contracts many apps expect at the same address on every EVM chain. Present = the chain has code there.
export const KNOWN_CONTRACTS = {
  multicall3: '0xcA11bde05977b3631167028862bE2a173976CA11',
  permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
  create2: '0x4e59b44847b379578588920cA78FbF26c0B4956C',
  safe: '0x41675C099F32341bf84BFc5382aF534df5C7461a', // Safe 1.4.1 singleton
  entryPoint: '0x0000000071727De22E5E9d8BAf0edAc6f37da032', // ERC-4337 EntryPoint v0.7
};

// The EVM features read from the block header / one eth_call, in the order the UI lists them.
export const EVM_FEATURES = ['eip1559', 'shanghai', 'cancun', 'prague', 'push0', 'finalized', 'archive'];
// Cosmos modules worth naming (module_versions lists everything; these are shown as capabilities).
export const COSMOS_MODULES = ['wasm', 'evm', 'ibc', 'transfer', 'interchainaccounts', 'gov', 'staking', 'distribution',
  'authz', 'feegrant', 'group', 'nft', 'tokenfactory', 'ica', 'icq', 'packetfowardmiddleware', 'ratelimit', 'consumer',
  'provider', 'circuit', 'protocolpool', 'erc20', 'feemarket', 'precisebank'];

// web3_clientVersion / rpc_modules / eth_accounts only describe the node (which software, which namespaces it
// serves, whether it holds keys): read-only, used by the security part (src/chainsec.js).
export const EVM_READ = new Set(['eth_chainId', 'eth_blockNumber', 'eth_getBlockByNumber', 'eth_gasPrice', 'eth_call', 'eth_getCode',
  'eth_getBalance', 'web3_clientVersion', 'rpc_modules', 'eth_accounts']);
const ZERO = '0x0000000000000000000000000000000000000000';
const STALL_SECONDS = 3600; // no block for an hour = stalled
const MAX_VALIDATORS = 500; // a bigger bonded set is counted, not listed

// Go modules of a Cosmos node (node_info build_deps) that published advisories are about. Everything else is left
// out of the public file (the full list is checked only for ZETAPHY's own nodes, scripts/zetaphy-selfscan.js).
export const WATCHED_GO = /^github\.com\/(cosmos\/(cosmos-sdk|ibc-go(\/v\d+)?|iavl|evm|ibc-apps\/middleware\/packet-forward-middleware(\/v\d+)?)|cometbft\/cometbft|tendermint\/tendermint|CosmWasm\/(wasmd|wasmvm(\/v\d+)?)|evmos\/(evmos(\/v\d+)?|ethermint|os)|ethereum\/go-ethereum|strangelove-ventures\/packet-forward-middleware(\/v\d+)?)$/;

/**
 * build_deps entries -> [{p: path, v: version, f?: true}]. f = a modified copy: Go records no checksum for a
 * module that a `replace` swapped for a fork or a local folder, and a version with a custom suffix or a commit
 * pseudo-version is a custom build. Advisories cannot be matched to those.
 */
export function goDeps(list, only = WATCHED_GO) {
  const out = [];
  for (const d of list) {
    const p = typeof d?.path === 'string' ? d.path : '';
    const v = typeof d?.version === 'string' ? d.version : '';
    if (!p || !v || p.length > 120 || v.length > 64 || (only && !only.test(p))) continue;
    const custom = !/^v\d+\.\d+\.\d+(-(rc|alpha|beta)\.?\d*)?(\+incompatible)?$/.test(v);
    out.push({ p, v, ...(!d.sum || custom ? { f: true } : {}) });
  }
  return out;
}
const watchedDeps = (list) => goDeps(list).slice(0, 20);

/** Fewest validators whose voting power passes 1/3 (can halt) and 2/3 (can control). */
export function nakamoto(tokens) {
  const t = tokens.map((x) => { try { return BigInt(String(x ?? '0').split('.')[0]); } catch { return 0n; } }).filter((x) => x > 0n).sort((a, b) => (b > a ? 1 : b < a ? -1 : 0));
  const sum = t.reduce((a, b) => a + b, 0n);
  if (!t.length || sum === 0n) return null;
  const need = (num, den) => { let acc = 0n; for (let i = 0; i < t.length; i++) { acc += t[i]; if (acc * den > sum * num) return i + 1; } return t.length; };
  return { halt: need(1n, 3n), control: need(2n, 3n), of: t.length };
}

const hex = (n) => `0x${Number(n).toString(16)}`;
const num = (h) => (h == null ? null : Number(BigInt(h)));
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const short = (e) => String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 120);

/** A registry RPC URL we can use as is: https, no API-key placeholder, no credentials, not a private host. */
export function usableUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s || s.length > 300 || s.includes('${') || /[\s"'<>`]/.test(s)) return false;
  let u;
  try { u = new URL(s); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const h = u.hostname;
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(':')) return false; // raw IPs (often private, never verifiable)
  return true;
}

const host = (url) => { try { return new URL(url).hostname; } catch { return ''; } };
const firstHttps = (list) => (Array.isArray(list) ? list.map((x) => (typeof x === 'string' ? x : x?.url)).find((u) => usableUrl(u)) ?? null : null);
const text = (s, max = 80) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, '').trim().slice(0, max);
const TESTNET = /\b(test|testnet|sepolia|goerli|holesky|hoodi|devnet|fuji|mumbai|amoy|chiado|alfajores|signet|staging|demo)\b/i;

/** One ethereum-lists/chains entry (_data/chains/eip155-*.json, or one item of chainid.network/chains.json). */
export function fromEvmRegistry(e) {
  if (!isObj(e) || !Number.isSafeInteger(e.chainId) || e.chainId <= 0) return null;
  const name = text(e.name);
  if (!name) return null;
  const status = ['active', 'incubating', 'deprecated'].includes(e.status) ? e.status : 'active';
  return {
    key: `eip155:${e.chainId}`,
    family: 'evm',
    id: e.chainId,
    name,
    symbol: text(e.nativeCurrency?.symbol, 16) || null,
    decimals: Number.isInteger(e.nativeCurrency?.decimals) ? e.nativeCurrency.decimals : null,
    testnet: TESTNET.test(`${e.name} ${e.title ?? ''} ${e.chain ?? ''}`) || (Array.isArray(e.faucets) && e.faucets.length > 0),
    status,
    parent: isObj(e.parent) && /^eip155-\d+$/.test(String(e.parent.chain)) ? { type: text(e.parent.type, 8) || 'L2', id: Number(String(e.parent.chain).slice(7)) } : null,
    explorer: firstHttps(e.explorers),
    info: usableUrl(e.infoURL) ? e.infoURL : null,
    rpcs: [...new Set((Array.isArray(e.rpc) ? e.rpc : []).filter(usableUrl))].slice(0, 4),
  };
}

/** One cosmos/chain-registry chain.json (mainnets at the root, testnets under testnets/). */
export function fromCosmosRegistry(c) {
  if (!isObj(c) || typeof c.chain_id !== 'string' || !/^[\w.-]{1,64}$/.test(c.chain_id)) return null;
  if (c.chain_type && c.chain_type !== 'cosmos') return null; // the registry also lists non-Cosmos chains
  const cb = isObj(c.codebase) ? c.codebase : {};
  const apis = isObj(c.apis) ? c.apis : {};
  const status = ['live', 'upcoming', 'killed'].includes(c.status) ? c.status : 'live';
  return {
    key: `cosmos:${c.chain_id}`,
    family: 'cosmos',
    id: c.chain_id,
    name: text(c.pretty_name || c.chain_name) || c.chain_id,
    symbol: text(c.staking?.staking_tokens?.[0]?.denom, 24) || null,
    testnet: c.network_type ? c.network_type !== 'mainnet' : TESTNET.test(c.chain_id),
    status: status === 'live' ? 'active' : status === 'killed' ? 'deprecated' : 'incubating',
    parent: null,
    explorer: firstHttps(c.explorers),
    info: usableUrl(c.website) ? c.website : null,
    rest: [...new Set((Array.isArray(apis.rest) ? apis.rest : []).map((a) => a?.address).filter(usableUrl).map((u) => u.replace(/\/+$/, '')))].slice(0, 4),
    registry: {
      sdk: text(cb.sdk?.version ?? cb.cosmos_sdk_version, 24) || null,
      consensus: text(cb.consensus?.type ?? (cb.tendermint_version ? 'tendermint' : ''), 16) || null,
      cosmwasm: Boolean(cb.cosmwasm?.enabled ?? cb.cosmwasm_enabled ?? false),
      ibc: text(cb.ibc?.version ?? cb.ibc_go_version, 16) || null,
      evm: Array.isArray(apis['evm-http-jsonrpc']) && apis['evm-http-jsonrpc'].length > 0,
      bech32: text(c.bech32_prefix, 16) || null,
    },
  };
}

class ScanError extends Error {}

async function withTimeout(fetchImpl, url, init, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: ctrl.signal });
  } catch (e) {
    throw new ScanError(e?.name === 'AbortError' ? 'timeout' : short(e));
  } finally {
    clearTimeout(timer);
  }
}

/** One read-only JSON-RPC call. */
export async function rpcCall(url, method, params = [], { fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) {
  if (!EVM_READ.has(method)) throw new ScanError(`method not allowed: ${method}`);
  const res = await withTimeout(fetchImpl, url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }, timeoutMs);
  if (!res.ok) throw new ScanError(`HTTP ${res.status}`);
  let body;
  try { body = await res.json(); } catch { throw new ScanError('not JSON'); }
  if (body?.error) throw new ScanError(short(body.error.message ?? 'rpc error'));
  if (!body || !('result' in body)) throw new ScanError('no result');
  return body.result;
}

async function getJson(url, { fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) {
  const res = await withTimeout(fetchImpl, url, { headers: { accept: 'application/json' } }, timeoutMs);
  if (!res.ok) throw new ScanError(`HTTP ${res.status}`);
  try { return await res.json(); } catch { throw new ScanError('not JSON'); }
}

// A call whose failure means "no" (feature absent), and whose network failure means "unknown".
async function yesNo(fn) {
  try { return (await fn()) ? true : false; } catch (e) { return /timeout|HTTP 5|HTTP 429|fetch|network/i.test(e.message) ? null : false; }
}
const settle = async (fn) => { try { return await fn(); } catch { return null; } };

function liveness(ts, nowSec) {
  if (!Number.isFinite(ts)) return null;
  return nowSec - ts > STALL_SECONDS ? 'stalled' : 'live';
}
const iso = (sec) => (Number.isFinite(sec) ? new Date(sec * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z') : null);
const round = (x, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);

/**
 * Scan an EVM chain: the first of its RPCs that answers with the right chain id is used.
 * @returns {{ok:true, rpc, height, time, live, blockTime, txs, gasGwei, features, contracts}|{ok:false, error}}
 */
export async function scanEvm(chain, opts = {}) {
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  let lastErr = 'no usable RPC in the registry';
  for (const url of chain.rpcs ?? []) {
    const call = (m, p) => rpcCall(url, m, p, opts);
    try {
      const cid = num(await call('eth_chainId'));
      if (chain.id != null && cid !== chain.id) { lastErr = `wrong chain id ${cid}`; continue; }
      const latest = await call('eth_getBlockByNumber', ['latest', false]);
      if (!isObj(latest)) throw new ScanError('no latest block');
      const height = num(latest.number);
      const ts = num(latest.timestamp);
      const back = Math.min(100, height);
      const old = back > 0 ? await settle(() => call('eth_getBlockByNumber', [hex(height - back), false])) : null;
      const blockTime = isObj(old) ? round((ts - num(old.timestamp)) / back) : null;
      const gas = await settle(() => call('eth_gasPrice'));
      const features = {
        eip1559: latest.baseFeePerGas != null,
        shanghai: latest.withdrawalsRoot != null,
        cancun: latest.excessBlobGas != null || latest.blobGasUsed != null,
        prague: latest.requestsHash != null,
        // PUSH0 (0x5f) as creation code: PUSH0 PUSH0 RETURN. A node without Shanghai's opcode rejects it.
        push0: await yesNo(() => call('eth_call', [{ data: '0x5f5ff3' }, 'latest']).then(() => true)),
        finalized: await yesNo(() => call('eth_getBlockByNumber', ['finalized', false]).then(isObj)),
        // Old state answered = an archive node behind this RPC (not a property of the chain, but of what it serves).
        archive: height > 1000 ? await yesNo(() => call('eth_getBalance', [ZERO, '0x1']).then(() => true)) : null,
      };
      const contracts = {};
      for (const [k, addr] of Object.entries(KNOWN_CONTRACTS)) {
        contracts[k] = await settle(async () => { const c = await call('eth_getCode', [addr, 'latest']); return typeof c === 'string' && c.length > 2; });
      }
      // what the node says about itself (left out when it does not answer)
      const clientRaw = await settle(() => call('web3_clientVersion'));
      const mods = await settle(() => call('rpc_modules'));
      const accts = await settle(() => call('eth_accounts'));
      return {
        ok: true,
        rpc: host(url),
        id: cid,
        height,
        time: iso(ts),
        live: liveness(ts, now),
        blockTime,
        txs: Array.isArray(latest.transactions) ? latest.transactions.length : null,
        gasGwei: gas != null ? round(num(gas) / 1e9, 4) : null,
        features,
        contracts,
        client: typeof clientRaw === 'string' ? text(clientRaw, 100) || null : null,
        rpcModules: isObj(mods) ? Object.keys(mods).map((m) => text(m, 24)).filter((m) => /^[a-z0-9_]+$/i.test(m)).slice(0, 30) : null,
        accounts: Array.isArray(accts) ? accts.length : null,
      };
    } catch (e) {
      lastErr = short(e);
    }
  }
  return { ok: false, error: lastErr };
}

/** Scan a Cosmos chain through its REST (LCD) endpoints. */
export async function scanCosmos(chain, opts = {}) {
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  let lastErr = 'no usable REST endpoint in the registry';
  for (const base of chain.rest ?? []) {
    const get = (path) => getJson(`${base}${path}`, opts);
    try {
      const latest = await get('/cosmos/base/tendermint/v1beta1/blocks/latest');
      const header = latest?.block?.header ?? latest?.sdk_block?.header;
      if (!isObj(header)) throw new ScanError('no latest block');
      if (chain.id && header.chain_id !== chain.id) { lastErr = `wrong chain id ${text(header.chain_id, 40)}`; continue; }
      const height = Number(header.height);
      const ts = Math.floor(Date.parse(header.time) / 1000);
      const back = Math.min(100, height - 1);
      const old = back > 0 ? await settle(() => get(`/cosmos/base/tendermint/v1beta1/blocks/${height - back}`)) : null;
      const oldTs = Date.parse((old?.block?.header ?? old?.sdk_block?.header)?.time ?? '') / 1000;
      const info = await settle(() => get('/cosmos/base/tendermint/v1beta1/node_info'));
      const mods = await settle(() => get('/cosmos/upgrade/v1beta1/module_versions'));
      const vals = await settle(() => get(`/cosmos/staking/v1beta1/validators?status=BOND_STATUS_BONDED&pagination.limit=${MAX_VALIDATORS}&pagination.count_total=true`));
      const chans = await settle(() => get('/ibc/core/channel/v1/channels?pagination.limit=1&pagination.count_total=true'));
      const modules = Array.isArray(mods?.module_versions) ? mods.module_versions.map((m) => text(m?.name, 32)).filter(Boolean).slice(0, 80) : null;
      const app = info?.application_version;
      const deps = Array.isArray(app?.build_deps) ? watchedDeps(app.build_deps) : null;
      const list = Array.isArray(vals?.validators) ? vals.validators : null;
      const total = vals?.pagination?.total != null ? Number(vals.pagination.total) : (list ? list.length : null);
      return {
        ok: true,
        rpc: host(base),
        id: header.chain_id,
        height,
        time: iso(ts),
        live: liveness(ts, now),
        blockTime: Number.isFinite(oldTs) && back > 0 ? round((ts - oldTs) / back) : null,
        txs: Array.isArray(latest?.block?.data?.txs) ? latest.block.data.txs.length : null,
        sdk: text(app?.cosmos_sdk_version, 24) || null,
        app: app ? text(`${app.name ?? app.app_name ?? ''} ${app.version ?? ''}`, 48) || null : null,
        modules,
        validators: total,
        ibcChannels: chans?.pagination?.total != null ? Number(chans.pagination.total) : null,
        consensus: text(info?.default_node_info?.version, 24) || null,
        deps,
        // the whole bonded set was returned: how many validators it takes to halt (1/3) or control (2/3) the chain
        nakamoto: list && total != null && list.length >= total ? nakamoto(list.map((v) => v?.tokens)) : null,
      };
    } catch (e) {
      lastErr = short(e);
    }
  }
  return { ok: false, error: lastErr };
}

/** Scan any chain record from the registries. */
export const scanChain = (chain, opts) => (chain.family === 'cosmos' ? scanCosmos(chain, opts) : scanEvm(chain, opts));

/**
 * A chain that is in no registry yet: scan it by an RPC URL (EVM JSON-RPC, or a Cosmos REST base URL).
 * The chain id comes from the chain itself.
 */
export async function scanRpcUrl(url, opts = {}) {
  if (!usableUrl(url)) return { ok: false, error: 'https URL only' };
  const clean = String(url).trim().replace(/\/+$/, '');
  const evm = await scanEvm({ family: 'evm', id: null, rpcs: [clean] }, opts);
  if (evm.ok) return { family: 'evm', ...evm };
  const cosmos = await scanCosmos({ family: 'cosmos', id: null, rest: [clean] }, opts);
  if (cosmos.ok) return { family: 'cosmos', ...cosmos };
  return { ok: false, error: evm.error };
}

/** What a scanned chain can do, as short keys (the UI translates them). Unknown is left out. */
export function capabilities(rec) {
  const s = rec?.scan;
  const out = [];
  if (rec?.family === 'evm') {
    out.push('evm');
    if (s?.ok) {
      for (const f of EVM_FEATURES) if (s.features?.[f] === true) out.push(f);
      for (const k of Object.keys(KNOWN_CONTRACTS)) if (s.contracts?.[k] === true) out.push(k);
    }
    if (rec.parent) out.push('l2');
  } else if (rec?.family === 'cosmos') {
    out.push('cosmos');
    const mods = new Set((s?.ok && s.modules) || []);
    if (rec.registry?.cosmwasm || mods.has('wasm')) out.push('wasm');
    if (rec.registry?.evm || mods.has('evm')) out.push('evm');
    if (rec.registry?.ibc || mods.has('ibc') || (s?.ibcChannels ?? 0) > 0) out.push('ibc');
    for (const m of ['interchainaccounts', 'tokenfactory', 'authz', 'feegrant', 'group', 'nft', 'gov', 'staking', 'circuit']) if (mods.has(m)) out.push(m);
  }
  return [...new Set(out)];
}

/** Run `fn` over `items`, at most `n` at a time. */
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

/**
 * What changed between yesterday's record and today's: new chain, alive again, stalled, a feature or contract
 * that appeared. `prev` may be undefined (a chain seen for the first time).
 */
export function changesOf(prev, next, date) {
  const out = [];
  const add = (kind, detail) => out.push({ date, key: next.key, kind, ...(detail ? { detail } : {}) });
  if (!prev) { add('new'); return out; }
  const a = prev.scan; const b = next.scan;
  if (b?.ok && a?.ok) {
    if (a.live === 'live' && b.live === 'stalled') add('stalled');
    if (a.live === 'stalled' && b.live === 'live') add('resumed');
    if (next.family === 'evm') {
      for (const f of EVM_FEATURES) if (f !== 'archive' && a.features?.[f] === false && b.features?.[f] === true) add('feature', f);
      for (const k of Object.keys(KNOWN_CONTRACTS)) if (a.contracts?.[k] === false && b.contracts?.[k] === true) add('contract', k);
    } else if (Array.isArray(a.modules) && Array.isArray(b.modules)) {
      const had = new Set(a.modules);
      for (const m of b.modules) if (!had.has(m)) add('module', m);
    }
  } else if (b?.ok && !a?.ok && prev.lastSeen == null) {
    add('reachable');
  }
  return out;
}

const STR = (v, max) => v == null || (typeof v === 'string' && v.length <= max);
const NUM = (v) => v == null || Number.isFinite(v);
const BOOLN = (v) => v == null || typeof v === 'boolean';

/** The published file's shape, checked before the deploy serves it (bounded sizes, expected types only). */
export function checkStore(store) {
  const bad = (why) => { throw new Error(`chains.json: ${why}`); };
  if (!isObj(store) || store.version !== SCAN_VERSION) bad('version');
  if (!STR(store.scannedAt, 30) || !store.scannedAt) bad('scannedAt');
  if (!Array.isArray(store.chains) || store.chains.length > 20000) bad('chains');
  if (!Array.isArray(store.changes) || store.changes.length > 2000) bad('changes');
  const keys = new Set();
  for (const c of store.chains) {
    if (!isObj(c) || !/^(eip155:\d{1,20}|cosmos:[\w.-]{1,64})$/.test(c.key) || keys.has(c.key)) bad(`key ${String(c?.key).slice(0, 40)}`);
    keys.add(c.key);
    if (!['evm', 'cosmos'].includes(c.family) || !STR(c.name, 80) || !STR(c.symbol, 24) || !BOOLN(c.testnet)) bad(`fields ${c.key}`);
    if (!STR(c.explorer, 300) || !STR(c.info, 300) || !STR(c.lastSeen, 30)) bad(`links ${c.key}`);
    for (const u of [c.explorer, c.info]) if (u != null && !usableUrl(u)) bad(`url ${c.key}`);
    for (const k of ['rpcs', 'rest']) if (c[k] != null && (!Array.isArray(c[k]) || c[k].length > 2 || !c[k].every(usableUrl))) bad(`${k} ${c.key}`);
    const s = c.scan;
    if (!isObj(s) || typeof s.ok !== 'boolean') bad(`scan ${c.key}`);
    if (s.ok) {
      if (!NUM(s.height) || !NUM(s.blockTime) || !NUM(s.txs) || !NUM(s.gasGwei) || !STR(s.rpc, 120) || !STR(s.time, 30)) bad(`scan fields ${c.key}`);
      if (s.modules != null && (!Array.isArray(s.modules) || s.modules.length > 80 || s.modules.some((m) => !STR(m, 32)))) bad(`modules ${c.key}`);
      if (!STR(s.client, 100) || !STR(s.consensus, 24) || !NUM(s.accounts)) bad(`node ${c.key}`);
      if (s.rpcModules != null && (!Array.isArray(s.rpcModules) || s.rpcModules.length > 30 || s.rpcModules.some((m) => !STR(m, 24)))) bad(`rpcModules ${c.key}`);
      if (s.deps != null && (!Array.isArray(s.deps) || s.deps.length > 20 || s.deps.some((d) => !isObj(d) || !STR(d.p, 120) || !STR(d.v, 64)))) bad(`deps ${c.key}`);
      if (s.nakamoto != null && (!isObj(s.nakamoto) || !Number.isInteger(s.nakamoto.halt) || !Number.isInteger(s.nakamoto.control) || !Number.isInteger(s.nakamoto.of))) bad(`nakamoto ${c.key}`);
    } else if (!STR(s.error, 120)) bad(`error ${c.key}`);
    checkSecurity(c.sec, store.advisories, (why) => bad(`${why} ${c.key}`));
  }
  checkAdvisories(store.advisories, bad);
  for (const ch of store.changes) {
    if (!isObj(ch) || !keys.has(ch.key) || !STR(ch.kind, 16) || !STR(ch.detail, 32) || !STR(ch.date, 10)) bad('change');
  }
  return true;
}

/** Summary numbers of a store (the page's tiles). */
export function summary(chains) {
  const s = { total: chains.length, evm: 0, cosmos: 0, mainnet: 0, live: 0, stalled: 0, unreachable: 0 };
  for (const c of chains) {
    s[c.family] += 1;
    if (!c.testnet) s.mainnet += 1;
    if (!c.scan?.ok) s.unreachable += 1;
    else if (c.scan.live === 'stalled') s.stalled += 1;
    else s.live += 1;
  }
  return s;
}
