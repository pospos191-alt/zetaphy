#!/usr/bin/env node
// ZETAPHY daily security check (Neuro Chain Security, part 3: our own chain only).
//
//   node scripts/zetaphy-selfscan.js [--root <repo>] [--out report.md] [--json report.json] [--no-network]
//
// 1. Dependencies: every package-lock.json and Cargo.lock in the repository (node_modules, target, dist and test
//    fixtures skipped), looked up in OSV.dev.
// 2. The running node: what ZETAPHY's public endpoints say about themselves.
//    - EVM JSON-RPC: web3_clientVersion, rpc_modules (admin_/personal_/debug_/engine_ should not be served),
//      eth_accounts (the node should hold no keys).
//    - Cosmos REST node_info: the binary's whole Go dependency list (build_deps), looked up in OSV.dev; modules
//      swapped for a fork are listed as such (no advisory can be matched to them).
//    - CometBFT RPC: its route list (unsafe_* routes must not be there) and whether /net_info shows peers.
// 3. On-chain invariants of our own deployed contracts on every chain they are on (scripts/onchain-invariants.js):
//    recorded code, every airdrop campaign paying at most its list and holding what it still owes, safe tokens
//    within their rules.
// Read-only: GETs and the read methods of src/chainscan.js; nothing is signed or sent. No attack, no port scan.
//
// The report is Markdown + JSON. `alert` is true when something needs action: a high-severity advisory in the
// node's binary or in a runtime dependency, a node exposure rated high, or a broken on-chain invariant rated high. .github/workflows/zetaphy-security-daily.yml
// opens (or updates) one issue then, and closes it when a later day is clean.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rpcCall, goDeps } from '../src/chainscan.js';
import { checkInvariants } from './onchain-invariants.js';
import { osvQuery, osvDetails, matchAdvisories, RISKY_NAMESPACES, OSV_PAGE } from '../src/chainsec.js';

// ZETAPHY mainnet's public endpoints (zetaphy-wallet/network.js): the sentry behind rpc-guard, and the domain.
export const ENDPOINTS = [
  { name: 'sentry', evm: 'https://129-221-199-191.sslip.io', rest: 'https://129-221-199-191.sslip.io/rest', comet: 'https://129-221-199-191.sslip.io/rpc' },
  { name: 'rpc.sawasdeecoin.com', evm: 'https://rpc.sawasdeecoin.com', rest: 'https://rpc.sawasdeecoin.com/rest', comet: 'https://rpc.sawasdeecoin.com/rpc' },
];
const SKIP_DIRS = new Set(['node_modules', '.git', 'target', 'dist', 'fixtures', 'vendor', '.next', 'coverage']);

/** Lockfiles under `root`. */
export function findLockfiles(root) {
  const out = [];
  const walk = (d, depth) => {
    if (depth > 8) return;
    let names;
    try { names = readdirSync(d); } catch { return; }
    for (const n of names) {
      const p = join(d, n);
      let st;
      try { st = statSync(p); } catch { continue; }
      if (st.isDirectory()) { if (!SKIP_DIRS.has(n) && !n.startsWith('.')) walk(p, depth + 1); } else if (n === 'package-lock.json' || n === 'Cargo.lock') out.push(p);
    }
  };
  walk(root, 0);
  return out.sort();
}

/** npm lockfile (v1, v2, v3) -> [{eco:'npm', name, v, dev}]. Linked workspace folders are skipped. */
export function npmPackages(lock) {
  const out = [];
  if (lock?.packages && typeof lock.packages === 'object') {
    for (const [key, p] of Object.entries(lock.packages)) {
      const i = key.lastIndexOf('node_modules/');
      if (i < 0 || !p || p.link || typeof p.version !== 'string') continue;
      out.push({ eco: 'npm', name: p.name ?? key.slice(i + 13), v: p.version, dev: Boolean(p.dev || p.devOptional) });
    }
    return out;
  }
  const walk = (deps) => {
    for (const [name, p] of Object.entries(deps ?? {})) {
      if (typeof p?.version === 'string' && !p.version.startsWith('file:')) out.push({ eco: 'npm', name, v: p.version, dev: Boolean(p.dev) });
      walk(p?.dependencies);
    }
  };
  walk(lock?.dependencies);
  return out;
}

/** Cargo.lock -> [{eco:'crates.io', name, v}] for crates from crates.io (git and path crates are skipped). */
export function cargoPackages(text) {
  const out = [];
  for (const block of String(text).split(/^\[\[package\]\]\s*$/m).slice(1)) {
    const get = (k) => block.match(new RegExp(`^${k}\\s*=\\s*"([^"]*)"`, 'm'))?.[1];
    const name = get('name'); const v = get('version'); const src = get('source') ?? '';
    if (name && v && src.startsWith('registry+')) out.push({ eco: 'crates.io', name, v, dev: false });
  }
  return out;
}

async function getText(url, { fetchImpl = globalThis.fetch, timeoutMs = 10000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { headers: { accept: 'application/json, text/html' }, signal: ctrl.signal });
    return { ok: res.ok, status: res.status, text: res.ok ? await res.text() : '' };
  } catch (e) {
    return { ok: false, status: 0, text: '', error: e?.name === 'AbortError' ? 'timeout' : String(e?.message ?? e).slice(0, 80) };
  } finally { clearTimeout(timer); }
}

/**
 * What one endpoint set says about itself.
 * @returns {{name, checks: Array<{what, result, sev}>, goPkgs: Array<{eco, name, v, f?}>}}
 */
export async function checkNode(ep, opts = {}) {
  const checks = [];
  const add = (what, result, sev = 'ok') => checks.push({ what, result, sev });
  const call = async (m) => { try { return { ok: true, v: await rpcCall(ep.evm, m, [], opts) }; } catch (e) { return { ok: false, e: String(e?.message ?? e).slice(0, 80) }; } };

  const cid = await call('eth_chainId');
  add('EVM JSON-RPC answers', cid.ok ? `chain ${Number(BigInt(cid.v))}` : `no (${cid.e})`, cid.ok ? 'ok' : 'info');
  if (cid.ok) {
    const ver = await call('web3_clientVersion');
    add('web3_clientVersion', ver.ok ? String(ver.v).slice(0, 80) : `not served (${ver.e})`, 'info');
    const mods = await call('rpc_modules');
    if (mods.ok && mods.v && typeof mods.v === 'object') {
      const names = Object.keys(mods.v);
      const risky = names.filter((n) => RISKY_NAMESPACES[n]);
      add('rpc_modules', names.join(', ').slice(0, 120) || '(none)', 'info');
      for (const n of risky) add(`${n}_ namespace served`, 'should not be public', RISKY_NAMESPACES[n]);
    } else add('rpc_modules', `not served (${mods.e ?? 'no list'})`, 'ok');
    const acc = await call('eth_accounts');
    if (acc.ok && Array.isArray(acc.v)) add('eth_accounts', acc.v.length ? `${acc.v.length} account(s) held by the node` : 'none', acc.v.length ? 'high' : 'ok');
    else add('eth_accounts', `not served (${acc.e})`, 'ok');
  }

  let goPkgs = [];
  const info = await getText(`${ep.rest}/cosmos/base/tendermint/v1beta1/node_info`, opts);
  if (info.ok) {
    let j = null;
    try { j = JSON.parse(info.text); } catch { /* not JSON */ }
    const app = j?.application_version;
    add('Cosmos node_info', app ? `${app.name ?? app.app_name ?? '?'} ${app.version ?? ''}; SDK ${app.cosmos_sdk_version ?? '?'}; CometBFT ${j?.default_node_info?.version ?? '?'}` : 'answered, no version', 'info');
    const deps = Array.isArray(app?.build_deps) ? goDeps(app.build_deps, null) : [];
    goPkgs = deps.map((d) => ({ eco: 'Go', name: d.p, v: d.v, ...(d.f ? { f: true } : {}) }));
    add('Go modules in the binary (build_deps)', deps.length ? `${deps.length}, of which ${deps.filter((d) => d.f).length} replaced or custom builds` : 'not shown', 'info');
  } else add('Cosmos node_info', `no answer (${info.error ?? `HTTP ${info.status}`})`, 'info');

  const root = await getText(`${ep.comet}/`, opts);
  if (root.ok) {
    const unsafe = [...new Set(root.text.match(/\b(unsafe_[a-z_]+|dial_seeds|dial_peers)\b/g) ?? [])];
    add('CometBFT RPC routes', unsafe.length ? `unsafe routes listed: ${unsafe.join(', ')}` : 'no unsafe route listed', unsafe.length ? 'high' : 'ok');
  } else add('CometBFT RPC routes', `route list not shown (${root.error ?? `HTTP ${root.status}`})`, 'ok');
  const net = await getText(`${ep.comet}/net_info`, opts);
  if (net.ok) {
    let n = null;
    try { n = JSON.parse(net.text)?.result?.n_peers; } catch { /* */ }
    add('CometBFT /net_info', `public${n != null ? `, ${n} peer(s) with their addresses` : ''}`, 'low');
  } else add('CometBFT /net_info', `not public (${net.error ?? `HTTP ${net.status}`})`, 'ok');

  return { name: ep.name, checks, goPkgs };
}

/** The whole check. */
export async function selfScan({ root, endpoints = ENDPOINTS, network = true, fetchImpl = globalThis.fetch, now = Date.now(), rpcs = null } = {}) {
  const opts = { fetchImpl };
  const where = new Map(); // pkg|v -> {files:Set, dev:boolean}
  const pkgs = [];
  for (const f of findLockfiles(root)) {
    let list = [];
    try { list = f.endsWith('Cargo.lock') ? cargoPackages(readFileSync(f, 'utf8')) : npmPackages(JSON.parse(readFileSync(f, 'utf8'))); } catch { continue; }
    for (const p of list) {
      const k = `${p.eco}|${p.name}|${p.v}`;
      if (!where.has(k)) { where.set(k, { files: new Set(), dev: true }); pkgs.push(p); }
      const w = where.get(k);
      w.files.add(relative(root, f));
      if (!p.dev) w.dev = false;
    }
  }
  const nodes = network ? await Promise.all(endpoints.map((ep) => checkNode(ep, opts))) : [];
  const chains = network ? await checkInvariants({ root, fetchImpl, ...(rpcs ? { rpcs } : {}) }) : [];
  const nodePkgs = [];
  const seenNode = new Set();
  for (const n of nodes) for (const p of n.goPkgs) { const k = `${p.name}|${p.v}`; if (!seenNode.has(k)) { seenNode.add(k); nodePkgs.push(p); } }

  let lookup = true;
  let deps = []; let node = []; let advisories = {};
  try {
    const hits = await osvQuery([...pkgs, ...nodePkgs], opts);
    const details = await osvDetails([...hits.values()].flat(), opts);
    const a = matchAdvisories(pkgs, hits, details);
    const b = matchAdvisories(nodePkgs, hits, details);
    advisories = { ...a.advisories, ...b.advisories };
    deps = a.findings.map((f) => { const w = where.get(`${pkgs.find((p) => p.name === f.pkg && p.v === f.v)?.eco}|${f.pkg}|${f.v}`); return { ...f, dev: w?.dev ?? false, files: [...(w?.files ?? [])].slice(0, 5) }; });
    node = b.findings;
  } catch { lookup = false; }

  const exposures = nodes.flatMap((n) => n.checks.filter((c) => c.sev === 'high' || c.sev === 'medium').map((c) => ({ ...c, node: n.name })));
  const broken = chains.flatMap((c) => c.checks.filter((k) => k.sev === 'high' || k.sev === 'medium').map((k) => ({ ...k, chainId: c.chainId })));
  const alert = node.some((f) => f.sev === 'high') || deps.some((f) => f.sev === 'high' && !f.dev) || exposures.some((c) => c.sev === 'high')
    || broken.some((k) => k.sev === 'high');
  return {
    date: new Date(now).toISOString().slice(0, 10),
    lookup,
    counts: { lockfiles: findLockfiles(root).length, packages: pkgs.length, nodeModules: nodePkgs.length },
    nodes: nodes.map(({ name, checks }) => ({ name, checks })),
    chains, broken,
    node, deps, advisories, exposures, alert,
  };
}

// Text from OSV and from the endpoints is shown as plain text in an issue: no markup, no table breaks, no @mentions.
const safe = (s, max = 140) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/[|<>`*[\]@#]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** The report as Markdown (the issue body and the run summary). */
export function toMarkdown(r) {
  const L = [];
  L.push(`# ZETAPHY daily security check, ${r.date}`, '');
  L.push(r.alert ? '**Something needs action** (see the high rows below).' : 'Nothing rated high that needs action today.', '');
  L.push(`Scope: ${r.counts.lockfiles} lockfiles, ${r.counts.packages} packages; ${r.counts.nodeModules} Go modules reported by the running node. Advisory lookup: ${r.lookup ? 'OSV.dev' : '**did not run** (OSV.dev not reachable)'}.`, '');
  L.push('## Public node', '');
  for (const n of r.nodes) {
    L.push(`### ${safe(n.name, 60)}`, '', '| Check | Result | Rating |', '|---|---|---|');
    for (const c of n.checks) L.push(`| ${safe(c.what, 60)} | ${safe(c.result, 120)} | ${c.sev} |`);
    L.push('');
  }
  L.push('## On-chain invariants of our contracts', '');
  if (!r.chains?.length) L.push('Not checked (no network, or no deployment records).', '');
  for (const c of r.chains ?? []) {
    L.push(`### Chain ${Number(c.chainId)}`, '', '| Invariant | Result | Rating |', '|---|---|---|');
    for (const k of c.checks) L.push(`| ${safe(k.what, 90)} | ${safe(k.result, 140)} | ${k.sev} |`);
    L.push('');
  }
  const row = (f) => { const a = r.advisories[f.id] ?? {}; return `| ${f.sev} | ${safe(f.pkg, 80)} ${safe(f.v, 40)} | [${safe(f.id, 40)}](${OSV_PAGE}${encodeURIComponent(f.id)})${a.cve ? ` ${safe(a.cve, 20)}` : ''}: ${safe(a.s, 100)} | ${f.fix ? safe(f.fix, 30) : 'see advisory'} |`; };
  L.push('## Advisories in the running node\'s binary', '');
  if (r.node.length) { L.push('| Rating | Module | Advisory | Fixed in |', '|---|---|---|---|', ...r.node.map(row), ''); } else L.push(r.lookup ? 'None matched (modules replaced by a fork cannot be matched).' : 'Not checked.', '');
  const run = r.deps.filter((f) => !f.dev); const dev = r.deps.filter((f) => f.dev);
  L.push('## Advisories in dependencies (runtime)', '');
  if (run.length) { L.push('| Rating | Package | Advisory | Fixed in |', '|---|---|---|---|', ...run.slice(0, 150).map(row), ''); } else L.push(r.lookup ? 'None matched.' : 'Not checked.', '');
  if (dev.length) L.push(`## Advisories in development-only dependencies (${dev.length})`, '', '| Rating | Package | Advisory | Fixed in |', '|---|---|---|---|', ...dev.slice(0, 80).map(row), '');
  L.push('---', 'Read-only: the endpoints\' own answers and the lockfiles, matched with OSV.dev. Not an audit; "none matched" means no published advisory, not proof of safety. The weekly deep tier (audit.yml) and Dependabot also run. Generated by .github/workflows/zetaphy-security-daily.yml (zetaphy-neuro/scripts/zetaphy-selfscan.js).');
  const md = L.join('\n');
  return md.length > 60000 ? `${md.slice(0, 60000)}\n\n(cut at 60,000 characters; the full report is the run's artifact)` : md;
}

function arg(argv, name, dflt) { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : dflt; }

async function main(argv) {
  const root = arg(argv, 'root', process.cwd());
  const r = await selfScan({ root, network: !argv.includes('--no-network') });
  const md = toMarkdown(r);
  if (arg(argv, 'out')) writeFileSync(arg(argv, 'out'), md);
  if (arg(argv, 'json')) writeFileSync(arg(argv, 'json'), JSON.stringify(r, null, 1));
  console.log(`invariants: ${r.chains.length} chains, ${r.broken.length} broken (${r.broken.filter((k) => k.sev === 'high').length} high)`);
  console.log(`lockfiles ${r.counts.lockfiles}, packages ${r.counts.packages}, node modules ${r.counts.nodeModules}; lookup ${r.lookup ? 'ok' : 'failed'}; node advisories ${r.node.length}, dependency advisories ${r.deps.length} (${r.deps.filter((f) => !f.dev).length} runtime); exposures ${r.exposures.length}; alert ${r.alert}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
