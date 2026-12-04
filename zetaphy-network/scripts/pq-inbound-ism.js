#!/usr/bin/env node
// Put the Saphan vaults on ZETAPHY behind ECDSA AND ML-DSA (contracts/PQAndIsm.sol, PQApprovalIsm.sol): a message
// into ZETAPHY releases ZTPHY only with Hyperlane's ECDSA checkpoint signatures (the vault's current ISM, kept as is)
// AND the approval of a native ML-DSA-44 account (scripts/pq-approver.js). Run on Oracle Cloud Shell in
// ~/zetaphy/zetaphy-network:
//
//   node scripts/pq-inbound-ism.js plan --approver 0x<PQ approver>                                 [อ่าน] what deploy makes
//   read -rs M; export M; node scripts/pq-inbound-ism.js deploy --approver 0x… --send yes; unset M  [เปลี่ยนเชน] deployer pays gas
//   node scripts/pq-inbound-ism.js proposal [--out ../zetaphy-chain/proposals/pq-inbound-ism.json]  [อ่าน] the gov proposal (48 h timelock)
//   node scripts/pq-inbound-ism.js status                                                          [อ่าน] each vault's ISM, the timelock operations
//   read -rs M; export M; node scripts/pq-inbound-ism.js execute --send yes; unset M                 [เปลี่ยนเชน] after the delay, anyone
//
// M: the deployer keystore's passphrase (~/ztphy-deployer/keystore.json, or env KEYSTORE); the key stays in this
// process. deploy writes the addresses to ~/pq-inbound.json (env PQ_INBOUND); proposal / status / execute read it.
// Refuses: an approver that is not a native ML-DSA account on ZETAPHY, contracts that read back differently.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Contract, ContractFactory, Interface, Wallet, getAddress } from 'ethers';
import * as M from '../src/saphanmainnet.js';
import { providerFor } from './saphan.js';
import { saltOf, scheduleData, executeData, operationId, DEFAULT_DELAY, STATES } from '../src/timelock.js';
import { evmCallProposal } from '../src/timelockcli.js';

const art = (n) => JSON.parse(readFileSync(new URL(`../artifacts/${n}.json`, import.meta.url), 'utf8'));
export const VAULT = new Interface(['function setInterchainSecurityModule(address ism)', 'function interchainSecurityModule() view returns (address)', 'function governance() view returns (address)']);
const OUT = process.env.PQ_INBOUND || join(homedir(), 'pq-inbound.json');

/** The vaults (one per deployed route) and the timelock that governs them. */
export function vaultsOf({ cfg = M.loadMainnet(), state = M.loadState() } = {}) {
  const vaults = M.routeNames(cfg).map((n) => [n, M.deployedRoute(cfg, state, n)]).filter(([, d]) => d).map(([name, d]) => ({ name, vault: getAddress(d.vault) }));
  return { timelock: getAddress(cfg.zetaphy.timelock), vaults };
}

/** The timelock operations and the gov proposal that point each vault at its PQAndIsm (`deployed`: { route: andIsm }). */
export function build({ timelock, vaults }, deployed) {
  const ops = vaults.map(({ name, vault }) => {
    if (!deployed[name]) throw new Error(`no PQAndIsm for ${name} in ${OUT}: run deploy first`);
    const op = { target: vault, value: 0n, data: VAULT.encodeFunctionData('setInterchainSecurityModule', [getAddress(deployed[name])]), salt: saltOf(`pq-inbound-ism-${name}-v1`) };
    return { route: name, ism: getAddress(deployed[name]), ...op, id: operationId(op), schedule: scheduleData({ ...op, delay: DEFAULT_DELAY }), execute: executeData(op) };
  });
  const summary = `Post-quantum protection for ZTPHY coming back into ZETAPHY through Saphan: each ZetaphyTokenVault's security module becomes a PQAndIsm, `
    + `which needs BOTH the Hyperlane ECDSA validator signatures the vault checks today AND an approval from a native ML-DSA-44 account (PQApprovalIsm). `
    + ops.map((o) => `${o.route}: vault ${o.target} -> ${o.ism} (operation ${o.id})`).join('; ')
    + `. Runnable ${DEFAULT_DELAY / 3600} h after this vote passes, by anyone. A forged ECDSA checkpoint alone (e.g. from a quantum computer) then releases nothing.`;
  const msgs = ops.map((o) => evmCallProposal({ to: timelock, data: o.schedule, title: 'x', summary: 'x' }).messages[0]);
  const p = evmCallProposal({ to: timelock, data: ops[0].schedule, title: 'Saphan: ECDSA AND ML-DSA for ZTPHY coming into ZETAPHY', summary });
  return { proposal: { ...p, messages: msgs }, ops };
}

function args(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; else o._.push(argv[i]);
  return o;
}

async function signer(p) {
  const file = process.env.KEYSTORE || join(homedir(), 'ztphy-deployer', 'keystore.json');
  if (!process.env.M) throw new Error('M: the keystore passphrase (read -rs M; export M): nothing sent');
  return (await Wallet.fromEncryptedJson(readFileSync(file, 'utf8'), process.env.M)).connect(p);
}

async function main() {
  const o = args(process.argv.slice(2));
  const cmd = o._[0];
  const cfg = M.loadMainnet();
  const g = vaultsOf({ cfg });
  const p = await providerFor(process.env.ZETAPHY_RPC || cfg.zetaphy.rpc.join(','), cfg.zetaphy.chainId);
  const current = {};
  for (const v of g.vaults) {
    const c = new Contract(v.vault, VAULT, p);
    current[v.name] = getAddress(await c.interchainSecurityModule());
    if (getAddress(await c.governance()) !== g.timelock) throw new Error(`${v.name} vault ${v.vault}: governance is not the timelock ${g.timelock}`);
  }
  if (cmd === 'plan' || cmd === 'deploy') {
    if (!/^0x[0-9a-fA-F]{40}$/.test(String(o.approver ?? ''))) throw new Error('--approver 0x<the PQ approver\'s address (pq-approver.js address)>');
    const approver = getAddress(o.approver);
    const acct = await p.send('zetaphy_pqAccount', [approver]);
    if (!acct.exists || acct.pubKeyType !== 'mldsa44') throw new Error(`${approver} is not a native ML-DSA account on ZETAPHY (exists ${acct.exists}, key ${acct.pubKeyType}): send it a little ZTPHY from its own wallet first`);
    console.log(`approver ${approver}: native ML-DSA-44 account`);
    console.log(`PQApprovalIsm(governance ${g.timelock}, approvers [${approver}], threshold 1)`);
    for (const v of g.vaults) console.log(`${v.name}: PQAndIsm(classical ${current[v.name]} (the vault's ISM today), PQApprovalIsm)`);
    if (cmd === 'plan') return;
    if (o.send !== 'yes') return console.log('add --send yes to deploy (the deployer pays the gas)');
    const w = await signer(p);
    const make = async (n, a) => { const k = await new ContractFactory(art(n).abi, art(n).bytecode, w).deploy(...a); await k.waitForDeployment(); return getAddress(await k.getAddress()); };
    const approval = await make('PQApprovalIsm', [g.timelock, [approver], 1]);
    const ap = new Contract(approval, art('PQApprovalIsm').abi, p);
    const [list, t] = await ap.approversAndThreshold();
    if (getAddress(await ap.governance()) !== g.timelock || list.length !== 1 || getAddress(list[0]) !== approver || Number(t) !== 1) throw new Error(`PQApprovalIsm ${approval} reads back differently`);
    const out = { approval, approver, and: {}, classical: current };
    for (const v of g.vaults) {
      const a = await make('PQAndIsm', [current[v.name], approval]);
      const k = new Contract(a, art('PQAndIsm').abi, p);
      if (getAddress(await k.classical()) !== current[v.name] || getAddress(await k.postQuantum()) !== approval) throw new Error(`PQAndIsm ${a} reads back differently`);
      out.and[v.name] = a;
      console.log(`${v.name}: PQAndIsm ${a}`);
    }
    writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
    return console.log(`PQApprovalIsm ${approval}; written to ${OUT}. Next: start the approver (pq-approver.js run --ism ${approval}), then: node scripts/pq-inbound-ism.js proposal`);
  }
  if (!existsSync(OUT)) throw new Error(`no ${OUT}: run deploy first`);
  const d = JSON.parse(readFileSync(OUT, 'utf8'));
  const { proposal, ops } = build(g, d.and);
  if (cmd === 'proposal') {
    const json = JSON.stringify(proposal, null, 2) + '\n';
    if (o.out) { writeFileSync(o.out, json); console.log(`written ${o.out}`); } else process.stdout.write(json);
    for (const x of ops) console.error(`${x.route}: setInterchainSecurityModule(${x.ism}) on ${x.target}, operation ${x.id}`);
    return;
  }
  const tl = new Contract(g.timelock, ['function getOperationState(bytes32) view returns (uint8)'], p);
  if (cmd === 'status') {
    for (const x of ops) console.log(`${x.route}: vault ISM ${current[x.route]}${current[x.route] === x.ism ? ' (PQAndIsm: ECDSA AND ML-DSA)' : ` (target ${x.ism})`}; operation ${STATES[Number(await tl.getOperationState(x.id))]}`);
    return;
  }
  if (cmd === 'execute') {
    if (o.send !== 'yes') return console.log('add --send yes');
    const w = await signer(p);
    for (const x of ops) {
      const s = STATES[Number(await tl.getOperationState(x.id))];
      if (s !== 'Ready') { console.log(`${x.route}: operation ${s}, skipped`); continue; }
      const rc = await (await w.sendTransaction({ to: g.timelock, data: x.execute })).wait();
      console.log(`${x.route}: executed (tx ${rc.hash}, status ${rc.status})`);
    }
    return;
  }
  throw new Error('usage: plan | deploy | proposal | status | execute (see the head of scripts/pq-inbound-ism.js)');
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(`error: ${e.shortMessage ?? e.message}`); process.exit(1); });
