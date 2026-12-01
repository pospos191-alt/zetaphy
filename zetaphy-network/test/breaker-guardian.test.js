// zetaphy-chain/proposals/breaker-guardian.json: exactly what scripts/breaker-guardian-proposal.js builds, and every
// message decodes to the ZETAPHY timelock scheduling ZetaphyTokenVault.setGuardian(BreakerAddress, true) on one of
// Saphan's two mainnet vaults, with the 48 h delay. Nothing else is called, nothing is paid, no other address is named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Interface, getAddress, ZeroHash } from 'ethers';
import { build, BREAKER, TIMELOCK, VAULTS } from '../scripts/breaker-guardian-proposal.js';
import { TIMELOCK_ABI, operationId, executeData } from '../src/timelock.js';
import { GOV_MODULE_BECH32 } from '../src/timelockcli.js';

const committed = JSON.parse(readFileSync(new URL('../../zetaphy-chain/proposals/breaker-guardian.json', import.meta.url), 'utf8'));
const launch = JSON.parse(readFileSync(new URL('../../zetaphy-launch/state/3659.contracts.json', import.meta.url), 'utf8'));
const TL = new Interface(TIMELOCK_ABI);
const VAULT = new Interface(['function setGuardian(address who, bool on)']);

test('the committed proposal is exactly the script\'s output', () => {
  assert.deepEqual(committed, JSON.parse(JSON.stringify(build().proposal)));
});

test('BreakerAddress, the timelock and the vaults are the mainnet ones', () => {
  assert.equal(BREAKER, getAddress('0x' + createHash('sha256').update('zetaphy-breaker').digest('hex').slice(0, 40)));
  assert.equal(BREAKER, '0x4dd1C9724333beaE5A57c71721f98CB9BF5eE711');
  assert.equal(TIMELOCK, getAddress(launch.contracts.timelock), 'the vaults\' governance is the ZETAPHY timelock of the launch state');
  assert.deepEqual(VAULTS, { base: '0x022Ea911906e325caDe7cAA53DCFd5402738410d', bsc: '0xFA8F7a89A1f870bDFC03740FbF687e931B0b384A' });
});

test('each message: the gov module asks the timelock to schedule setGuardian(BreakerAddress, true) on one vault, 48 h', () => {
  assert.equal(committed.messages.length, 2);
  const targets = [];
  for (const m of committed.messages) {
    assert.equal(m['@type'], '/zetaphy.pq.v1.MsgEVMCall');
    assert.equal(m.Sender, GOV_MODULE_BECH32);
    assert.equal(m.To, TIMELOCK);
    assert.equal(m.Value, '0');
    const tx = TL.parseTransaction({ data: '0x' + Buffer.from(m.Data, 'base64').toString('hex') });
    assert.equal(tx.name, 'schedule');
    const [target, value, data, predecessor, , delay] = tx.args;
    assert.equal(value, 0n);
    assert.equal(predecessor, ZeroHash);
    assert.equal(delay, 48n * 3600n);
    const inner = VAULT.parseTransaction({ data });
    assert.equal(inner.name, 'setGuardian');
    assert.equal(inner.args[0], BREAKER);
    assert.equal(inner.args[1], true);
    targets.push(target);
  }
  assert.deepEqual(targets, [VAULTS.base, VAULTS.bsc]);
  assert.match(committed.summary, /unpausing stays with governance/);
  assert.equal(committed.expedited, false);
  assert.equal(committed.deposit, '10000000000000000000000azetaphy', 'mainnet min_deposit: 10,000 ZTPHY (1,000 was refused: initial deposit too small)');
});

test('the operation ids in the summary and the execute calldata match the scheduled calls', () => {
  for (const o of build().ops) {
    assert.ok(committed.summary.includes(o.id), o.route);
    assert.equal(o.id, operationId(o));
    const ex = TL.parseTransaction({ data: o.execute });
    assert.equal(ex.name, 'execute');
    assert.equal(o.execute, executeData(o));
  }
});
