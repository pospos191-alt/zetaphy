// Airdrop service (airdrop-service.html), pure parts: reading a creator's list (address, amount), the Merkle tree of
// zetaphy-create/contracts/portable/AirdropCampaign.sol (the leaf and pairs of ZtphyMerkleDistributor), the canonical
// list file the creator publishes and its check against the campaign on chain, and the calls to AirdropFactory,
// AirdropCampaign, Multisend and ERC-20 tokens. keccak is passed in (bytes -> 32 bytes), so the same code runs in the
// page (neuro/src/keccak.js) and in the tests (zetaphy-create/test/airdrop-service.test.js checks it against the
// contracts on an in-memory EVM). docs/AIRDROP-SERVICE.md.

const strip = (h) => String(h).replace(/^0x/, '');
export const word = (n) => BigInt(n).toString(16).padStart(64, '0');
const addrWord = (a) => strip(a).toLowerCase().padStart(64, '0');
const hexToBytes = (h) => Uint8Array.from(strip(h).match(/.{2}/g) ?? [], (b) => parseInt(b, 16));
const bytesToHex = (b) => `0x${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
const utf8 = (s) => new TextEncoder().encode(s);

/** The service's contracts: same address on every EVM chain (CREATE2 through the standard deployer 0x4e59…956C,
 *  salt 0). A chain has the service when the code at `factory` hashes to `factoryCodeHash` (checked by the page). */
export const SERVICE = {
  create2Deployer: '0x4e59b44847b379578588920cA78FbF26c0B4956C',
  factory: '0x627d17CF5c98A9cfa445E4A927fA2Dd6758Ec296',
  factoryCodeHash: '0xce2fc0f5df376876299e84e192f9294928bc358d0df497000912f0f7383fac4b',
  multisend: '0xf5Eb6438ef610C0f929574f935e2fd24AADa81a7',
  multisendCodeHash: '0x312beb8f2131a8cc23513af8fc8b333860a5d36cc94742c5ef0084154884ae25',
};

export const LIMITS = { maxRows: 50_000, pushBatch: 500, minDays: 1, maxDays: 730, maxStartDays: 90, maxUri: 256 };

/** Chains the page knows (a public RPC for reading before a wallet is connected; the wallet is used to send). Any
 *  other EVM chain works from the wallet alone: the page reads the chain id from it. */
export const CHAINS = [
  { id: 3659, key: 'zetaphy', neuro: 'zetaphy', name: 'ZETAPHY', symbol: 'ZTPHY', rpc: 'https://rpc.sawasdeecoin.com', explorer: null },
  { id: 1, key: 'ethereum', neuro: 'eth', name: 'Ethereum', symbol: 'ETH', rpc: 'https://ethereum-rpc.publicnode.com', explorer: 'https://etherscan.io' },
  { id: 56, key: 'bsc', neuro: 'bsc', name: 'BNB Smart Chain', symbol: 'BNB', rpc: 'https://bsc-dataseed.bnbchain.org', explorer: 'https://bscscan.com' },
  { id: 8453, key: 'base', neuro: 'base', name: 'Base', symbol: 'ETH', rpc: 'https://mainnet.base.org', explorer: 'https://basescan.org' },
  { id: 42161, key: 'arbitrum', neuro: 'arbitrum', name: 'Arbitrum One', symbol: 'ETH', rpc: 'https://arb1.arbitrum.io/rpc', explorer: 'https://arbiscan.io' },
  { id: 10, key: 'optimism', name: 'OP Mainnet', symbol: 'ETH', rpc: 'https://mainnet.optimism.io', explorer: 'https://optimistic.etherscan.io' },
  { id: 137, key: 'polygon', name: 'Polygon PoS', symbol: 'POL', rpc: 'https://polygon-bor-rpc.publicnode.com', explorer: 'https://polygonscan.com' },
  { id: 43114, key: 'avalanche', name: 'Avalanche C-Chain', symbol: 'AVAX', rpc: 'https://api.avax.network/ext/bc/C/rpc', explorer: 'https://snowtrace.io' },
];
/** `neuro`: the chain's key in Neuro (zetaphy-neuro/src/chains.js), for its own reading and its report link. */
export const chainById = (id) => CHAINS.find((c) => c.id === Number(id)) ?? null;

export const SEL = {
  create: '0x99df43fd',      // create(address,bytes32,uint256,uint256,uint64,uint64,string)
  campaignsOf: '0x7a99574a', // campaignsOf(address)
  isCampaign: '0xe2714e1b',  // isCampaign(address)
  campaignCount: '0x7274e30d',
  claim: '0x2e7ba6ef',       // claim(uint256,address,uint256,bytes32[])
  info: '0x370158ea',        // info()
  isClaimed: '0x9e34070f',   // isClaimed(uint256)
  sweep: '0x35faa416',
  abort: '0x35a063b4',
  sendNative: '0x318adb8b',  // sendNative(address[],uint256[])
  sendToken: '0x0a333a0f',   // sendToken(address,address[],uint256[])
  approve: '0x095ea7b3',
  allowance: '0xdd62ed3e',
  balanceOf: '0x70a08231',
  decimals: '0x313ce567',
  symbol: '0x95d89b41',
  name: '0x06fdde03',
};

export const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(String(a));
export const ZERO = '0x0000000000000000000000000000000000000000';

/** EIP-55 checksum form of an address. */
export function checksum(keccak, address) {
  const a = strip(address).toLowerCase();
  const h = bytesToHex(keccak(utf8(a))).slice(2);
  return `0x${[...a].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join('')}`;
}
/** A mixed-case address must carry a correct checksum (a typo in one character is caught); all-lower/upper passes. */
export function addressOk(keccak, address) {
  if (!isAddr(address)) return false;
  const body = strip(address);
  if (body === body.toLowerCase() || body === body.toUpperCase()) return true;
  return checksum(keccak, address) === `0x${body}`;
}

/** "12.5" with `decimals` -> base units (bigint); null when not a plain positive decimal number that fits. */
export function parseAmount(text, decimals) {
  const s = String(text).trim().replace(/_/g, '');
  const m = /^(\d{1,40})(?:\.(\d{1,36}))?$/.exec(s);
  if (!m || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) return null;
  const frac = m[2] ?? '';
  if (frac.length > decimals) return null;
  const v = BigInt(m[1]) * 10n ** BigInt(decimals) + BigInt((frac + '0'.repeat(decimals)).slice(0, decimals) || '0');
  return v > 0n && v < 2n ** 128n ? v : null;
}
/** base units -> "12.5" */
export function formatAmount(v, decimals) {
  const b = BigInt(v);
  const d = 10n ** BigInt(decimals);
  const frac = (b % d).toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${b / d}${frac ? `.${frac}` : ''}`;
}

/** The creator's list: one "address,amount" per line (comma, semicolon, tab or spaces; amounts in whole coins,
 *  e.g. 12.5). A first line without an address is a header; blank lines and lines starting with # are skipped.
 *  Returns { rows: [{address, amount}], errors: [{line, code}] } with codes bad-address, bad-checksum,
 *  bad-amount, duplicate, too-many, empty. */
export function parseList(text, decimals, keccak) {
  const rows = [];
  const errors = [];
  const seen = new Map();
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/[,;\t ]+/).filter(Boolean);
    if (!rows.length && !errors.length && !/^0x/i.test(parts[0] ?? '')) continue; // header
    const [address, amount, ...rest] = parts;
    const n = i + 1;
    if (!isAddr(address) || rest.length || /^0x0{40}$/i.test(address)) { errors.push({ line: n, code: 'bad-address' }); continue; }
    if (!addressOk(keccak, address)) { errors.push({ line: n, code: 'bad-checksum' }); continue; }
    const v = parseAmount(amount ?? '', decimals);
    if (v === null) { errors.push({ line: n, code: 'bad-amount' }); continue; }
    const k = address.toLowerCase();
    if (seen.has(k)) { errors.push({ line: n, code: 'duplicate', first: seen.get(k) }); continue; }
    seen.set(k, n);
    rows.push({ address: k, amount: v });
  }
  if (rows.length > LIMITS.maxRows) errors.push({ line: 0, code: 'too-many' });
  if (!rows.length && !errors.length) errors.push({ line: 0, code: 'empty' });
  return { rows, errors };
}

/** keccak256(bytes.concat(keccak256(abi.encode(index, account, amount)))), the contract's leafOf. */
export function leafOf(keccak, index, account, amount) {
  return keccak(keccak(hexToBytes(`${word(index)}${addrWord(account)}${word(amount)}`)));
}
const lessBytes = (a, b) => { for (let i = 0; i < 32; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
function pair(keccak, a, b) {
  const both = new Uint8Array(64);
  if (lessBytes(a, b)) { both.set(a); both.set(b, 32); } else { both.set(b); both.set(a, 32); }
  return keccak(both);
}

/** Rows -> the tree: index = position after sorting by lower-case address (so the same list always gives the
 *  same root, whatever its order). { root, total, count, entries: [{index, address, amount}], layers }. */
export function buildTree(keccak, rows) {
  if (!rows.length) throw new Error('empty');
  const entries = rows.map((r) => ({ address: String(r.address).toLowerCase(), amount: BigInt(r.amount) }))
    .sort((x, y) => (x.address < y.address ? -1 : x.address > y.address ? 1 : 0))
    .map((r, index) => ({ index, ...r }));
  for (let i = 1; i < entries.length; i++) if (entries[i].address === entries[i - 1].address) throw new Error('duplicate');
  const layers = [entries.map((e) => leafOf(keccak, e.index, e.address, e.amount))];
  while (layers.at(-1).length > 1) {
    const prev = layers.at(-1);
    const next = [];
    for (let i = 0; i < prev.length; i += 2) next.push(i + 1 < prev.length ? pair(keccak, prev[i], prev[i + 1]) : prev[i]);
    layers.push(next);
  }
  const total = entries.reduce((s, e) => s + e.amount, 0n);
  return { root: bytesToHex(layers.at(-1)[0]), total, count: entries.length, entries, layers };
}

/** The claim of an address: { index, amount, proof } or null. */
export function proofFor(tree, address) {
  const k = String(address).toLowerCase();
  const e = tree.entries.find((x) => x.address === k);
  if (!e) return null;
  const proof = [];
  for (let l = 0, i = e.index; l < tree.layers.length - 1; l++, i >>= 1) {
    const sib = i ^ 1;
    if (sib < tree.layers[l].length) proof.push(bytesToHex(tree.layers[l][sib]));
  }
  return { index: e.index, amount: e.amount, proof };
}

/** The root a proof leads to (the contract's verifyProof without the comparison). */
export function rootOf(keccak, index, account, amount, proof) {
  let h = leafOf(keccak, index, account, amount);
  for (const p of proof) h = pair(keccak, h, hexToBytes(p));
  return bytesToHex(h);
}

/** The list file the creator publishes (at listURI): "index,address,amount" with amounts in base units. */
export const LIST_HEADER = 'index,address,amount';
export function listFile(tree) {
  return `${LIST_HEADER}\n${tree.entries.map((e) => `${e.index},${e.address},${e.amount}`).join('\n')}\n`;
}

/** A downloaded list file -> the tree, checked line by line (strict: the exact format listFile writes). Throws
 *  Error('bad-list'). */
export function readListFile(keccak, text) {
  const lines = String(text).replace(/\r/g, '').split('\n');
  while (lines.length && lines.at(-1) === '') lines.pop();
  if (lines[0] !== LIST_HEADER || lines.length < 2 || lines.length - 1 > LIMITS.maxRows) throw new Error('bad-list');
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const m = /^(0|[1-9]\d{0,5}),(0x[0-9a-f]{40}),([1-9]\d{0,38})$/.exec(lines[i]); // no leading zeros: one file, one form
    if (!m || Number(m[1]) !== i - 1) throw new Error('bad-list');
    rows.push({ address: m[2], amount: BigInt(m[3]) });
  }
  const tree = buildTree(keccak, rows);
  if (tree.entries.some((e, i) => e.address !== rows[i].address)) throw new Error('bad-list'); // not in canonical order
  return tree;
}

/** Does a downloaded list match the campaign (decodeInfo)? 'ok' or the first thing that differs. */
export function checkList(tree, info) {
  if (tree.root.toLowerCase() !== String(info.root).toLowerCase()) return 'root';
  if (tree.total !== BigInt(info.total)) return 'total';
  if (tree.count !== Number(info.count)) return 'count';
  return 'ok';
}

/** Push mode: rows in batches of at most `size` (one transaction each). */
export function batches(rows, size = LIMITS.pushBatch) {
  const out = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

// ---- calls ----
const addrArray = (xs) => `${word(xs.length)}${xs.map(addrWord).join('')}`;
const uintArray = (xs) => `${word(xs.length)}${xs.map(word).join('')}`;

export function encodeCreate({ token, root, total, count, start, deadline, uri }) {
  const u = bytesToHex(utf8(uri)).slice(2);
  const padded = u.padEnd(Math.ceil(u.length / 64) * 64, '0');
  return `${SEL.create}${addrWord(token)}${strip(root).padStart(64, '0')}${word(total)}${word(count)}${word(start)}${word(deadline)}${word(7 * 32)}${word(u.length / 2)}${padded}`;
}
export const encodeClaim = (index, account, amount, proof) =>
  `${SEL.claim}${word(index)}${addrWord(account)}${word(amount)}${word(128)}${word(proof.length)}${proof.map((p) => strip(p)).join('')}`;
export function encodeSendNative(to, amounts) {
  const a = addrArray(to);
  return `${SEL.sendNative}${word(64)}${word(64 + a.length / 2)}${a}${uintArray(amounts)}`;
}
export function encodeSendToken(token, to, amounts) {
  const a = addrArray(to);
  return `${SEL.sendToken}${addrWord(token)}${word(96)}${word(96 + a.length / 2)}${a}${uintArray(amounts)}`;
}
export const encodeAddr = (sel, a) => `${sel}${addrWord(a)}`;
export const encodeApprove = (spender, amount) => `${SEL.approve}${addrWord(spender)}${word(amount)}`;
export const encodeAllowance = (owner, spender) => `${SEL.allowance}${addrWord(owner)}${addrWord(spender)}`;
export const encodeIsClaimed = (index) => `${SEL.isClaimed}${word(index)}`;

const words = (hex) => strip(hex).match(/.{64}/g) ?? [];
export const decodeUint = (hex) => { const w = words(hex); if (!w.length) throw new Error('bad-return'); return BigInt(`0x${w[0]}`); };
export const decodeBool = (hex) => decodeUint(hex) === 1n;
const wordAddr = (w) => `0x${w.slice(24)}`;
function dynBytes(hex, offsetBytes) {
  const h = strip(hex);
  const at = offsetBytes * 2;
  const len = Number(BigInt(`0x${h.slice(at, at + 64)}`));
  if (len > 4096) throw new Error('bad-return');
  return hexToBytes(h.slice(at + 64, at + 64 + len * 2));
}
/** string, or a bytes32 name (old tokens); text is cleaned to printable characters for display. */
export function decodeText(hex) {
  const h = strip(hex);
  let bytes;
  if (h.length === 64) bytes = hexToBytes(h).filter((b) => b !== 0);
  else bytes = dynBytes(h, Number(BigInt(`0x${h.slice(0, 64)}`)));
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, '').slice(0, 64);
}
export function decodeAddresses(hex) {
  const w = words(hex);
  const off = Number(BigInt(`0x${w[0]}`)) / 32;
  const n = Number(BigInt(`0x${w[off]}`));
  if (n > 10_000) throw new Error('bad-return');
  return w.slice(off + 1, off + 1 + n).map(wordAddr);
}
export function decodeInfo(hex) {
  const w = words(hex);
  if (w.length < 12) throw new Error('bad-return');
  const big = (i) => BigInt(`0x${w[i]}`);
  return {
    token: wordAddr(w[0]), creator: wordAddr(w[1]), root: `0x${w[2]}`, total: big(3), count: Number(big(4)),
    start: Number(big(5)), deadline: Number(big(6)), claimed: big(7), claimCount: Number(big(8)), aborted: big(9) === 1n,
    balance: big(10), uri: new TextDecoder().decode(dynBytes(hex, Number(big(11)))),
  };
}

/** The state of a campaign at `now` (unix seconds): upcoming, open, ended, aborted. */
export function stateOf(info, now) {
  if (info.aborted) return 'aborted';
  if (now < info.start) return 'upcoming';
  if (now >= info.deadline) return 'ended';
  return 'open';
}

/** A list URL the page may download: the same rule as the factory (https:// or ipfs://, printable, no quotes);
 *  ipfs:// is read through a public gateway. */
export function listUrlOk(uri) {
  const u = String(uri);
  if (u.length < 9 || u.length > LIMITS.maxUri || !/^(https:\/\/|ipfs:\/\/)/.test(u)) return false;
  return [...u].every((c) => c.charCodeAt(0) > 0x20 && c.charCodeAt(0) < 0x7f && !`"'<>\\\``.includes(c));
}
export const fetchUrlOf = (uri) => (String(uri).startsWith('ipfs://') ? `https://ipfs.io/ipfs/${String(uri).slice(7)}` : String(uri));

/** The campaign link: ?chain=<id>&c=<address> */
export function campaignLink(base, chainId, campaign) { return `${base}?chain=${Number(chainId)}&c=${String(campaign).toLowerCase()}`; }
export function readLink(search) {
  const q = new URLSearchParams(search);
  const chain = Number(q.get('chain'));
  const c = q.get('c') ?? '';
  return Number.isSafeInteger(chain) && chain > 0 && isAddr(c) ? { chainId: chain, campaign: c.toLowerCase() } : null;
}

/** Neuro's reading of the token (report.analysis: { level, findings }) decides whether this page lets a campaign be
 *  made for it: a high level blocks; medium must be acknowledged first; no code (not a token) blocks. */
export function tokenGate(analysis) {
  const findings = Array.isArray(analysis?.findings) ? analysis.findings : [];
  if (findings.some((f) => f?.id === 'no-code')) return 'block';
  if (analysis?.level === 'high' || findings.some((f) => f?.severity === 'high')) return 'block';
  if (analysis?.level === 'medium' || findings.some((f) => f?.severity === 'medium')) return 'warn';
  return 'ok';
}

export const hex = { bytesToHex, hexToBytes };

/** CampaignCreated(address indexed campaign, address indexed creator, address indexed token, …) */
export const CAMPAIGN_CREATED = '0xfda1458e0640b14076bbef89f8d7c7566266a3226a217fc971b26169c0b17a98';
/** The new campaign's address from the create transaction's receipt (the factory's own log only), or null. */
export function campaignFromReceipt(receipt, factory = SERVICE.factory) {
  if (!receipt || (receipt.status !== '0x1' && receipt.status !== 1)) return null;
  const log = (receipt.logs ?? []).find((l) => String(l.address).toLowerCase() === factory.toLowerCase()
    && String(l.topics?.[0]).toLowerCase() === CAMPAIGN_CREATED && l.topics.length === 4);
  return log ? `0x${strip(log.topics[1]).slice(24)}` : null;
}
