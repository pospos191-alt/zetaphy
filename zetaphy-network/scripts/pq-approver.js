#!/usr/bin/env node
// The PQ approver (src/pqapprover.js, contracts/PQApprovalIsm.sol): the post-quantum half of the Saphan vaults' ISM.
// It watches each route's origin chain (BSC, Base) for messages our synthetic sends to its vault on ZETAPHY, checks
// each one (src/pqapprover.js decideInbound), and approves its id on the PQApprovalIsm as a native ML-DSA-44 account:
// the approve() transaction is a MsgEVMCall the chain checks with ML-DSA, so no ECDSA key can approve anything.
// Run it on a machine that is not the sentry (the Neuro validator's VM), with its own ML-DSA seed.
//
//   ZETAPHY_HOME=/etc/pq-approver node scripts/pq-approver.js address                              [อ่าน] its 0x / zetaphy1 address
//   ZETAPHY_HOME=/etc/pq-approver node scripts/pq-approver.js activate                             [เปลี่ยนเชน] one 0-value tx to itself: its ML-DSA key goes on chain
//   ZETAPHY_HOME=/etc/pq-approver node scripts/pq-approver.js check --ism 0x<PQApprovalIsm>         [อ่าน] approver? native ML-DSA?
//   ZETAPHY_HOME=/etc/pq-approver node scripts/pq-approver.js run --ism 0x… --state /var/lib/pq-approver/state.json [--once] [--pause ms] [--from-<route> <block>]
//     progress is saved after every block range; --pause (default 250 ms) spaces the getLogs calls for public RPCs
//
// The seed: ZETAPHY_HOME/pq.seed (wallet page's seed backup file works too); it is never created here (keygen: the
// wallet page, or `node cli.js pq native` with ZETAPHY_HOME set). The account needs a little ZTPHY for gas.
// env ZETAPHY_RPC, <ROUTE>_RPC override the config's RPC lists.
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Contract, Interface, getAddress, zeroPadValue, parseEther } from 'ethers';
import * as M from '../src/saphanmainnet.js';
import { providerFor } from './saphan.js';
import { decideInbound } from '../src/pqapprover.js';
import { EVENTS } from '../src/neurovalidator.js';

export const ISM = new Interface(['function approve(bytes32 id)', 'function approvedBy(bytes32 id, address who) view returns (bool)', 'function isApprover(address) view returns (bool)',
  'function approversAndThreshold() view returns (address[], uint8)']);
const THREATS = new Interface(['function isContractHeld(address who) view returns (bool, uint8)']);
const VAULT = ['function originToken() view returns (address)'];
const T = (s) => new Date().toISOString().slice(0, 19) + 'Z ' + s;
/** EVM gas of approve(): a fixed limit (a first approval writes one slot and logs one event). */
export const APPROVE_GAS = 120_000n;

/** The routes the approver watches, from the committed config and state: origin mailbox, synthetic, vault, limits. */
export function routesOf({ cfg = M.loadMainnet(), state = M.loadState() } = {}) {
  return M.routeNames(cfg).map((n) => [n, M.deployedRoute(cfg, state, n), M.route(cfg, n)]).filter(([, d]) => d).map(([name, d, R]) => ({
    name, synthetic: getAddress(d.synthetic), vault: getAddress(d.vault), domain: R.domain, chainId: R.chainId, rpc: R.rpc, mailbox: getAddress(R.core.mailbox),
    reorgPeriod: R.reorgPeriod ?? 1, chunk: Math.min(Number(R.indexChunk ?? 1000), 1999), fromBlock: Number(d.fromBlock ?? 0),
    releaseDailyLimit: parseEther(String(R.limits.releaseDailyLimit)),
  }));
}

/** The last block to read on an origin chain: its finalized block, or head - reorgPeriod. */
async function safeHead(p, reorgPeriod) {
  if (reorgPeriod === 'finalized') return (await p.getBlock('finalized')).number;
  return (await p.getBlockNumber()) - Number(reorgPeriod);
}

/**
 * One pass over every route: new Dispatch events of the synthetic to ZETAPHY up to the safe head, plus the messages
 * still waiting (a Neuro hold), each decided and, if it passes and is not approved yet, approved with ML-DSA.
 *   origin(route) -> provider; zp: ZETAPHY provider; submitter: pqSubmitter; me: its 0x address; ism: PQApprovalIsm
 * Each route on its own: one whose RPC fails (a public RPC's rate limit) is reported in `failed` and onRouteError(route,
 * error) is called (main then tries that chain's next RPC); the other routes still run in the same pass.
 * Returns { state, approved: [id], refused: [{ id, reason }], waiting: [id], failed: [{ route, error }] }.
 */
export async function approvePass({ routes, origin, zp, submitter, me, ism, threats = null, zetaphy, state = {}, log = () => {}, onProgress = () => {}, onRouteError = () => {}, pause = 0 }) {
  const st = { routes: { ...(state.routes ?? {}) } };
  const approved = [], refused = [], waiting = [], failed = [];
  const dispatchTopic = EVENTS.getEvent('Dispatch').topicHash;
  for (const r of routes) try {
    const rs = st.routes[r.name] ?? { next: r.fromBlock, waiting: [] };
    const p = await origin(r);
    const head = await safeHead(p, r.reorgPeriod);
    const stillWaiting = [];
    /** Decides and (if it passes) approves each item; a held one is kept for the next pass. */
    const handle = async (items) => {
      for (const item of items) {
        const rc = await p.getTransactionReceipt(item.tx);
        const sent = (rc?.logs ?? []).filter((l) => getAddress(l.address) === r.synthetic)
          .map((l) => { try { const e = EVENTS.parseLog(l); return e?.name === 'Sent' ? { args: e.args, address: l.address } : null; } catch { return null; } }).filter(Boolean);
        const held = {};
        if (threats) {
          for (const e of sent) for (const a of [e.args.sender, e.args.to]) {
            const out = await zp.call({ to: threats, data: THREATS.encodeFunctionData('isContractHeld', [a]) });
            if (THREATS.decodeFunctionResult('isContractHeld', out)[0]) held[getAddress(a).toLowerCase()] = true;
          }
        }
        const d = decideInbound(item.message, { route: r, zetaphy, sent, held });
        if (!d.approve) {
          if (d.wait) { stillWaiting.push(item); waiting.push(item.tx); }
          else refused.push({ tx: item.tx, reason: d.reason });
          log(T(`${r.name} tx ${item.tx}: NOT approved: ${d.reason}${d.wait ? ' (re-checked every pass)' : ''}`));
          continue;
        }
        const done = ISM.decodeFunctionResult('approvedBy', await zp.call({ to: ism, data: ISM.encodeFunctionData('approvedBy', [d.id, me]) }))[0];
        if (done) continue;
        const res = await submitter.callEVM({ to: ism, data: ISM.encodeFunctionData('approve', [d.id]), evmGasLimit: APPROVE_GAS });
        await submitter.confirm(res);
        approved.push(d.id);
        log(T(`${r.name} message ${d.id}: approved with ML-DSA-44 (tx ${res.txHash}; ${d.amount} wei to ${d.to})`));
      }
    };
    // Progress is kept after every chunk: a pass that fails half way (a public RPC's rate limit) resumes where it
    // stopped instead of rescanning from the last fully successful pass. The held items are kept until re-checked.
    const keep = (next) => { st.routes[r.name] = { next, waiting: [...stillWaiting, ...pending] }; onProgress(st); };
    let pending = [...rs.waiting];
    await handle(rs.waiting);
    pending = [];
    keep(rs.next);
    for (let a = rs.next; a <= head; a += r.chunk) {
      const b = Math.min(head, a + r.chunk - 1);
      if (pause && a !== rs.next) await new Promise((ok) => setTimeout(ok, pause));
      const logs = await p.getLogs({ address: r.mailbox, topics: [dispatchTopic, zeroPadValue(r.synthetic, 32), zeroPadValue('0x' + zetaphy.domain.toString(16).padStart(8, '0'), 32)], fromBlock: a, toBlock: b });
      await handle(logs.map((lg) => ({ tx: lg.transactionHash, message: EVENTS.parseLog(lg).args.message })));
      keep(b + 1);
    }
    keep(Math.max(rs.next, head + 1));
  } catch (e) {
    const error = e.shortMessage ?? e.message;
    failed.push({ route: r.name, error });
    log(T(`${r.name}: route failed at block ${st.routes[r.name]?.next ?? r.fromBlock}: ${error}`));
    onRouteError(r, e);
  }
  return { state: st, approved, refused, waiting, failed };
}

function args(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; else o._.push(argv[i]);
  return o;
}

async function main() {
  const o = args(process.argv.slice(2));
  const cmd = o._[0];
  const { HOME } = await import('../src/keys.js');
  const seed = ['pq.seed', 'pq.seed.json'].map((f) => join(HOME, f)).find((f) => existsSync(f));
  if (!seed) throw new Error(`no ML-DSA seed in ${HOME} (set ZETAPHY_HOME to the folder holding pq.seed): nothing created`);
  const { loadOrCreatePq } = await import('../src/pq.js');
  const { pqSubmitter } = await import('../src/pqsubmit.js');
  const { pqAddress } = await import('../src/pqtx.js');
  const key = loadOrCreatePq(join(HOME, 'pq.seed'));
  const addr = pqAddress(key.publicKeyBytes, 'zetaphy');
  if (cmd === 'address') return console.log(`${addr.hex} ${addr.bech32}`);
  const cfg = M.loadMainnet();
  const zp = await providerFor(process.env.ZETAPHY_RPC || cfg.zetaphy.rpc.join(','), cfg.zetaphy.chainId);
  const comet = process.env.ZETAPHY_COMET_RPC;
  const { cometTxResult } = await import('../src/pqsubmit.js');
  const submitter = pqSubmitter({ rpcCall: (m, p) => zp.send(m, p), publicKey: key.publicKeyBytes, sign: key.signBytes, chainId: cfg.zetaphy.cosmosChainId, ...(comet ? { txResult: cometTxResult(comet) } : {}) });
  if (cmd === 'activate') {
    const before = await zp.send('zetaphy_pqAccount', [addr.hex]);
    if (before.exists && before.pubKeyType) return console.log(`${addr.hex}: already on chain (key ${before.pubKeyType}): nothing sent`);
    const res = await submitter.callEVM({ to: addr.hex, data: '0x', evmGasLimit: 30_000n });
    await submitter.confirm(res);
    const a = await zp.send('zetaphy_pqAccount', [addr.hex]);
    return console.log(`${addr.hex}: tx ${res.txHash}; on chain ${a.exists}, key ${a.pubKeyType}`);
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(String(o.ism ?? ''))) throw new Error('--ism 0x<PQApprovalIsm>');
  const ism = getAddress(o.ism);
  const acct = await zp.send('zetaphy_pqAccount', [addr.hex]);
  const isApprover = ISM.decodeFunctionResult('isApprover', await zp.call({ to: ism, data: ISM.encodeFunctionData('isApprover', [addr.hex]) }))[0];
  const [list, t] = ISM.decodeFunctionResult('approversAndThreshold', await zp.call({ to: ism, data: ISM.encodeFunctionData('approversAndThreshold') }));
  console.log(T(`approver ${addr.hex} (${addr.bech32}): on chain ${acct.exists ? `yes, key ${acct.pubKeyType}` : 'NO (send it ZTPHY first)'}; approver of ${ism}: ${isApprover} (${list.length} approvers, threshold ${t})`));
  if (acct.exists && acct.pubKeyType !== 'mldsa44') throw new Error(`${addr.hex} is not a native ML-DSA account (key ${acct.pubKeyType})`);
  if (cmd === 'check') return;
  if (cmd !== 'run') throw new Error('usage: address | activate | check --ism 0x… | run --ism 0x… [--state file] [--once] [--pause ms] [--from-<route> <block>]');
  if (!isApprover) throw new Error(`${addr.hex} is not an approver of ${ism} yet (governance: setApprovers)`);
  const routes = routesOf({ cfg }).map((r) => (o[`from-${r.name}`] ? { ...r, fromBlock: Number(o[`from-${r.name}`]) } : r));
  // the vault's origin token (ZETAPHY's ZTPHY precompile): a message naming another token is refused
  for (const r of routes) r.originToken = getAddress(await new Contract(r.vault, VAULT, zp).originToken());
  // per chain: its RPC list (env <ROUTE>_RPC first), turned one step after each failure, so a rate-limited public RPC
  // is not asked again and again while the others are free
  const providers = {}, turn = {};
  const rpcsOf = (r) => (process.env[`${r.name.toUpperCase()}_RPC`] || r.rpc.join(',')).split(',').map((u) => u.trim()).filter(Boolean);
  const origin = async (r) => {
    if (providers[r.name]) return providers[r.name];
    const list = rpcsOf(r), k = (turn[r.name] ?? 0) % list.length;
    return (providers[r.name] = await providerFor([...list.slice(k), ...list.slice(0, k)].join(','), r.chainId));
  };
  const onRouteError = (r) => { providers[r.name]?.destroy?.(); delete providers[r.name]; turn[r.name] = (turn[r.name] ?? 0) + 1; };
  const sp = o.state ?? '/var/lib/pq-approver/state.json';
  let state = existsSync(sp) ? JSON.parse(readFileSync(sp, 'utf8')) : {};
  const every = Number(o.every ?? 20) * 1000;
  for (;;) {
    const save = (s2) => { state = s2; mkdirSync(dirname(sp), { recursive: true }); writeFileSync(sp + '.tmp', JSON.stringify(s2)); renameSync(sp + '.tmp', sp); };
    try {
      const res = await approvePass({ routes, origin, zp, submitter, me: addr.hex, ism, threats: cfg.zetaphy.threats ? getAddress(cfg.zetaphy.threats) : null,
        zetaphy: { domain: cfg.zetaphy.domain, chainId: cfg.zetaphy.chainId }, state, log: (m) => console.log(m), onProgress: save, onRouteError, pause: Number(o.pause ?? 250) });
      save(res.state);
      if (res.approved.length || res.refused.length || res.failed.length) console.log(T(`pass: approved ${res.approved.length}, refused ${res.refused.length}, waiting ${res.waiting.length}${res.failed.length ? `, failed ${res.failed.map((f) => f.route).join(' ')}` : ''}`));
    } catch (e) { console.log(T(`pass failed: ${e.shortMessage ?? e.message}`)); }
    if (o.once) return;
    await new Promise((r) => setTimeout(r, every));
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(`error: ${e.message}`); process.exit(1); });
