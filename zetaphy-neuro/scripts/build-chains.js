#!/usr/bin/env node
// Neuro Chain Scanner, the daily job: every chain in the public registries, scanned with src/chainscan.js.
//
//   node scripts/build-chains.js run --evm <ethereum-lists/chains checkout> --cosmos <cosmos/chain-registry checkout>
//        --out <dir> [--store <yesterday's chains.json>] [--concurrency 32] [--limit N] [--budget-ms 45000]
//       [อ่าน] the registries (local folders) + each chain's public RPC; writes <dir>/chains.json
//   node scripts/build-chains.js check <chains.json>     refuses a file of the wrong shape (cf-pages.yml runs it
//                                                         before serving it at /chains/chains.json)
//
// .github/workflows/neuro-chains.yml downloads both registries from GitHub, runs this once a day and keeps the
// result on the `neuro-chains` branch. Read-only: no key, nothing signed or sent.
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SCAN_VERSION, fromEvmRegistry, fromCosmosRegistry, scanChain, changesOf, checkStore, pool, summary } from '../src/chainscan.js';
import { securityAll } from '../src/chainsec.js';

// ZETAPHY's own chain: the only one whose per-endpoint findings (RPC namespaces, node accounts) are published.
// For every other chain those go to its operators privately; the public file keeps versions and advisories only.
export const OWN_KEYS = new Set(['eip155:3659', 'cosmos:zetaphy_3659-1']);

export const MAX_CHANGES = 1500;

const readJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };

/** Every EVM chain of an ethereum-lists/chains checkout (_data/chains/eip155-*.json). */
export function readEvmRegistry(dir) {
  const d = existsSync(join(dir, '_data', 'chains')) ? join(dir, '_data', 'chains') : dir;
  const out = [];
  for (const f of readdirSync(d)) if (/^eip155-\d+\.json$/.test(f)) { const c = fromEvmRegistry(readJson(join(d, f))); if (c) out.push(c); }
  return out;
}

/** Every Cosmos chain of a cosmos/chain-registry checkout (<name>/chain.json and testnets/<name>/chain.json). */
export function readCosmosRegistry(dir) {
  const out = [];
  const walk = (base) => {
    for (const name of readdirSync(base)) {
      if (name.startsWith('.') || name.startsWith('_')) continue;
      const p = join(base, name);
      if (!statSync(p).isDirectory()) continue;
      if (name === 'testnets' && base === dir) { walk(p); continue; }
      const c = existsSync(join(p, 'chain.json')) ? fromCosmosRegistry(readJson(join(p, 'chain.json'))) : null;
      if (c) out.push(c);
    }
  };
  walk(dir);
  return out;
}

/** One chain, within a time budget (a chain whose RPCs all hang must not hold the run). */
async function scanWithin(chain, opts, budgetMs) {
  let timer;
  const late = new Promise((r) => { timer = setTimeout(() => r({ ok: false, error: 'timeout' }), budgetMs); });
  try { return await Promise.race([scanChain(chain, opts), late]); } finally { clearTimeout(timer); }
}

/**
 * Scan the registries' chains and merge with yesterday's store.
 * @returns the new store ({version, scannedAt, registry, counts, chains, changes})
 */
export async function runScan({ evm = [], cosmos = [], prev = null, fetchImpl = globalThis.fetch, now = Date.now(), concurrency = 32, limit = Infinity, budgetMs = 45000, osv = true, log = () => {} }) {
  const date = new Date(now).toISOString().slice(0, 10);
  const before = new Map((prev?.chains ?? []).map((c) => [c.key, c]));
  const seen = new Map();
  for (const c of [...evm, ...cosmos]) if (!seen.has(c.key)) seen.set(c.key, c);
  const list = [...seen.values()].filter((c) => c.status !== 'deprecated').slice(0, limit);
  let done = 0;
  const scanned = await pool(list, concurrency, async (c) => {
    const scan = await scanWithin(c, { fetchImpl, now }, budgetMs);
    if (++done % 200 === 0) log(`scanned ${done}/${list.length}`);
    const old = before.get(c.key);
    // two endpoints are kept so the page can scan the chain again live; the rest stay in the registries
    const pub = { ...c, ...(c.rpcs ? { rpcs: c.rpcs.slice(0, 2) } : {}), ...(c.rest ? { rest: c.rest.slice(0, 2) } : {}) };
    const rec = { ...pub, firstSeen: old?.firstSeen ?? date, lastSeen: scan.ok ? date : (old?.lastSeen ?? null), scan };
    if (scan.ok && scan.live === 'stalled' && old?.scan?.ok && old.scan.live === 'stalled') rec.stalledSince = old.stalledSince ?? date;
    else if (scan.ok && scan.live === 'stalled') rec.stalledSince = date;
    return rec;
  });
  // security: one OSV lookup for every chain's software versions, then each chain's record
  const own = (r) => OWN_KEYS.has(r.key);
  const { sec, advisories, lookup } = await securityAll(scanned, { own, publish: true, fetchImpl: osv ? fetchImpl : () => Promise.reject(new Error('off')) });
  log(`security: advisory lookup ${lookup ? 'done' : 'not available'}; ${Object.keys(advisories).length} advisories matched`);
  for (const rec of scanned) {
    if (sec.has(rec.key)) rec.sec = sec.get(rec.key);
    if (!own(rec) && rec.scan?.ok) { delete rec.scan.rpcModules; delete rec.scan.accounts; }
  }
  const changes = [];
  for (const rec of scanned) {
    changes.push(...changesOf(before.get(rec.key), rec, date));
    // a high-severity advisory that was not on yesterday's record (only when both days' lookups ran)
    const was = before.get(rec.key)?.sec;
    const had = new Set((was?.findings ?? []).map((f) => f.id));
    if (was && was.lookup !== false && rec.sec?.lookup !== false) {
      for (const f of rec.sec?.findings ?? []) if (f.k === 'vuln' && f.sev === 'high' && !had.has(f.id)) changes.push({ date, key: rec.key, kind: 'advisory', detail: f.id.slice(0, 32) });
    }
  }
  // the first run has no yesterday: every chain would be "new", which says nothing
  const fresh = prev ? changes : [];
  const all = [...fresh, ...(prev?.changes ?? []).filter((c) => seen.has(c.key))].slice(0, MAX_CHANGES);
  const chains = scanned.sort((a, b) => a.family.localeCompare(b.family) || String(a.id).localeCompare(String(b.id), 'en', { numeric: true }));
  return {
    version: SCAN_VERSION,
    scannedAt: new Date(now).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    registry: { evm: evm.length, cosmos: cosmos.length },
    counts: summary(chains),
    chains,
    changes: all,
    advisories,
  };
}

function arg(argv, name, dflt) {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : dflt;
}

async function main(argv) {
  const [cmd] = argv;
  if (cmd === 'check') {
    checkStore(JSON.parse(readFileSync(argv[1], 'utf8')));
    console.log('chains.json ok');
    return;
  }
  if (cmd !== 'run') { console.error('usage: build-chains.js run --evm <dir> --cosmos <dir> --out <dir> [--store <file>] | check <file>'); process.exit(2); }
  const evm = arg(argv, 'evm') ? readEvmRegistry(arg(argv, 'evm')) : [];
  const cosmos = arg(argv, 'cosmos') ? readCosmosRegistry(arg(argv, 'cosmos')) : [];
  const storePath = arg(argv, 'store');
  const prev = storePath && existsSync(storePath) ? readJson(storePath) : null;
  console.log(`registries: ${evm.length} EVM, ${cosmos.length} Cosmos${prev ? `; yesterday: ${prev.chains?.length ?? 0} chains` : ''}`);
  const store = await runScan({
    evm, cosmos, prev,
    concurrency: Number(arg(argv, 'concurrency', 32)),
    limit: Number(arg(argv, 'limit', Infinity)),
    budgetMs: Number(arg(argv, 'budget-ms', 45000)),
    log: console.log,
  });
  checkStore(store);
  const out = arg(argv, 'out', '.');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'chains.json'), JSON.stringify(store));
  const c = store.counts;
  console.log(`wrote ${c.total} chains: ${c.live} live, ${c.stalled} stalled, ${c.unreachable} unreachable; ${store.changes.length} changes kept`);
  const lv = { high: 0, medium: 0 };
  for (const ch of store.chains) if (ch.sec?.level in lv) lv[ch.sec.level] += 1;
  console.log(`security: ${lv.high} chains with a high-severity note, ${lv.medium} medium; ${Object.keys(store.advisories).length} advisories`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
