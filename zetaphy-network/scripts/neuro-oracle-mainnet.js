// Neuro Oracle on MAINNET: ZETAPHY's Neuro threat flags readable by any contract on BNB Chain (56) and Base (8453).
//
//   ZETAPHY (3659)                                                        BNB Chain / Base
//   ThreatRegistry --read by--> NeuroOracleSender 0xbf78…4f7A --Hyperlane--> NeuroOracle (this script deploys it)
//                               (deployed 2026-11-29, governance:            verified by the ISM of OUR validators that
//                                the ZETAPHY timelock, no receiver yet)       already guards the Saphan route there
//
// The receiver reuses what each Saphan route already has on its chain: the official Hyperlane Mailbox, our validators'
// ISM (the route's roles step), the route's timelock as governance and its multisig as guardian (it can only pause).
// Nobody can write a flag on the far side: handle() accepts only the Mailbox, origin ZETAPHY and the sender above, and
// the sender sends only what the ThreatRegistry holds at the moment of the call.
//
//   node scripts/neuro-oracle-mainnet.js plan                          [อ่าน] offline: per route, what would be deployed and with which roles
//   node scripts/neuro-oracle-mainnet.js deploy --route bsc|base [--send yes]   [เปลี่ยนเชน] the receiver (a dry run without --send yes)
//   node scripts/neuro-oracle-mainnet.js verify --route bsc|base       [อ่าน] read the receiver back against the plan
//   node scripts/neuro-oracle-mainnet.js proposal                      [อ่าน] the ZETAPHY gov proposal (JSON, stdout): the timelock
//                                                                       schedules sender.setReceiver(domain, receiver) per deployed route
//
// After the proposal passes and its 48 h delay, anyone executes it (the execute calldata goes to stderr). The relayer
// then needs the oracle in its whitelist: `node scripts/saphan-mainnet.js relayer-env` includes it once the receiver is
// in the state file. Pushing a flag (`push(domain, keys)` on the sender) is open to anyone who pays the Hyperlane fee.
//
// env: KEYFILE (the deployer key file, read only by --send, never printed), ZETAPHY_RPC / BSC_RPC / BASE_RPC,
// SAPHAN_MAINNET / SAPHAN_MAINNET_STATE (other config / state: a dry run's).
import { readFileSync } from 'node:fs';
import { Contract, ContractFactory, Interface, getAddress, zeroPadValue } from 'ethers';
import * as M from '../src/saphanmainnet.js';
import { context } from './saphan-mainnet.js';
import { saltOf, scheduleData, executeData, operationId, DEFAULT_DELAY } from '../src/timelock.js';
import { evmCallProposal } from '../src/timelockcli.js';

const LAUNCH = JSON.parse(readFileSync(new URL('../../zetaphy-launch/state/3659.contracts.json', import.meta.url), 'utf8'));
export const SENDER = getAddress(LAUNCH.contracts.neuroOracleSender);
export const ZETAPHY_TIMELOCK = getAddress(LAUNCH.contracts.timelock);
export const ROUTES = ['bsc', 'base'];
export const DEPOSIT = '10000000000000000000000azetaphy';
export const SENDER_IFACE = new Interface(['function setReceiver(uint32 domain, bytes32 receiver)']);
const art = (n) => JSON.parse(readFileSync(new URL(`../artifacts/${n}.json`, import.meta.url), 'utf8'));
const say = (...a) => console.error(...a);
export const stepId = (name) => `neuro-oracle-${name}`;

function routeOf(cfg, name) {
  if (!ROUTES.includes(name)) throw new Error(`--route ${ROUTES.join('|')}`);
  return M.enabledRoute(cfg, name);
}

/** The receiver's constructor arguments for one route, from the config and the Saphan state (offline). */
export function receiverArgs(cfg, state, name) {
  const r = routeOf(cfg, name), roles = state.steps?.[r.steps.roles];
  if (!roles?.ism || !roles?.timelock || !roles?.multisig) throw new Error(`route ${name}: Saphan step ${r.steps.roles} is not done (no ISM / timelock / multisig on ${r.displayName})`);
  const mailbox = r.core?.mailbox;
  if (!mailbox) throw new Error(`route ${name}: no Hyperlane Mailbox in the config (${r.at.core}.mailbox)`);
  return {
    route: name, chain: r.displayName, chainId: r.chainId, domain: r.domain,
    mailbox: getAddress(mailbox), zetaphyDomain: cfg.zetaphy.domain, zetaphyChainId: cfg.zetaphy.chainId,
    sender: SENDER, ism: getAddress(roles.ism), governance: getAddress(roles.timelock), guardian: getAddress(roles.multisig),
  };
}
const ctorList = (a) => [a.mailbox, a.zetaphyDomain, BigInt(a.zetaphyChainId), zeroPadValue(a.sender, 32), a.ism, a.governance, a.guardian];

export function plan(cfg, state) {
  return ROUTES.map((n) => {
    try {
      const a = receiverArgs(cfg, state, n), done = state.steps?.[stepId(n)];
      return { ...a, deployed: done?.oracle ?? null };
    } catch (e) { return { route: n, problem: e.message }; }
  });
}

/** [เปลี่ยนเชน] Deploys NeuroOracle on the route's chain; resumable (skipped when the state has it). */
export async function deploy(ctx, name) {
  const a = receiverArgs(ctx.cfg, ctx.state, name), id = stepId(name), done = ctx.state.steps?.[id];
  if (done?.oracle) return { skipped: 'done', ...done };
  const what = `NeuroOracle(mailbox ${a.mailbox}, origin ZETAPHY domain ${a.zetaphyDomain} / chain ${a.zetaphyChainId}, sender ${a.sender}, ISM ${a.ism}, governance ${a.governance} (timelock), guardian ${a.guardian} (multisig)) on ${a.chain}`;
  if (!ctx.send) return { wouldDeploy: what, route: name, note: 'nothing sent (add --send yes)' };
  const p = await ctx.dest(name);
  for (const [k, v] of [['Mailbox', a.mailbox], ['ISM', a.ism], ['timelock', a.governance]]) if ((await p.getCode(v)) === '0x') throw new Error(`no ${k} contract at ${v} on ${a.chain}: nothing sent`);
  const A = art('NeuroOracle');
  const k = await new ContractFactory(A.abi, A.bytecode, await ctx.dSigner(name)).deploy(...ctorList(a));
  const receipt = await k.deploymentTransaction().wait();
  const rec = { oracle: getAddress(await k.getAddress()), sender: a.sender, ism: a.ism, governance: a.governance, guardian: a.guardian, domain: a.domain, tx: receipt.hash, block: receipt.blockNumber };
  ctx.save(id, rec);
  return rec;
}

/** [อ่าน] The deployed receiver read back against the plan. */
export async function verify(ctx, name) {
  const a = receiverArgs(ctx.cfg, ctx.state, name), d = ctx.state.steps?.[stepId(name)];
  if (!d?.oracle) return { ok: false, rows: [{ what: `state has ${stepId(name)}`, ok: false }] };
  const o = new Contract(d.oracle, art('NeuroOracle').abi, await ctx.dest(name));
  const rows = [], eq = (what, got, want) => rows.push({ what, got: String(got), want: String(want), ok: String(got).toLowerCase() === String(want).toLowerCase() });
  eq('mailbox', await o.mailbox(), a.mailbox);
  eq('origin domain (ZETAPHY)', await o.zetaphyDomain(), a.zetaphyDomain);
  eq('origin chain id', await o.zetaphyChainId(), a.zetaphyChainId);
  eq('remote sender', await o.remoteSender(), zeroPadValue(a.sender, 32));
  eq('ISM = our validators (the Saphan route\'s)', await o.interchainSecurityModule(), a.ism);
  eq('governance = the route timelock', await o.governance(), a.governance);
  eq('guardian = the route multisig', await o.guardian(a.guardian), true);
  eq('not paused', await o.paused(), false);
  return { ok: rows.every((r) => r.ok), oracle: d.oracle, rows };
}

/** The ZETAPHY gov proposal: the timelock schedules sender.setReceiver(domain, receiver) for every deployed route. */
export function proposal(cfg, state) {
  const ops = ROUTES.filter((n) => state.steps?.[stepId(n)]?.oracle).map((n) => {
    const d = state.steps[stepId(n)], r = routeOf(cfg, n);
    if (getAddress(d.sender) !== SENDER) throw new Error(`${stepId(n)} was deployed for sender ${d.sender}, not ${SENDER}`);
    const op = { target: SENDER, value: 0n, data: SENDER_IFACE.encodeFunctionData('setReceiver', [r.domain, zeroPadValue(d.oracle, 32)]), salt: saltOf(`neuro-oracle-${n}-v1`) };
    return { route: n, chain: r.displayName, domain: r.domain, oracle: d.oracle, ...op, id: operationId(op), schedule: scheduleData({ ...op, delay: DEFAULT_DELAY }), execute: executeData(op) };
  });
  if (!ops.length) throw new Error('no receiver deployed yet: run deploy --route bsc|base first');
  const list = ops.map((o) => `${o.chain} (domain ${o.domain}): NeuroOracle ${o.oracle}, operation ${o.id}`).join('; ');
  const summary = `Connects Neuro's threat flags to ${ops.map((o) => o.chain).join(' and ')}: the ZETAPHY timelock ${ZETAPHY_TIMELOCK} schedules NeuroOracleSender(${SENDER}).setReceiver for ${list}, runnable ${DEFAULT_DELAY / 3600} h after this vote passes. Each receiver accepts messages only from its chain's Hyperlane Mailbox, from origin ZETAPHY and from this sender, verified by the same validator ISM that guards the Saphan route there; its governance is that route's timelock, its guardian (pause only) the route multisig. The sender sends only what the ThreatRegistry holds when it is called; anyone may push, paying the Hyperlane fee. No funds move and nothing else is called.`;
  const msgs = ops.map((o) => evmCallProposal({ to: ZETAPHY_TIMELOCK, data: o.schedule, title: 'x', summary: 'x' }).messages[0]);
  const p = evmCallProposal({ to: ZETAPHY_TIMELOCK, data: ops[0].schedule, title: `Neuro Oracle: send threat flags to ${ops.map((o) => o.chain).join(' and ')}`, summary });
  return { proposal: { ...p, messages: msgs, deposit: DEPOSIT }, ops };
}

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) { const k = argv[i].slice(2); o[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; }
  return o;
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const [cmd = 'plan', ...rest] = process.argv.slice(2);
  const o = args(rest);
  (async () => {
    const ctx = context({ send: o.send === 'yes' });
    const out = (x) => process.stdout.write(JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? String(v) : v), 2) + '\n');
    if (cmd === 'plan') out(plan(ctx.cfg, ctx.state));
    else if (cmd === 'deploy') out(await deploy(ctx, String(o.route)));
    else if (cmd === 'verify') { const v = await verify(ctx, String(o.route)); out(v); process.exit(v.ok ? 0 : 1); }
    else if (cmd === 'proposal') {
      const { proposal: p, ops } = proposal(ctx.cfg, ctx.state);
      out(p);
      for (const x of ops) say(`${x.route}: setReceiver(${x.domain}, ${x.oracle}), operation ${x.id}\n  after the delay anyone sends to ${ZETAPHY_TIMELOCK}: ${x.execute}`);
    } else throw new Error(`unknown command ${cmd} (see the head of scripts/neuro-oracle-mainnet.js)`);
    process.exit(0);
  })().catch((e) => { say(`error: ${e.shortMessage ?? e.message}`); process.exit(1); });
}
