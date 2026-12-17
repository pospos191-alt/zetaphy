// On-chain invariants of ZETAPHY's own deployed contracts, read from the chains every day (part of
// scripts/zetaphy-selfscan.js). The same properties the Foundry invariant suites check on a test EVM
// (zetaphy-create/audit/invariants/*.inv.t.sol), checked here on the real deployments:
//
//   Airdrop service (every chain in zetaphy-create/deployments/airdrop-service.json)
//   - the factory's and Multisend's runtime code hash is the one recorded at deployment;
//   - every campaign the factory lists is one it made (isCampaign);
//   - a campaign never pays more than its list: claimed at most total, claims at most entries;
//   - an aborted campaign paid no one;
//   - while open, a campaign still holds what it owes: balance >= total - claimed;
//   - Multisend holds no native coin (it forwards everything in the same call).
//   Safe tokens (ZETAPHY, zetaphy-create/deployments/3659.json)
//   - the factory's runtime code hash is the recorded one; every token it lists is marked as its own, names the
//     factory, has no owner, and a supply within the factory's cap.
//
// Read-only: eth_getCode, eth_getBalance, eth_call, eth_getBlockByNumber (src/chainscan.js rpcCall allows only read
// methods). A chain that does not answer is reported as not checked, never as a violation.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rpcCall } from '../src/chainscan.js';
import { keccak256 } from '../src/keccak.js';

/** Public RPCs used for reading (the same as zetaphy-hub/airdrop-service-core.js CHAINS). */
export const RPCS = {
  3659: 'https://rpc.sawasdeecoin.com',
  1: 'https://ethereum-rpc.publicnode.com',
  56: 'https://bsc-dataseed.bnbchain.org',
  8453: 'https://mainnet.base.org',
  42161: 'https://arb1.arbitrum.io/rpc',
  10: 'https://mainnet.optimism.io',
  137: 'https://polygon-bor-rpc.publicnode.com',
  43114: 'https://api.avax.network/ext/bc/C/rpc',
};
export const MAX_ITEMS = 200; // campaigns / tokens read per chain per day
const SAFE_TOKEN_CAP = 10n ** 15n * 10n ** 18n; // SafeTokenFactory.MAX_SUPPLY_WHOLE * 1e18

const utf8 = (s) => new TextEncoder().encode(s);
const hexToBytes = (h) => Uint8Array.from(String(h).replace(/^0x/, '').match(/.{2}/g) ?? [], (b) => parseInt(b, 16));
const toHex = (b) => `0x${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
export const codeHash = (code) => toHex(keccak256(hexToBytes(code)));
export const sel = (sig) => toHex(keccak256(utf8(sig))).slice(0, 10);
const word = (n) => BigInt(n).toString(16).padStart(64, '0');
const addrWord = (a) => String(a).replace(/^0x/, '').toLowerCase().padStart(64, '0');
const words = (hex) => String(hex ?? '').replace(/^0x/, '').match(/.{64}/g) ?? [];
const wordAddr = (w) => `0x${w.slice(24)}`;
const ZERO = '0x0000000000000000000000000000000000000000';

/** info() return data -> the fields the checks use; null when it is not that shape. */
export function readInfo(hex) {
  const w = words(hex);
  if (w.length < 12) return null;
  const big = (i) => BigInt(`0x${w[i]}`);
  return { token: wordAddr(w[0]), total: big(3), leaves: big(4), deadline: big(6), claimed: big(7), count: big(8), aborted: big(9) === 1n, balance: big(10) };
}

/**
 * The invariants of one campaign (pure; tests call it). `now` is the chain's latest block time (seconds).
 * @returns Array<{what, result, sev}> (only the broken ones; empty when all hold)
 */
export function campaignViolations(info, now) {
  const out = [];
  const add = (what, result, sev = 'high') => out.push({ what, result, sev });
  if (info.claimed > info.total) add('claimed at most total', `claimed ${info.claimed} > total ${info.total}`);
  if (info.count > info.leaves) add('claims at most list entries', `${info.count} claims > ${info.leaves} entries`);
  if (info.aborted && (info.count !== 0n || info.claimed !== 0n)) add('an aborted campaign paid no one', `aborted with ${info.count} claims, ${info.claimed} paid`);
  const open = !info.aborted && BigInt(now) < info.deadline;
  if (open && info.claimed <= info.total && info.balance < info.total - info.claimed) {
    // Native coin can only be added to a contract, never taken, so a shortfall is a bug. A token's own balanceOf can
    // change under it (rebasing, a blacklist), so a token shortfall is reported without raising the alert.
    add('open campaign holds what it owes', `balance ${info.balance} < owed ${info.total - info.claimed}${info.token === ZERO ? '' : ' (token: its own balanceOf may have changed)'}`, info.token === ZERO ? 'high' : 'medium');
  }
  return out;
}

/** All checks on one chain. */
export async function checkChain({ chainId, rpc, airdrop, safeTokens }, opts = {}) {
  const checks = [];
  const add = (what, result, sev = 'ok') => checks.push({ what, result, sev });
  const call = (to, data) => rpcCall(rpc, 'eth_call', [{ to, data }, 'latest'], opts);
  let now;
  try {
    const b = await rpcCall(rpc, 'eth_getBlockByNumber', ['latest', false], opts);
    now = Number(BigInt(b.timestamp));
  } catch (e) {
    add('chain answers', `no (${String(e?.message ?? e).slice(0, 60)}): not checked today`, 'info');
    return { chainId, checks };
  }
  const sameCode = async (name, address, expected) => {
    const code = await rpcCall(rpc, 'eth_getCode', [address, 'latest'], opts);
    if (!code || code === '0x') { add(`${name} code`, `no code at ${address} (recorded as deployed)`, 'high'); return false; }
    const h = codeHash(code);
    add(`${name} code`, h === expected.toLowerCase() ? 'the recorded code' : `code hash ${h} is not the recorded ${expected}`, h === expected.toLowerCase() ? 'ok' : 'high');
    return h === expected.toLowerCase();
  };
  try {
    if (airdrop) {
      if (await sameCode('AirdropFactory', airdrop.factory, airdrop.factoryHash)) {
        const n = Number(BigInt(await call(airdrop.factory, sel('campaignCount()'))));
        let broken = 0;
        for (let i = 0; i < Math.min(n, MAX_ITEMS); i++) {
          const c = wordAddr(words(await call(airdrop.factory, sel('campaignAt(uint256)') + word(i)))[0] ?? '0'.repeat(64));
          const mine = BigInt(await call(airdrop.factory, sel('isCampaign(address)') + addrWord(c))) === 1n;
          if (!mine) { add(`campaign ${c}`, 'listed by the factory but isCampaign is false', 'high'); broken++; continue; }
          const info = readInfo(await call(c, sel('info()')));
          if (!info) { add(`campaign ${c}`, 'info() did not answer in the expected shape', 'high'); broken++; continue; }
          for (const v of campaignViolations(info, now)) { add(`campaign ${c}: ${v.what}`, v.result, v.sev); broken++; }
        }
        add('airdrop campaigns', `${Math.min(n, MAX_ITEMS)} of ${n} checked${n > MAX_ITEMS ? ' (the rest another day)' : ''}; ${broken ? `${broken} broken` : 'all invariants hold'}`, broken || n > MAX_ITEMS ? 'info' : 'ok');
      }
      if (await sameCode('Multisend', airdrop.multisend, airdrop.multisendHash)) {
        const bal = BigInt(await rpcCall(rpc, 'eth_getBalance', [airdrop.multisend, 'latest'], opts));
        // Anyone can force coin onto a contract (selfdestruct), so this is a sign to look, not proof of a bug.
        add('Multisend holds no native coin', bal === 0n ? 'none held' : `${bal} held`, bal === 0n ? 'ok' : 'medium');
      }
    }
    if (safeTokens && await sameCode('SafeTokenFactory', safeTokens.factory, safeTokens.hash)) {
      const n = Number(BigInt(await call(safeTokens.factory, sel('allTokensLength()'))));
      let broken = 0;
      for (let i = 0; i < Math.min(n, MAX_ITEMS); i++) {
        const t = wordAddr(words(await call(safeTokens.factory, sel('allTokens(uint256)') + word(i)))[0] ?? '0'.repeat(64));
        const bad = (what, result) => { add(`token ${t}: ${what}`, result, 'high'); broken++; };
        if (BigInt(await call(safeTokens.factory, sel('isSafeToken(address)') + addrWord(t))) !== 1n) bad('isSafeToken', 'false for a listed token');
        const f = wordAddr(words(await call(t, sel('factory()')))[0] ?? '0'.repeat(64));
        if (f !== safeTokens.factory.toLowerCase()) bad('factory()', `names ${f}`);
        const o = wordAddr(words(await call(t, sel('owner()')))[0] ?? '1'.repeat(64));
        if (o !== ZERO) bad('owner()', `is ${o}, not the zero address`);
        const s = BigInt(await call(t, sel('totalSupply()')));
        if (s > SAFE_TOKEN_CAP) bad('supply within the cap', `${s} > ${SAFE_TOKEN_CAP}`);
      }
      add('safe tokens', `${Math.min(n, MAX_ITEMS)} of ${n} checked; ${broken ? `${broken} broken` : 'all invariants hold'}`, broken || n > MAX_ITEMS ? 'info' : 'ok');
    }
  } catch (e) {
    add('reading stopped', `${String(e?.message ?? e).slice(0, 80)}: the rest not checked today`, 'info');
  }
  return { chainId, checks };
}

/** What to check, from the deployment records in the repository. */
export function targets(root, rpcs = RPCS) {
  const out = new Map();
  const get = (id) => { if (!out.has(id)) out.set(id, { chainId: id, rpc: rpcs[id] }); return out.get(id); };
  try {
    const a = JSON.parse(readFileSync(join(root, 'zetaphy-create/deployments/airdrop-service.json'), 'utf8'));
    for (const id of Object.keys(a.chains ?? {}).map(Number)) {
      get(id).airdrop = { factory: a.factory.address, factoryHash: a.factory.runtimeCodeHash, multisend: a.multisend.address, multisendHash: a.multisend.runtimeCodeHash };
    }
  } catch { /* no record */ }
  try {
    const s = JSON.parse(readFileSync(join(root, 'zetaphy-create/deployments/3659.json'), 'utf8'));
    if (s.safeTokenFactory) get(Number(s.chainId)).safeTokens = { factory: s.safeTokenFactory, hash: s.runtimeCodeHash };
  } catch { /* no record */ }
  return [...out.values()].filter((t) => t.rpc).sort((x, y) => x.chainId - y.chainId);
}

export async function checkInvariants({ root, rpcs = RPCS, fetchImpl = globalThis.fetch } = {}) {
  return Promise.all(targets(root, rpcs).map((t) => checkChain(t, { fetchImpl })));
}
