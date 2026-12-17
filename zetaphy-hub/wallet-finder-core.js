// wallet-finder-core.js: the "Find wallets" mode of airdrop-service.html, without the page. It finds wallets that hold
// or use a coin, filters out what is plainly not one person's wallet (a reason for each), and turns the rest into an
// airdrop list. Three sources:
//   A  this chain's ERC-20 Transfer logs, read in the browser through the chain's RPC (eth_getLogs in block ranges that
//      halve when the node refuses), then each address's current balanceOf. Native coin holders cannot be listed from
//      logs, so A is for tokens.
//   B  Google BigQuery (Ethereum's public dataset), run by the user in their own Google Cloud project (1 TB of queries a
//      month is free): this file writes the SQL, the user pastes the CSV back, the page reads the balances.
//   C  a Cosmos chain's holders of a denom (REST denom_owners, page by page), module accounts removed, and addresses
//      turned into 0x… (the same 20 bytes, as on ZETAPHY) so the list works with the EVM airdrop.
// The filter ("Neuro"): contracts, busy addresses (exchanges, bots: too many transfers in the window), dust, and groups
// first funded by the same address within a short time (zetaphy-neuro/graph/cluster.js clusterByFunder, passed in).
// It is a heuristic: it misses some farms and can catch real people; every removal shows its reason.
// Pure: the RPC / REST calls are passed in. Tested in test/wallet-finder.test.mjs.

export const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export const FIND = { maxLogs: 200_000, maxCandidates: 20_000, startChunk: 5_000, batch: 20, maxPages: 200, maxBlocks: 5_000_000 };
const ZERO = '0x0000000000000000000000000000000000000000';
const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(String(a));
const lc = (a) => String(a).toLowerCase();
const hexN = (n) => `0x${BigInt(n).toString(16)}`;
const topicAddr = (t) => lc(`0x${String(t).slice(-40)}`);

// ---------------------------------------------------------------- A: Transfer logs
/**
 * Read the token's Transfer logs in [fromBlock, toBlock]. `rpc(method, params)` is one JSON-RPC call.
 * Ranges start at `chunk` blocks and halve when the node refuses (too many results, range too wide), down to one block;
 * after a success they grow back. Stops at `maxLogs` logs (then `truncated` and `scannedTo` say where).
 * @returns {Promise<{seen: Map<string,{address,txs,funder,fundedBlock}>, logs:number, scannedTo:number, truncated:boolean}>}
 *   `txs` counts the address's transfers of this token in the window (in and out); `funder` is the first address that
 *   sent it this token in the window (a mint, from 0x0, is not a funder).
 */
export async function scanTransfers(rpc, { token, fromBlock, toBlock, chunk = FIND.startChunk, maxLogs = FIND.maxLogs, onProgress = () => {} }) {
  if (!isAddr(token)) throw new Error('bad-token');
  const from = Number(fromBlock), to = Number(toBlock);
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to < from) throw new Error('bad-range');
  const seen = new Map();
  const touch = (a) => { let s = seen.get(a); if (!s) { s = { address: a, txs: 0, funder: null, fundedBlock: null }; seen.set(a, s); } return s; };
  let size = Math.max(1, chunk), at = from, logs = 0;
  while (at <= to) {
    const end = Math.min(to, at + size - 1);
    let got;
    try {
      got = await rpc('eth_getLogs', [{ address: token, topics: [TRANSFER_TOPIC], fromBlock: hexN(at), toBlock: hexN(end) }]);
      if (!Array.isArray(got)) throw new Error('bad-logs');
    } catch (e) {
      if (size === 1) throw e;
      size = Math.max(1, Math.floor(size / 2));
      continue;
    }
    for (const l of got) {
      if (!Array.isArray(l.topics) || l.topics.length !== 3) continue; // ERC-721 has the id as a 4th topic
      const a = topicAddr(l.topics[1]), b = topicAddr(l.topics[2]);
      const block = Number(BigInt(l.blockNumber ?? hexN(end)));
      if (a !== ZERO) touch(a).txs++;
      if (b !== ZERO) {
        const r = touch(b);
        r.txs++;
        if (a !== ZERO && a !== b && (r.fundedBlock === null || block < r.fundedBlock)) { r.funder = a; r.fundedBlock = block; }
      }
    }
    logs += got.length;
    onProgress({ at: end, from, to, logs, wallets: seen.size });
    if (logs >= maxLogs) return { seen, logs, scannedTo: end, truncated: true };
    at = end + 1;
    size = Math.min(chunk, size * 2);
  }
  return { seen, logs, scannedTo: to, truncated: false };
}

/** A block's time, estimated between two known blocks (the window's ends): enough for "funded within N hours". */
export function blockTime(block, a, b) {
  if (block == null) return null;
  if (b.number === a.number) return a.time;
  return Math.round(a.time + ((block - a.number) * (b.time - a.time)) / (b.number - a.number));
}

/** Current balances: balanceOf(token) or, with token null, the native balance. `batch` at a time. */
export async function readBalances(rpc, token, addresses, { batch = FIND.batch, onProgress = () => {} } = {}) {
  const out = new Map();
  for (let i = 0; i < addresses.length; i += batch) {
    const part = addresses.slice(i, i + batch);
    const got = await Promise.all(part.map((a) => (token
      ? rpc('eth_call', [{ to: token, data: `0x70a08231${lc(a).slice(2).padStart(64, '0')}` }, 'latest'])
      : rpc('eth_getBalance', [a, 'latest'])).then((h) => BigInt(h && h !== '0x' ? String(h).slice(0, 66) : 0)).catch(() => null)));
    part.forEach((a, j) => out.set(lc(a), got[j]));
    onProgress({ done: Math.min(addresses.length, i + batch), of: addresses.length });
  }
  return out;
}

/** Which addresses are contracts (code on chain). An EIP-7702-delegated account (code 0xef0100…) is a person's key: not a contract. */
export async function contractsAmong(rpc, addresses, { batch = FIND.batch } = {}) {
  const out = new Set();
  for (let i = 0; i < addresses.length; i += batch) {
    const part = addresses.slice(i, i + batch);
    const codes = await Promise.all(part.map((a) => rpc('eth_getCode', [a, 'latest']).catch(() => '0x')));
    part.forEach((a, j) => { const c = lc(codes[j] ?? '0x'); if (c !== '0x' && c !== '0x0' && !c.startsWith('0xef0100')) out.add(lc(a)); });
  }
  return out;
}

// ---------------------------------------------------------------- B: BigQuery
export const BQ_DATASET = 'bigquery-public-data.crypto_ethereum';
/**
 * SQL for Google BigQuery's public Ethereum dataset: the addresses that moved `token` (or, with no token, sent
 * transactions) in the last `months`, with how often (`txs`), the first address that sent each one ETH in the window
 * (`funder`, `funded_at`) and how busy that funder was (`funder_txs`). Contracts are left out. The page then reads
 * today's balances itself. Only literal, checked values go into the text.
 */
export function bigQuerySql({ token = null, months = 6, maxTxs = 5000, limit = 20000 } = {}) {
  if (token != null && !isAddr(token)) throw new Error('bad-token');
  const m = Math.trunc(Number(months)), x = Math.trunc(Number(maxTxs)), n = Math.trunc(Number(limit));
  if (!(m >= 1 && m <= 36) || !(x >= 1 && x <= 1e7) || !(n >= 1 && n <= FIND.maxCandidates)) throw new Error('bad-number');
  const since = `TIMESTAMP(DATE_SUB(CURRENT_DATE(), INTERVAL ${m} MONTH))`;
  const moved = token
    ? `  SELECT address, COUNT(*) AS txs FROM (
    SELECT from_address AS address FROM \`${BQ_DATASET}.token_transfers\`
    WHERE block_timestamp >= ${since} AND token_address = '${lc(token)}'
    UNION ALL
    SELECT to_address FROM \`${BQ_DATASET}.token_transfers\`
    WHERE block_timestamp >= ${since} AND token_address = '${lc(token)}'
  ) GROUP BY address`
    : `  SELECT from_address AS address, COUNT(*) AS txs FROM \`${BQ_DATASET}.transactions\`
  WHERE block_timestamp >= ${since} AND receipt_status = 1
  GROUP BY address`;
  return `-- ZETAPHY wallet finder (airdrop-service.html, "Find wallets", source B). Run it in your own Google Cloud project:
-- console.cloud.google.com/bigquery. The first 1 TB of queries each month is free. Before you run it, set
-- More > Query settings > Advanced > "Maximum bytes billed" (e.g. 100 GB) so a mistake fails instead of billing,
-- and check the editor's estimate. A ${m}-month window reads roughly ${Math.max(5, m * 4)} GB (more for a very busy token).
-- Then Save results > CSV, and load the file on the page. Columns: address, txs, funder, funded_at, funder_txs.
WITH moved AS (
${moved}
),
active AS (
  SELECT a.address, a.txs FROM moved AS a
  LEFT JOIN \`${BQ_DATASET}.contracts\` AS c ON c.address = a.address
  WHERE c.address IS NULL AND a.address != '${ZERO}' AND a.txs <= ${x}
),
funding AS (
  SELECT t.to_address AS address,
    ARRAY_AGG(STRUCT(t.from_address AS funder, t.block_timestamp AS at) ORDER BY t.block_timestamp LIMIT 1)[OFFSET(0)] AS first
  FROM \`${BQ_DATASET}.transactions\` AS t
  JOIN active AS a ON a.address = t.to_address
  WHERE t.block_timestamp >= ${since} AND t.value > 0 AND t.receipt_status = 1
  GROUP BY address
),
funders AS (
  SELECT from_address AS funder, COUNT(*) AS funder_txs FROM \`${BQ_DATASET}.transactions\`
  WHERE block_timestamp >= ${since} AND from_address IN (SELECT first.funder FROM funding)
  GROUP BY funder
)
SELECT a.address, a.txs, f.first.funder AS funder, f.first.at AS funded_at, s.funder_txs
FROM active AS a
LEFT JOIN funding AS f ON f.address = a.address
LEFT JOIN funders AS s ON s.funder = f.first.funder
ORDER BY a.txs DESC
LIMIT ${n};
`;
}

/** BigQuery's time text ("2026-03-04 05:06:07 UTC", ISO, or unix seconds) -> unix seconds; null if unreadable. */
export function parseTime(s) {
  const v = String(s ?? '').trim();
  if (!v) return null;
  if (/^\d{9,11}$/.test(v)) return Number(v);
  const ms = Date.parse(v.replace(' UTC', 'Z').replace(/^(\d{4}-\d\d-\d\d) /, '$1T'));
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

/**
 * The CSV saved from BigQuery: a header naming the columns (address required; txs, funder, funded_at, funder_txs
 * optional, any order), one wallet per line. Returns { rows: [{address, txs, funder, fundedAt, funderTxs}], errors: [{line, code}] }.
 */
export function parseFinderCsv(text) {
  const lines = String(text).split(/\r?\n/);
  const rows = [], errors = [], seen = new Set();
  let cols = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(',').map((p) => p.trim().replace(/^"|"$/g, ''));
    if (!cols) {
      cols = Object.fromEntries(parts.map((p, j) => [p.toLowerCase(), j]));
      if (!('address' in cols)) return { rows, errors: [{ line: i + 1, code: 'no-header' }] };
      continue;
    }
    const get = (k) => (k in cols ? parts[cols[k]] ?? '' : '');
    const a = get('address');
    if (!isAddr(a)) { errors.push({ line: i + 1, code: 'bad-address' }); continue; }
    if (seen.has(lc(a))) continue;
    seen.add(lc(a));
    const num = (s) => (/^\d+$/.test(s) ? Number(s) : null);
    const f = get('funder');
    rows.push({ address: lc(a), txs: num(get('txs')), funder: isAddr(f) ? lc(f) : null, fundedAt: parseTime(get('funded_at')), funderTxs: num(get('funder_txs')) });
    if (rows.length > FIND.maxCandidates) { errors.push({ line: i + 1, code: 'too-many' }); break; }
  }
  if (!cols) errors.push({ line: 0, code: 'no-header' });
  else if (!rows.length && !errors.length) errors.push({ line: 0, code: 'empty' });
  return { rows, errors };
}

// ---------------------------------------------------------------- C: Cosmos holders
const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
function polymod(values) {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) { const top = chk >>> 25; chk = ((chk & 0x1ffffff) << 5) ^ v; for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= G[i]; }
  return chk;
}
/** zetaphy1… / cosmos1… -> 0x… (the same 20 bytes); null when not a 20-byte bech32 account. */
export function bech32ToHex(s) {
  const v = String(s).toLowerCase();
  const pos = v.lastIndexOf('1');
  if (pos < 1 || pos + 7 > v.length || v.length > 90) return null;
  const hrp = v.slice(0, pos);
  const data = [...v.slice(pos + 1)].map((c) => CHARSET.indexOf(c));
  if (data.some((d) => d < 0)) return null;
  if (polymod([...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31), ...data]) !== 1) return null;
  let acc = 0, bits = 0;
  const out = [];
  for (const d of data.slice(0, -6)) { acc = (acc << 5) | d; bits += 5; while (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); } }
  if (bits >= 5 || ((acc << (8 - bits)) & 255)) return null;
  return out.length === 20 ? `0x${out.map((b) => b.toString(16).padStart(2, '0')).join('')}` : null;
}

/**
 * Every holder of `denom` from a Cosmos REST endpoint, page by page (next_key), at most `maxPages` pages of 1000.
 * Module accounts (staking pools, fee collector, bridges) are removed with that reason. `getJson(url)` is passed in.
 * @returns {Promise<{rows: Array<{address, account, amount: bigint}>, removed: Array<{address, reason, detail}>, truncated: boolean}>}
 *   `address` is the 0x form (null if the account is not 20 bytes), `account` the chain's own form.
 */
export async function cosmosHolders(getJson, rest, denom, { maxPages = FIND.maxPages, onProgress = () => {} } = {}) {
  if (!/^https:\/\/[^\s]+$/.test(String(rest)) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(String(rest))) throw new Error('bad-rest');
  if (!/^[a-zA-Z][a-zA-Z0-9/:._-]{1,127}$/.test(String(denom))) throw new Error('bad-denom');
  const base = String(rest).replace(/\/+$/, '');
  const mods = await getJson(`${base}/cosmos/auth/v1beta1/module_accounts`).catch(() => ({ accounts: [] }));
  const modName = new Map((mods.accounts ?? []).map((a) => [a.base_account?.address ?? a.address, a.name ?? 'module']));
  const rows = [], removed = [];
  let key = null, pages = 0;
  do {
    const q = `pagination.limit=1000${key ? `&pagination.key=${encodeURIComponent(key)}` : ''}`;
    const j = await getJson(`${base}/cosmos/bank/v1beta1/denom_owners/${encodeURIComponent(denom)}?${q}`);
    for (const o of j.denom_owners ?? []) {
      const amount = BigInt(o.balance?.amount ?? 0);
      if (modName.has(o.address)) { removed.push({ address: o.address, reason: 'module', detail: modName.get(o.address) }); continue; }
      rows.push({ address: bech32ToHex(o.address), account: o.address, amount });
    }
    key = j.pagination?.next_key || null;
    pages++;
    onProgress({ pages, holders: rows.length });
  } while (key && pages < maxPages);
  return { rows, removed, truncated: Boolean(key) };
}

// ---------------------------------------------------------------- the filter
/**
 * Filter candidates. rows: [{address, amount (bigint|null), txs?, funder?, fundedAt? (unix s), funderTxs?}].
 * opts: min (bigint, base units: below it is dust), maxTxs (more transfers in the window = busy: exchange, bot),
 * contracts (Set of 0x addresses), group (smallest same-funder group removed; 0 = off), windowSec (funded within this
 * long of each other), exclude (Set). `cluster` is zetaphy-neuro/graph/cluster.js clusterByFunder.
 * A group keeps its first-funded wallet; the rest go, with the funder as the reason. A funder that is busy (an exchange
 * pays out to thousands of unrelated people) or a contract never links anyone.
 * @returns {{kept: object[], removed: Array<{address, reason, detail}>, groups: Array<{source, members}>}}
 *   reasons: no-address, zero, excluded, contract, busy, dust, group
 */
export function filterWallets(rows, { min = 0n, maxTxs = Infinity, contracts = new Set(), group = 3, windowSec = 86_400, exclude = new Set() } = {}, cluster = null) {
  const removed = [];
  let kept = [];
  for (const r of rows) {
    const a = r.address ? lc(r.address) : null;
    const why = !a ? ['no-address', r.account ?? ''] : exclude.has(a) ? ['excluded', ''] : contracts.has(a) ? ['contract', '']
      : r.txs != null && r.txs > maxTxs ? ['busy', String(r.txs)] : r.amount != null && r.amount <= 0n ? ['zero', '']
        : r.amount != null && r.amount < min ? ['dust', String(r.amount)] : null;
    if (why) removed.push({ address: a ?? r.account, reason: why[0], detail: why[1] });
    else kept.push({ ...r, address: a });
  }
  const groups = [];
  if (group >= 2 && cluster) {
    const busyFunder = (r) => (r.funderTxs != null && r.funderTxs > maxTxs) || contracts.has(r.funder) || exclude.has(r.funder);
    // Split each funder's wallets into runs funded within windowSec of the previous one: a run is a candidate group.
    const byFunder = new Map();
    for (const r of kept) if (r.funder && r.funder !== r.address && !busyFunder(r)) { if (!byFunder.has(r.funder)) byFunder.set(r.funder, []); byFunder.get(r.funder).push(r); }
    const walks = [];
    for (const [f, list] of byFunder) {
      list.sort((x, y) => (x.fundedAt ?? 0) - (y.fundedAt ?? 0));
      let run = 0, prev = null;
      for (const r of list) {
        if (prev != null && r.fundedAt != null && r.fundedAt - prev > windowSec) run++;
        prev = r.fundedAt ?? prev;
        walks.push({ start: r.address, hops: [{ from: `${f}#${run}`, hop: 1 }] });
      }
    }
    const order = new Map(kept.map((r) => [r.address, r]));
    const drop = new Map();
    for (const g of cluster(walks, { minSize: group })) {
      const source = g.source.split('#')[0];
      const members = [...g.members].sort((x, y) => (order.get(x)?.fundedAt ?? 0) - (order.get(y)?.fundedAt ?? 0) || (x < y ? -1 : 1));
      groups.push({ source, members });
      for (const m of members.slice(1)) drop.set(m, `${source} (${members.length})`);
    }
    kept = kept.filter((r) => { if (!drop.has(r.address)) return true; removed.push({ address: r.address, reason: 'group', detail: drop.get(r.address) }); return false; });
  }
  return { kept, removed, groups };
}

/** How many removals per reason, for the page's summary. */
export function reasonCounts(removed) {
  const out = {};
  for (const r of removed) out[r.reason] = (out[r.reason] ?? 0) + 1;
  return out;
}

// ---------------------------------------------------------------- the airdrop list
/**
 * Amounts for the kept wallets, in the airdrop coin's base units: `equal` gives `each` to everyone; `share` splits
 * `total` by each wallet's balance (rounded down), at most `cap` each when cap > 0 (what a cap cuts off is not given
 * to others). Wallets that would get 0 are left out. @returns {Array<{address, amount: bigint}>}
 */
export function allocate(kept, { mode = 'equal', each = 0n, total = 0n, cap = 0n } = {}) {
  if (mode === 'equal') return each > 0n ? kept.map((r) => ({ address: r.address, amount: each })) : [];
  const sum = kept.reduce((s, r) => s + (r.amount && r.amount > 0n ? r.amount : 0n), 0n);
  if (sum === 0n || total <= 0n) return [];
  const out = [];
  for (const r of kept) {
    if (!r.amount || r.amount <= 0n) continue;
    let v = (total * r.amount) / sum;
    if (cap > 0n && v > cap) v = cap;
    if (v > 0n) out.push({ address: r.address, amount: v });
  }
  return out;
}

/** The airdrop list text ("address,amount" in whole coins) for the create / send-now list. */
export function listText(rows, decimals, checksum = (a) => a) {
  const d = 10n ** BigInt(decimals);
  const fmt = (v) => { const f = (v % d).toString().padStart(decimals, '0').replace(/0+$/, ''); return `${v / d}${f ? `.${f}` : ''}`; };
  return rows.map((r) => `${checksum(r.address)},${fmt(r.amount)}`).join('\n');
}
