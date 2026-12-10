// zetaphy-sdk/contracts/INeuroOracle.sol + NeuroGuarded.sol: the interface matches the deployed NeuroOracle mirror's ABI
// (every selector and return shape), and the guard refuses only enforced flags, fails open or closed while the mirror is
// paused as the integrator chose, and passes clean tokens. Compiled here with solc 0.8.26.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import solc from 'solc';
import { Interface } from 'ethers';
import { createChain } from './helpers/evm.js';

const SDK = new URL('../../zetaphy-sdk/contracts/', import.meta.url);
const src = (f) => readFileSync(new URL(f, SDK), 'utf8');
const TEST_SRC = `// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;
import "./NeuroGuarded.sol";
contract MockOracle is INeuroOracle {
  struct S { bool f; bool e; uint8 r; }
  mapping(address => S) public s; bool public override paused;
  function set(address t, bool f, bool e, uint8 r) external { s[t] = S(f, e, r); }
  function setPaused(bool p) external { paused = p; }
  function check(address t) external view returns (bool, bool, uint8) { if (paused) return (false, false, 0); S memory x = s[t]; return (x.f, x.e, x.r); }
  function isAddressFlagged(uint256, address) external pure returns (bool, uint8) { return (false, 0); }
  function isCodeFlagged(bytes32) external pure returns (bool, uint8) { return (false, 0); }
  function isCertified(uint64, address) external pure returns (bool) { return false; }
}
contract Pad is NeuroGuarded {
  uint256 public listed;
  constructor(INeuroOracle o, bool fc) NeuroGuarded(o, fc) {}
  function list(address token) external neuroSafe(token) { listed++; }
}`;

let ART;
before(() => {
  const out = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: { 'INeuroOracle.sol': { content: src('INeuroOracle.sol') }, 'NeuroGuarded.sol': { content: src('NeuroGuarded.sol') }, 'T.sol': { content: TEST_SRC } },
    settings: { optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  const errs = (out.errors ?? []).filter((e) => e.severity === 'error');
  if (errs.length) throw new Error(errs.map((e) => e.formattedMessage).join('\n'));
  ART = (f, n) => ({ abi: out.contracts[f][n].abi, bytecode: '0x' + out.contracts[f][n].evm.bytecode.object });
});

test('INeuroOracle is a subset of the deployed NeuroOracle ABI: same selectors, same outputs', () => {
  const real = new Interface(JSON.parse(readFileSync(new URL('../artifacts/NeuroOracle.json', import.meta.url), 'utf8')).abi);
  const sdk = new Interface(ART('INeuroOracle.sol', 'INeuroOracle').abi);
  const fns = sdk.fragments.filter((f) => f.type === 'function');
  assert.equal(fns.length, 5);
  for (const f of fns) {
    const r = real.getFunction(f.selector);
    assert.ok(r, `NeuroOracle has ${f.format()}`);
    assert.deepEqual(r.outputs.map((o) => o.type), f.outputs.map((o) => o.type), f.name);
    assert.equal(r.stateMutability, 'view', f.name);
  }
});

const T = '0x' + '7a'.repeat(20);
for (const failClosed of [false, true]) {
  test(`NeuroGuarded (${failClosed ? 'fail closed' : 'fail open'}): clean passes, warned passes, enforced is refused`, async () => {
    const c = await createChain(['me']);
    const o = await c.deployRaw(ART('T.sol', 'MockOracle'), [], 'me');
    const pad = await c.deployRaw(ART('T.sol', 'Pad'), [o.address, failClosed], 'me');
    await pad.send('me', 'list', [T]);
    await o.send('me', 'set', [T, true, false, 1]); // flagged, still inside its hold window
    await pad.send('me', 'list', [T]);
    assert.deepEqual([...await pad.call('neuroStatus', [T])], [true, false, 1n]);
    await o.send('me', 'set', [T, true, true, 1]); // enforced
    await assert.rejects(pad.send('me', 'list', [T]), /NeuroFlagged/);
    assert.equal(await pad.call('listed'), 2n);
    await o.send('me', 'setPaused', [true]);
    if (failClosed) await assert.rejects(pad.send('me', 'list', [T]), /NeuroOraclePaused/);
    else { await pad.send('me', 'list', [T]); assert.equal(await pad.call('listed'), 3n); }
  });
}

test('NeuroGuarded refuses a zero oracle', async () => {
  const c = await createChain(['me']);
  await assert.rejects(c.deployRaw(ART('T.sol', 'Pad'), ['0x' + '00'.repeat(20), false], 'me'), /deploy failed/);
});
