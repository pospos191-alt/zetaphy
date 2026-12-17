// Neuro Chain Security: known vulnerabilities and visible risks of a chain, from what its public endpoints say.
//
// What it does (docs/NEURO-CHAIN-SECURITY.md):
//   1. Software versions the chain's own node reports (web3_clientVersion on EVM; node_info build_deps on Cosmos:
//      Cosmos SDK, CometBFT, ibc-go, wasmd...) are looked up in OSV.dev, the free open vulnerability database that
//      collects GitHub Security Advisories and the Go vulnerability database. Each match names the advisory, its
//      severity and the version that fixes it.
//   2. Risks anyone can see from outside: a public RPC that serves admin_/personal_/debug_/engine_ namespaces or
//      holds unlocked accounts, a few validators holding 1/3 or 2/3 of the vote, a chain that stopped producing
//      blocks.
//
// What it does not do: no attack, no port scan, no fuzzing, nothing signed or sent. Only answers that the
// endpoints give to anyone. "Nothing found" is not "safe": only published advisories are known, many nodes hide
// their version, and a fork may have patched (or added) problems we cannot see. This is not an audit.
//
// Works in Node 20+ and browsers; fetch is injected (opts.fetchImpl) so tests run without a network.

export const OSV_API = 'https://api.osv.dev/v1';
export const OSV_PAGE = 'https://osv.dev/vulnerability/';
const BATCH = 1000; // OSV querybatch limit
const SEV_RANK = { high: 3, medium: 2, low: 1, unrated: 0 };

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const ID_RE = /^[A-Za-z][A-Za-z0-9]{1,15}-[A-Za-z0-9._:-]{1,48}$/;

// ---------------------------------------------------------------------------------------------- versions

/** "1.14.11" < "1.14.12"; "1.2.0-rc.1" < "1.2.0". A leading v is ignored. null when either is not x.y.z-ish. */
export function cmpVersion(a, b) {
  const parse = (s) => {
    const m = String(s ?? '').trim().replace(/^v/, '').match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/);
    return m ? { n: [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)], pre: m[4] ?? null } : null;
  };
  const x = parse(a); const y = parse(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] < y.n[i] ? -1 : 1;
  if (x.pre === y.pre) return 0;
  if (x.pre == null) return 1;
  if (y.pre == null) return -1;
  return x.pre < y.pre ? -1 : 1;
}

// EVM clients whose code is published as a package OSV knows. Geth's name is reused by many modified copies
// (BNB Chain, op-geth, Avalanche C-Chain, Celo...), so a "Geth/" answer is matched to go-ethereum only on the
// chains that run go-ethereum itself; anywhere else the version is shown but marked as a modified copy.
const GETH_CHAINS = new Set([1, 11155111, 17000, 560048]);
const FORK_CLIENTS = {
  bor: { pkg: 'github.com/maticnetwork/bor', chains: null },
  erigon: { pkg: 'github.com/erigontech/erigon', chains: null },
};
const BSC_CHAINS = new Set([56, 97]);

/**
 * web3_clientVersion ("Geth/v1.14.11-stable-f3c696fa/linux-amd64/go1.23.2", "erigon/2.60.10/linux-amd64/go1.22",
 * "Nethermind/v1.29.1+...", "besu/v24.10.0/...", "reth/v1.1.2-...") -> {name, v, p?, f?}.
 * p = the OSV Go package to look up; f = a modified copy (no lookup); neither = a client OSV has no package for.
 */
export function evmClient(raw, chainId) {
  const s = clean(raw, 100);
  const m = s.match(/^([A-Za-z][\w-]{0,30})\/v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)/);
  if (!m) return null;
  const name = m[1].toLowerCase();
  const v = m[2].replace(/-(stable|unstable|release)$/i, '').replace(/-[0-9a-f]{7,}$/i, '');
  if (name === 'geth') {
    if (BSC_CHAINS.has(chainId)) return { name: 'bsc', v, p: 'github.com/bnb-chain/bsc' };
    if (GETH_CHAINS.has(chainId)) return { name: 'geth', v, p: 'github.com/ethereum/go-ethereum' };
    return { name: 'geth', v, f: true };
  }
  if (FORK_CLIENTS[name]) return { name, v, p: FORK_CLIENTS[name].pkg };
  return { name, v };
}

/** The packages a scan record can be checked against: [{eco, name, v, f?, from}] (from = which software). */
export function packagesOf(rec) {
  const s = rec?.scan;
  if (!s?.ok) return [];
  const out = [];
  if (rec.family === 'evm' && s.client) {
    const c = evmClient(s.client, typeof rec.id === 'number' ? rec.id : s.id);
    if (c) out.push({ eco: c.p ? 'Go' : null, name: c.p ?? c.name, v: c.v, ...(c.f ? { f: true } : {}), from: c.name });
  }
  if (rec.family === 'cosmos') {
    if (Array.isArray(s.deps) && s.deps.length) {
      for (const d of s.deps) out.push({ eco: 'Go', name: d.p, v: d.v, ...(d.f ? { f: true } : {}), from: d.p.split('/').slice(1, 3).join('/') });
    } else if (s.sdk) {
      // no build_deps: the SDK version the node reports. A fork cannot be told apart here.
      out.push({ eco: 'Go', name: 'github.com/cosmos/cosmos-sdk', v: s.sdk.startsWith('v') ? s.sdk : `v${s.sdk}`, from: 'cosmos/cosmos-sdk', ...(/^v?\d+\.\d+\.\d+$/.test(s.sdk) ? {} : { f: true }) });
    }
  }
  return out;
}

const pkgKey = (p) => `${p.eco}|${p.name}|${p.v}`;
// OSV writes Go versions without the leading "v".
const osvVersion = (p) => (p.eco === 'Go' ? p.v.replace(/^v/, '') : p.v);

// ---------------------------------------------------------------------------------------------- OSV

async function postJson(url, body, { fetchImpl = globalThis.fetch, timeoutMs = 20000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!res.ok) throw new Error(`OSV HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(timer); }
}
async function getJson(url, { fetchImpl = globalThis.fetch, timeoutMs = 20000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { headers: { accept: 'application/json' }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`OSV HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(timer); }
}

/**
 * Which advisory ids affect each package version. Packages without an ecosystem or marked as modified are skipped.
 * @returns Map<pkgKey, string[]>
 */
export async function osvQuery(pkgs, opts = {}) {
  const uniq = new Map();
  for (const p of pkgs) if (p.eco && !p.f && p.v) uniq.set(pkgKey(p), p);
  const list = [...uniq.values()];
  const out = new Map();
  for (let i = 0; i < list.length; i += BATCH) {
    const part = list.slice(i, i + BATCH);
    const body = { queries: part.map((p) => ({ package: { ecosystem: p.eco, name: p.name }, version: osvVersion(p) })) };
    const res = await postJson(`${OSV_API}/querybatch`, body, opts);
    const results = Array.isArray(res?.results) ? res.results : [];
    part.forEach((p, j) => {
      const ids = (Array.isArray(results[j]?.vulns) ? results[j].vulns : []).map((v) => v?.id).filter((id) => typeof id === 'string' && ID_RE.test(id));
      out.set(pkgKey(p), ids);
    });
  }
  return out;
}

// CVSS v3.x base score from its vector (FIRST's formula). null for anything else (v2, v4, malformed).
export function cvss3(vector) {
  const m = String(vector ?? '').match(/^CVSS:3\.[01]\/(.+)$/);
  if (!m) return null;
  const v = Object.fromEntries(m[1].split('/').map((x) => x.split(':')));
  const W = { AV: { N: 0.85, A: 0.62, L: 0.55, P: 0.2 }, AC: { L: 0.77, H: 0.44 }, UI: { N: 0.85, R: 0.62 }, CIA: { H: 0.56, L: 0.22, N: 0 } };
  const changed = v.S === 'C';
  const PR = changed ? { N: 0.85, L: 0.68, H: 0.5 } : { N: 0.85, L: 0.62, H: 0.27 };
  const vals = [W.AV[v.AV], W.AC[v.AC], PR[v.PR], W.UI[v.UI], W.CIA[v.C], W.CIA[v.I], W.CIA[v.A]];
  if (vals.some((x) => x == null) || !['U', 'C'].includes(v.S)) return null;
  const [av, ac, pr, ui, c, i, a] = vals;
  const iss = 1 - (1 - c) * (1 - i) * (1 - a);
  const impact = changed ? 7.52 * (iss - 0.029) - 3.25 * (iss - 0.02) ** 15 : 6.42 * iss;
  if (impact <= 0) return 0;
  const exploit = 8.22 * av * ac * pr * ui;
  const roundUp = (x) => { const n = Math.round(x * 100000); return n % 10000 === 0 ? n / 100000 : (Math.floor(n / 10000) + 1) / 10; };
  return roundUp(Math.min(changed ? 1.08 * (impact + exploit) : impact + exploit, 10));
}

/** high / medium / low / unrated from an OSV record: the database's own rating, else the CVSS v3 score. */
export function severityOf(vuln) {
  const word = String(vuln?.database_specific?.severity ?? '').toUpperCase();
  if (word === 'CRITICAL' || word === 'HIGH') return 'high';
  if (word === 'MODERATE' || word === 'MEDIUM') return 'medium';
  if (word === 'LOW') return 'low';
  let best = null;
  for (const s of Array.isArray(vuln?.severity) ? vuln.severity : []) {
    const score = cvss3(s?.score);
    if (score != null) best = Math.max(best ?? 0, score);
  }
  if (best == null) return 'unrated';
  return best >= 7 ? 'high' : best >= 4 ? 'medium' : best > 0 ? 'low' : 'unrated';
}

/** The fixed versions an OSV record lists for one package. */
function fixesFor(vuln, eco, name) {
  const out = [];
  for (const a of Array.isArray(vuln?.affected) ? vuln.affected : []) {
    if (a?.package?.ecosystem !== eco || a?.package?.name !== name) continue;
    for (const r of Array.isArray(a.ranges) ? a.ranges : []) for (const e of Array.isArray(r?.events) ? r.events : []) if (typeof e?.fixed === 'string') out.push(e.fixed);
  }
  return out;
}

/** The lowest fix above `v` (the upgrade that closes it on this line), or null. */
export function fixAbove(fixes, v) {
  const up = fixes.filter((f) => cmpVersion(f, v) === 1).sort((a, b) => cmpVersion(a, b));
  return up[0] ?? null;
}

/** One OSV record, cut down to what the page shows. */
export function slimAdvisory(vuln) {
  const aliases = (Array.isArray(vuln?.aliases) ? vuln.aliases : []).filter((x) => typeof x === 'string' && ID_RE.test(x));
  return {
    s: clean(vuln?.summary || vuln?.details, 140) || null,
    sev: severityOf(vuln),
    cve: aliases.find((x) => /^CVE-\d{4}-\d{4,}$/.test(x)) ?? null,
    aliases: aliases.slice(0, 6),
  };
}

/**
 * Details of each id, fetched once. The same problem often has two ids (GO-… and GHSA-…); they are merged into
 * the one that carries a severity (GHSA first).
 * @returns {{full: Map<id, vuln>, canon: Map<id, id>}}
 */
export async function osvDetails(ids, { concurrency = 8, ...opts } = {}) {
  const want = [...new Set(ids)];
  const full = new Map();
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, want.length) }, async () => {
    while (next < want.length) {
      const id = want[next++];
      try { const v = await getJson(`${OSV_API}/vulns/${encodeURIComponent(id)}`, opts); if (isObj(v)) full.set(id, v); } catch { /* left out; its id still shows */ }
    }
  }));
  // union of ids that name each other
  const parent = new Map(want.map((id) => [id, id]));
  const find = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x; };
  for (const [id, v] of full) for (const a of Array.isArray(v.aliases) ? v.aliases : []) if (parent.has(a)) parent.set(find(a), find(id));
  const groups = new Map();
  for (const id of want) { const r = find(id); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(id); }
  const pref = (id) => (id.startsWith('GHSA-') ? 0 : id.startsWith('GO-') ? 2 : 1) - (full.has(id) && severityOf(full.get(id)) !== 'unrated' ? 3 : 0);
  const canon = new Map();
  for (const members of groups.values()) {
    const best = [...members].sort((a, b) => pref(a) - pref(b) || a.localeCompare(b))[0];
    for (const id of members) canon.set(id, best);
  }
  return { full, canon };
}

/**
 * Match packages to advisories.
 * @returns {{findings: Array<{k:'vuln', id, sev, pkg, v, fix}>, advisories: Object<id, slim>}}
 */
export function matchAdvisories(pkgs, hits, details) {
  const findings = [];
  const advisories = {};
  const seen = new Set();
  for (const p of pkgs) {
    for (const raw of hits.get(pkgKey(p)) ?? []) {
      const id = details.canon.get(raw) ?? raw;
      const k = `${p.name}|${p.v}|${id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const v = details.full.get(id) ?? details.full.get(raw);
      const slim = v ? slimAdvisory(v) : { s: null, sev: 'unrated', cve: null, aliases: [] };
      // fixes from every id of the same problem
      const fixes = [];
      for (const [other, c] of details.canon) if (c === id && details.full.has(other)) fixes.push(...fixesFor(details.full.get(other), p.eco, p.name));
      advisories[id] = slim;
      findings.push({ k: 'vuln', id, sev: slim.sev, pkg: p.name, v: p.v, fix: fixAbove(fixes, osvVersion(p)) });
    }
  }
  findings.sort((a, b) => SEV_RANK[b.sev] - SEV_RANK[a.sev] || a.id.localeCompare(b.id));
  return { findings, advisories };
}

// ---------------------------------------------------------------------------------------------- visible risks

// JSON-RPC namespaces a public endpoint should not serve. engine_ is the consensus-client port (should never be
// public), admin_/personal_/miner_ change the node or use its keys, debug_ allows heavy calls, txpool_ shows
// pending transactions (low).
export const RISKY_NAMESPACES = { engine: 'high', admin: 'high', personal: 'high', miner: 'high', clique: 'medium', debug: 'medium', txpool: 'low' };

/** Risks visible from outside, from one scan record. */
export function exposureOf(rec) {
  const s = rec?.scan;
  const out = [];
  if (!s?.ok) return out;
  if (rec.family === 'evm') {
    for (const m of s.rpcModules ?? []) if (RISKY_NAMESPACES[m]) out.push({ k: 'rpc', id: m, sev: RISKY_NAMESPACES[m] });
    if ((s.accounts ?? 0) > 0) out.push({ k: 'accounts', id: String(s.accounts), sev: 'high' });
  }
  return out;
}

/** Risks of the chain itself (not of one endpoint): few validators, stopped blocks. */
export function chainRisks(rec) {
  const s = rec?.scan;
  const out = [];
  if (!s?.ok) return out;
  if (s.nakamoto) {
    const h = s.nakamoto.halt;
    out.push({ k: 'nakamoto', id: `${h}/${s.nakamoto.control}`, sev: h <= 1 ? 'high' : h <= 3 ? 'medium' : 'low' });
  }
  if (s.live === 'stalled') out.push({ k: 'stalled', id: 'stalled', sev: 'medium' });
  return out;
}

/** The highest severity of a list of findings, or 'none'. */
export function levelOf(findings) {
  let best = -1;
  for (const f of findings) best = Math.max(best, SEV_RANK[f.sev] ?? 0);
  return best < 0 ? 'none' : Object.keys(SEV_RANK).find((k) => SEV_RANK[k] === best);
}

/**
 * The security record of one chain: {level, findings, versions}. `vulns` = this chain's advisory findings
 * (matchAdvisories), or null when the lookup did not run. `public` drops the per-endpoint exposure of chains that
 * are not ours (it goes to the chain's operators privately, not into a public list).
 */
export function securityOf(rec, vulns, { publish = false, own = false } = {}) {
  const versions = packagesOf(rec).map((p) => ({ pkg: p.name, v: p.v, ...(p.f ? { f: true } : {}), ...(p.eco ? {} : { n: true }) }));
  const findings = [...(vulns ?? []), ...((publish && !own) ? [] : exposureOf(rec)), ...chainRisks(rec)];
  findings.sort((a, b) => SEV_RANK[b.sev] - SEV_RANK[a.sev]);
  return { level: levelOf(findings), findings: findings.slice(0, 40), versions: versions.slice(0, 20), ...(vulns == null ? { lookup: false } : {}) };
}

/**
 * Look up every chain's packages in one go (the daily job), then build each chain's security record.
 * @returns {{sec: Map<key, record>, advisories: Object<id, slim>}}
 */
export async function securityAll(recs, { own = () => false, publish = true, ...opts } = {}) {
  const per = new Map(recs.map((r) => [r.key, packagesOf(r)]));
  let hits = null; let details = null;
  try {
    hits = await osvQuery([...per.values()].flat(), opts);
    details = await osvDetails([...hits.values()].flat(), opts);
  } catch { hits = null; }
  const sec = new Map();
  const advisories = {};
  for (const r of recs) {
    let vulns = null;
    if (hits) { const m = matchAdvisories(per.get(r.key), hits, details); vulns = m.findings; Object.assign(advisories, m.advisories); }
    sec.set(r.key, securityOf(r, vulns, { publish, own: own(r) }));
  }
  return { sec, advisories, lookup: Boolean(hits) };
}

/** One chain, live (the page's Scan button): the same lookup for this chain only. */
export async function securityLive(rec, opts = {}) {
  const pkgs = packagesOf(rec);
  try {
    const hits = await osvQuery(pkgs, opts);
    const details = await osvDetails([...hits.values()].flat(), opts);
    const m = matchAdvisories(pkgs, hits, details);
    return { ...securityOf(rec, m.findings), advisories: m.advisories };
  } catch {
    return { ...securityOf(rec, null), advisories: {} };
  }
}

// ---------------------------------------------------------------------------------------------- published shape

const STR = (v, max) => v == null || (typeof v === 'string' && v.length <= max);
const LEVELS = new Set(['high', 'medium', 'low', 'unrated', 'none']);
const KINDS = new Set(['vuln', 'rpc', 'accounts', 'nakamoto', 'stalled']);

/** Checks one chain's `sec` and the store's `advisories` (bounded sizes, expected values only). */
export function checkSecurity(sec, advisories, bad) {
  if (sec == null) return;
  if (!isObj(sec) || !LEVELS.has(sec.level)) bad('sec level');
  if (!Array.isArray(sec.findings) || sec.findings.length > 40) bad('sec findings');
  for (const f of sec.findings) {
    if (!isObj(f) || !KINDS.has(f.k) || !LEVELS.has(f.sev) || !STR(f.id, 64)) bad('sec finding');
    if (f.k === 'vuln' && (!ID_RE.test(f.id) || !STR(f.pkg, 120) || !STR(f.v, 64) || !STR(f.fix, 64) || !advisories?.[f.id])) bad(`sec vuln ${String(f.id).slice(0, 40)}`);
  }
  if (!Array.isArray(sec.versions) || sec.versions.length > 20 || sec.versions.some((x) => !isObj(x) || !STR(x.pkg, 120) || !STR(x.v, 64))) bad('sec versions');
}
export function checkAdvisories(advisories, bad) {
  if (advisories == null) return;
  if (!isObj(advisories) || Object.keys(advisories).length > 5000) bad('advisories');
  for (const [id, a] of Object.entries(advisories)) {
    if (!ID_RE.test(id) || !isObj(a) || !STR(a.s, 140) || !LEVELS.has(a.sev) || !STR(a.cve, 32)) bad(`advisory ${id.slice(0, 40)}`);
    if (!Array.isArray(a.aliases) || a.aliases.length > 6 || a.aliases.some((x) => !ID_RE.test(x))) bad(`advisory aliases ${id.slice(0, 40)}`);
  }
}
