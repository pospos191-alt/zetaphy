#!/usr/bin/env node
// The governance proposal that lets ZETAPHY's bridge breaker pause Saphan's two ZetaphyTokenVaults: the ZETAPHY
// timelock (48 h) schedules ZetaphyTokenVault.setGuardian(BreakerAddress, true) on the Base route's vault and on the
// BNB Chain route's vault. The breaker (proposals #9 and #10) watches both vaults' Paid events; on a 2/3 flag the chain
// calls pause() from BreakerAddress (sha256("zetaphy-breaker")[:20]), which a vault accepts only from a guardian.
// Guardians can only reduce risk (pause, veto, lower the limit, raise the delay); unpausing stays with governance.
//
//   node scripts/breaker-guardian-proposal.js > ../zetaphy-chain/proposals/breaker-guardian.json   [อ่าน] writes nothing else
// It also prints, per vault, the execute calldata anyone sends to the timelock once the delay has passed.
// test/breaker-guardian.test.js rebuilds it and decodes every message, so the committed file is exactly this.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Interface, getAddress } from 'ethers';
import { saltOf, scheduleData, executeData, operationId, DEFAULT_DELAY } from '../src/timelock.js';
import { evmCallProposal } from '../src/timelockcli.js';

export const BREAKER = getAddress('0x' + createHash('sha256').update('zetaphy-breaker').digest('hex').slice(0, 40));
const STATE = JSON.parse(readFileSync(new URL('../../zetaphy-chain/hyperlane/mainnet/saphan-mainnet-state.json', import.meta.url), 'utf8'));
export const TIMELOCK = getAddress(STATE.steps['zetaphy-vault'].governance);
export const VAULTS = { base: getAddress(STATE.steps['zetaphy-vault'].vault), bsc: getAddress(STATE.steps['zetaphy-vault-bsc'].vault) };
export const DEPOSIT = '10000000000000000000000azetaphy';
export const VAULT = new Interface(['function setGuardian(address who, bool on)']);

export function build() {
  const ops = Object.entries(VAULTS).map(([route, target]) => {
    const op = { target, value: 0n, data: VAULT.encodeFunctionData('setGuardian', [BREAKER, true]), salt: saltOf(`breaker-guardian-${route}-v1`) };
    return { route, ...op, id: operationId(op), schedule: scheduleData({ ...op, delay: DEFAULT_DELAY }), execute: executeData(op) };
  });
  const summary = `Lets the bridge breaker (proposals #9 and #10) pause Saphan's ZetaphyTokenVaults: the ZETAPHY timelock ${TIMELOCK} schedules setGuardian(${BREAKER}, true) on the Base route's vault ${VAULTS.base} (operation ${ops[0].id}) and on the BNB Chain route's vault ${VAULTS.bsc} (operation ${ops[1].id}), runnable ${DEFAULT_DELAY / 3600} h after this vote passes. ${BREAKER} is BreakerAddress, sha256("zetaphy-breaker")[:20]: no key exists for it; only the chain uses it, to call pause() when 2/3 of the voting power flags a vault. A guardian can only pause, veto a queued payout, lower the daily limit or raise the delay; unpausing stays with governance.`;
  const msgs = ops.map((o) => evmCallProposal({ to: TIMELOCK, data: o.schedule, title: 'x', summary: 'x' }).messages[0]);
  const p = evmCallProposal({ to: TIMELOCK, data: ops[0].schedule, title: 'Saphan: the bridge breaker may pause both ZTPHY vaults', summary });
  // the deposit: mainnet's full min_deposit (10,000 ZTPHY, as proposal #6), so voting starts at once; returned when it passes
  return { proposal: { ...p, messages: msgs, deposit: DEPOSIT }, ops };
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const { proposal, ops } = build();
  process.stdout.write(JSON.stringify(proposal, null, 2) + '\n');
  for (const o of ops) process.stderr.write(`${o.route}: setGuardian on ${o.target}, operation ${o.id}\n  after the delay anyone sends to ${TIMELOCK}: ${o.execute}\n`);
}
