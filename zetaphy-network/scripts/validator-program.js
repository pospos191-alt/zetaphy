#!/usr/bin/env node
// ZETAPHY validator delegation program (docs/VALIDATOR-PROGRAM.md): which validators the community fund delegates to,
// decided only by rules read from the chain (zetaphy-chain/mainnet/zetaphy_3659-1/validator-program.json), never by
// hand. Reads the public REST and JSON-RPC; signs and sends nothing. Prints each validator's result and, for the ones
// that pass, the `gov.sh delegate` lines the fund's signers run.
//
//   node scripts/validator-program.js [--rest https://rpc.sawasdeecoin.com/rest] [--rpc https://rpc.sawasdeecoin.com]
//                                     [--config <file>] [--json]                                       [อ่าน]
//   node scripts/validator-program.js prove <zetaphyvaloper1…>   on a Neuro runner's machine: its worker key signs that
//                                     it runs for that validator (the proof goes in the config's runnerProofs)  [อ่าน]
//
// Rules: bonded and not jailed; uptime over the slashing window; bonded for at least N days (from its signing start
// height); commission and its max change rate under the caps; self-delegation at least N ZTPHY; under the voting-power
// share cap; not on the exclude list (the project's own validator). Extra delegation for an operator account that is
// quantum-locked to an ML-DSA controller, and for a Neuro runner whose WorkerReputation score passes the minimum.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { verifyMessage, getAddress } from 'ethers';
import { createHash } from 'node:crypto';
import { fromBech32, toBech32 } from '../src/pqtx.js';

const CFG = new URL('../../zetaphy-chain/mainnet/zetaphy_3659-1/validator-program.json', import.meta.url);
const STATE = JSON.parse(readFileSync(new URL('../../zetaphy-launch/state/3659.contracts.json', import.meta.url), 'utf8'));
export const WORKER_REPUTATION = STATE.contracts.workerReputation;
export const SCORE_OF = '0x133af456'; // scoreOf(address): keccak256 selector, checked in test/validatorprogram.test.js
const ZTPHY = 10n ** 18n;

/** What a Neuro runner's worker key signs to count for a validator (EIP-191 personal_sign). */
export const proofMessage = (worker, operator) => `ZETAPHY validator program: Neuro runner ${getAddress(worker)} runs for validator ${operator}`;
/** The runner workers proven for each operator: { operator: [0xworker…] } from cfg.runnerProofs (bad proofs dropped). */
export function provenRunners(cfg) {
  const out = {};
  for (const p of cfg.runnerProofs ?? []) {
    try {
      if (getAddress(verifyMessage(proofMessage(p.worker, p.operator), p.signature)) !== getAddress(p.worker)) continue;
    } catch { continue; }
    (out[p.operator] ??= []).push(getAddress(p.worker));
  }
  return out;
}

/** Fixed-point decimal string ("0.050000000000000000") -> number. */
const dec = (s) => Number(s);
/** The consensus address (zetaphyvalcons1…) of an ed25519 consensus key: sha256(pubkey)[:20]. */
export function valconsOf(pubkey) {
  if (pubkey?.['@type'] !== '/cosmos.crypto.ed25519.PubKey') return null;
  const raw = Buffer.from(pubkey.key, 'base64');
  if (raw.length !== 32) return null;
  return toBech32(createHash('sha256').update(raw).digest().subarray(0, 20), 'zetaphyvalcons');
}
/** The operator's account (zetaphy1…) and its 0x form, from zetaphyvaloper1…. */
export function operatorAccount(valoper) {
  const bytes = fromBech32(valoper, 'zetaphyvaloper');
  return { bech32: toBech32(bytes, 'zetaphy'), hex: '0x' + Buffer.from(bytes).toString('hex') };
}

/**
 * The rules applied to one validator. v: a staking validator; info: its signing info (or null); window: the slashing
 * signed_blocks_window; totalTokens: all bonded tokens; started: { days } since its signing start (or null);
 * selfDelegation: its operator's own bond in azetaphy (BigInt, or null); extra: { quantumLocked, runnerScore }.
 * Returns { ok, reasons[], amountZtphy, bonus[] }.
 */
export function evaluate(v, { info, window, totalTokens, started, selfDelegation, extra = {} }, cfg) {
  const r = cfg.rules; const reasons = [];
  if (cfg.excludeOperators.includes(v.operator_address)) reasons.push('the project\'s own validator');
  if (v.jailed) reasons.push('jailed');
  if (v.status !== 'BOND_STATUS_BONDED') reasons.push('not in the active set');
  if (!info) reasons.push('no signing info (uptime cannot be read)');
  else {
    const missed = Number(info.missed_blocks_counter ?? 0);
    const uptime = 1 - missed / Number(window);
    if (uptime < r.minUptime) reasons.push(`uptime ${(uptime * 100).toFixed(2)}% < ${r.minUptime * 100}%`);
  }
  if (!started || started.days < r.minBondedDays) reasons.push(`signing for ${started ? started.days.toFixed(1) : '?'} days < ${r.minBondedDays}`);
  const rate = dec(v.commission?.commission_rates?.rate ?? '1');
  const maxChange = dec(v.commission?.commission_rates?.max_change_rate ?? '1');
  if (rate > dec(r.maxCommission)) reasons.push(`commission ${(rate * 100).toFixed(1)}% > ${dec(r.maxCommission) * 100}%`);
  if (maxChange > dec(r.maxCommissionChangeRate)) reasons.push(`max commission change ${(maxChange * 100).toFixed(1)}%/day > ${dec(r.maxCommissionChangeRate) * 100}%`);
  const share = Number(BigInt(v.tokens)) / Number(totalTokens || 1n);
  if (share >= r.maxVotingPowerShare) reasons.push(`voting power ${(share * 100).toFixed(1)}% ≥ ${r.maxVotingPowerShare * 100}%`);
  if (selfDelegation == null || selfDelegation < BigInt(r.minSelfDelegationZtphy) * ZTPHY) reasons.push(`self-delegation under ${r.minSelfDelegationZtphy} ZTPHY`);
  const bonus = [];
  let amount = BigInt(cfg.delegationZtphy.base);
  if (extra.quantumLocked) { bonus.push('quantum-locked operator'); amount += BigInt(cfg.delegationZtphy.quantumLocked); }
  if ((extra.runnerScore ?? 0) >= cfg.minRunnerScore) { bonus.push(`Neuro runner (score ${extra.runnerScore})`); amount += BigInt(cfg.delegationZtphy.neuroRunner); }
  return { ok: reasons.length === 0, reasons, bonus, amountZtphy: reasons.length ? 0n : amount };
}

/** Reads the chain and applies the rules to every validator. get(path) -> JSON (REST); rpc(method, params) -> result. */
export async function run({ get, rpc, cfg, now = Date.now() }) {
  const [vals, params, infos, latest] = await Promise.all([
    get('/cosmos/staking/v1beta1/validators?pagination.limit=500'),
    get('/cosmos/slashing/v1beta1/params'),
    get('/cosmos/slashing/v1beta1/signing_infos?pagination.limit=500'),
    get('/cosmos/base/tendermint/v1beta1/blocks/latest'),
  ]);
  const window = Number(params.params.signed_blocks_window);
  const byCons = new Map((infos.info ?? []).map((i) => [i.address, i]));
  const bonded = vals.validators.filter((v) => v.status === 'BOND_STATUS_BONDED');
  const totalTokens = bonded.reduce((a, v) => a + BigInt(v.tokens), 0n);
  const latestHeight = Number(latest.block.header.height);
  const latestTime = Date.parse(latest.block.header.time);
  const proven = provenRunners(cfg);
  const scoreOf = async (hex) => {
    try { return Number(BigInt(await rpc('eth_call', [{ to: WORKER_REPUTATION, data: SCORE_OF + hex.slice(2).toLowerCase().padStart(64, '0') }, 'latest']))); } catch { return 0; }
  };
  const out = [];
  for (const v of vals.validators) {
    const info = byCons.get(valconsOf(v.consensus_pubkey)) ?? null;
    let started = null;
    if (info) {
      const h = Math.max(1, Number(info.start_height));
      const b = h >= latestHeight ? latest : await get(`/cosmos/base/tendermint/v1beta1/blocks/${h}`).catch(() => null);
      if (b) started = { days: (Math.min(now, latestTime) - Date.parse(b.block.header.time)) / 86400000 };
    }
    const acct = operatorAccount(v.operator_address);
    const self = await get(`/cosmos/staking/v1beta1/validators/${v.operator_address}/delegations/${acct.bech32}`).catch(() => null);
    const selfDelegation = self?.delegation_response?.balance?.amount != null ? BigInt(self.delegation_response.balance.amount) : null;
    let quantumLocked = false; let runnerScore = 0;
    try { quantumLocked = Boolean((await rpc('zetaphy_pqAccount', [acct.bech32]))?.quantumLockedTo); } catch { /* old node: no bonus */ }
    // the operator account itself, or a runner worker that proved (signed) it runs for this validator
    for (const w of [acct.hex, ...(proven[v.operator_address] ?? [])]) runnerScore = Math.max(runnerScore, await scoreOf(w));
    const res = evaluate(v, { info, window, totalTokens, started, selfDelegation, extra: { quantumLocked, runnerScore } }, cfg);
    out.push({ moniker: v.description?.moniker ?? '', operator: v.operator_address, ...res });
  }
  const picked = out.filter((x) => x.ok).sort((a, b) => Number(b.amountZtphy - a.amountZtphy) || a.operator.localeCompare(b.operator)).slice(0, cfg.maxValidatorsPerRound);
  return { results: out, picked };
}

/** The gov.sh lines for the picked validators: from the fund's multisig, unsigned (its members sign each). */
export function delegationCommands(picked, cfg) {
  return picked.map((x, i) => `bash ~/gov.sh --from ${cfg.fund} --generate-only delegate-${i + 1}.json delegate ${x.operator} ${x.amountZtphy} ${cfg.fund}`);
}

async function main(argv) {
  if (argv[0] === 'prove') {
    const operator = String(argv[1] ?? '');
    fromBech32(operator, 'zetaphyvaloper'); // throws on a bad address
    const { HOME, loadOrCreateKey } = await import('../src/keys.js');
    if (!existsSync(join(HOME, 'worker.key')) && !existsSync(join(HOME, 'worker.key.json'))) throw new Error(`no runner key in ${HOME}: on the Neuro runner's machine run: sudo -u zetaphy-runner env ZETAPHY_HOME=/var/lib/zetaphy-runner node /opt/zetaphy/zetaphy-network/scripts/validator-program.js prove <zetaphyvaloper1…>`);
    const { wallet } = loadOrCreateKey();
    const proof = { operator, worker: wallet.address, signature: await wallet.signMessage(proofMessage(wallet.address, operator)) };
    console.log(JSON.stringify(proof));
    console.log('paste this line into the validator program application; it proves this runner runs for that validator and reveals no key');
    return;
  }
  const o = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[i + 1]?.startsWith('--') || argv[i + 1] == null ? true : argv[++i];
  const rest = String(o.rest ?? 'https://rpc.sawasdeecoin.com/rest').replace(/\/$/, '');
  const rpcUrl = String(o.rpc ?? 'https://rpc.sawasdeecoin.com');
  const cfg = JSON.parse(readFileSync(o.config ? String(o.config) : CFG, 'utf8'));
  const get = async (p) => { const r = await fetch(rest + p); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.json(); };
  let id = 0;
  const rpc = async (method, params) => {
    const r = await fetch(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
    const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result;
  };
  const { results, picked } = await run({ get, rpc, cfg });
  if (o.json) { console.log(JSON.stringify({ results, picked }, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2)); return; }
  for (const x of results) console.log(`${x.ok ? 'PASS' : 'no  '} ${x.moniker || '(no name)'} ${x.operator}${x.ok ? ` -> ${x.amountZtphy} ZTPHY${x.bonus.length ? ` (${x.bonus.join(', ')})` : ''}` : `: ${x.reasons.join('; ')}`}`);
  console.log(picked.length ? `\nthe fund (${cfg.fund}, a multisig) delegates: each line writes one unsigned transaction for its members to sign:` : '\nno validator passes this round');
  for (const l of delegationCommands(picked, cfg)) console.log(l);
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) main(process.argv.slice(2)).catch((e) => { console.error(`error: ${e.message}`); process.exit(1); });
