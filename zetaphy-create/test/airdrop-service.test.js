// Airdrop service (contracts/portable/: AirdropFactory, AirdropCampaign, Multisend) on an in-memory EVM, against the
// hub's own list code (zetaphy-hub/airdrop-service-core.js): native and ERC-20 campaigns, tokens that return nothing,
// fee-on-transfer refused, the window, double claims, wrong proofs, abort, sweep to the creator only, reentrancy,
// the factory's limits, multisend, and the same address on every chain (CREATE2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Interface, getAddress, keccak256, getBytes, getCreate2Address, ZeroAddress, hexlify, randomBytes } from 'ethers';
import solc from 'solc';
import { Address, bytesToHex } from '@ethereumjs/util';
import { createChain } from './helpers/evm.js';
import * as core from '../../zetaphy-hub/airdrop-service-core.js';

const E18 = 10n ** 18n;
const DAY = 86_400n;
const at = (hex) => Address.fromString(hex);
const art = (n) => JSON.parse(readFileSync(new URL(`../artifacts/${n}.json`, import.meta.url), 'utf8'));
const CAMPAIGN = new Interface(art('AirdropCampaign').abi);
const kec = (bytes) => getBytes(keccak256(bytes));

// Test tokens: a normal ERC-20, one whose transfer returns nothing (like USDT), one that takes a fee on transfer,
// and a native-coin recipient that tries to claim again while being paid.
const KIT = `// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;
contract Tok {
  mapping(address => uint256) public balanceOf; mapping(address => mapping(address => uint256)) public allowance;
  uint8 public decimals = 6; string public symbol = "TOK"; uint256 public fee; bool public noReturn;
  constructor(uint256 fee_, bool noReturn_) { fee = fee_; noReturn = noReturn_; balanceOf[msg.sender] = 1e30; }
  function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
  function _move(address f, address t, uint256 a) internal { balanceOf[f] -= a; balanceOf[t] += a - (a * fee / 100); }
  function transfer(address t, uint256 a) external { _move(msg.sender, t, a); if (!noReturn) assembly { mstore(0, 1) return(0, 32) } }
  function transferFrom(address f, address t, uint256 a) external { allowance[f][msg.sender] -= a; _move(f, t, a); if (!noReturn) assembly { mstore(0, 1) return(0, 32) } }
}
interface ICampaign { function claim(uint256, address, uint256, bytes32[] calldata) external; }
contract Greedy {
  ICampaign public c; uint256 i; uint256 amt; bytes32[] proof; uint256 public tries;
  function arm(ICampaign c_, uint256 i_, uint256 a_, bytes32[] calldata p_) external { c = c_; i = i_; amt = a_; proof = p_; }
  receive() external payable { if (tries++ == 0) { try c.claim(i, address(this), amt, proof) {} catch {} } }
}`;
let kitCache;
function kit() {
  if (kitCache) return kitCache;
  const out = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources: { 'Kit.sol': { content: KIT } },
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'paris', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
  const errs = (out.errors ?? []).filter((e) => e.severity === 'error');
  if (errs.length) throw new Error(errs.map((e) => e.formattedMessage).join('\n'));
  kitCache = Object.fromEntries(Object.entries(out.contracts['Kit.sol']).map(([n, c]) => [n, { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` }]));
  return kitCache;
}

async function setup() {
  const chain = await createChain(['creator', 'alice', 'bob', 'carol', 'relayer', 'anyone']);
  const A = (n) => getAddress(chain.acct[n].toString());
  const factory = await chain.deploy('AirdropFactory', [], 'anyone');
  const at = (addr) => ({
    call: (fn, args = []) => chain.callAt(addr, CAMPAIGN, fn, args),
    send: async (from, fn, args = [], value = 0n) => ((await chain.sendTo(from, addr, CAMPAIGN, fn, args, value)).execResult.logs ?? [])
      .map(([, topics, data]) => { try { return CAMPAIGN.parseLog({ topics: topics.map(bytesToHex), data: bytesToHex(data) }); } catch { return null; } }),
  });
  return { chain, A, factory, at };
}

/** A list (whole coins) -> the hub's tree, and the factory arguments. */
function round(A, rows, decimals = 18) {
  const csv = rows.map(([n, amt]) => `${A(n)},${amt}`).join('\n');
  const parsed = core.parseList(csv, decimals, kec);
  assert.deepEqual(parsed.errors, []);
  return core.buildTree(kec, parsed.rows);
}

async function create({ chain, A, factory }, { token = ZeroAddress, tree, startIn = 0n, days = 30n, uri = 'https://example.org/list.csv', value } = {}) {
  const start = chain.now() + startIn;
  const ev = (await factory.send('creator', 'create', [token, tree.root, tree.total, tree.count, start, start + days * DAY, uri],
    value ?? (token === ZeroAddress ? tree.total : 0n))).find((e) => e?.name === 'CampaignCreated');
  return ev.args.campaign;
}

const claimArgs = (tree, addr) => { const p = core.proofFor(tree, addr); return [p.index, addr, p.amount, p.proof]; };

test('native campaign: funded in full at creation, each listed account claims once, coins go only to the account', async () => {
  const s = await setup();
  const tree = round(s.A, [['alice', '100'], ['bob', '250.5'], ['carol', '7']]);
  const addr = await create(s, { tree });
  const c = s.at(addr);
  assert.equal(await s.factory.call('isCampaign', [addr]), true);
  assert.equal(await s.factory.call('campaignAt', [0]), addr);
  const info = await c.call('info');
  assert.equal(info[0], ZeroAddress);
  assert.equal(info[1], s.A('creator'));
  assert.equal(info[2], tree.root);
  assert.equal(info[3], 357_500_000_000_000_000_000n);
  assert.equal(info[10], tree.total, 'holds exactly the total');
  assert.equal(info[11], 'https://example.org/list.csv');
  const before = await s.chain.balance('bob');
  await c.send('relayer', 'claim', claimArgs(tree, s.A('bob'))); // a relayer pays the gas; bob gets the coins
  assert.equal(await s.chain.balance('bob') - before, 250_500_000_000_000_000_000n);
  await assert.rejects(c.send('bob', 'claim', claimArgs(tree, s.A('bob'))), /AlreadyClaimed/);
  // a proof for alice cannot pay bob, and a changed amount fails
  const p = core.proofFor(tree, s.A('alice'));
  await assert.rejects(c.send('bob', 'claim', [p.index, s.A('bob'), p.amount, p.proof]), /BadProof/);
  await assert.rejects(c.send('alice', 'claim', [p.index, s.A('alice'), p.amount + 1n, p.proof]), /BadProof/);
  assert.equal(await c.call('claimCount'), 1n);
});

test('ERC-20 campaigns: a normal token and one that returns nothing; a fee-on-transfer token is refused', async () => {
  const s = await setup();
  const K = kit();
  for (const noReturn of [false, true]) {
    const tok = await s.chain.deployRaw(K.Tok, [0n, noReturn], 'creator');
    const tree = round(s.A, [['alice', '1.5'], ['bob', '2']], 6);
    await tok.send('creator', 'approve', [s.factory.address, tree.total]);
    const addr = await create(s, { token: tok.address, tree });
    assert.equal(await tok.call('balanceOf', [addr]), 3_500_000n);
    const c = s.at(addr);
    await c.send('alice', 'claim', claimArgs(tree, s.A('alice')));
    assert.equal(await tok.call('balanceOf', [s.A('alice')]), 1_500_000n);
    // ERC-20 campaigns take no native coin
    await assert.rejects(s.factory.send('creator', 'create', [tok.address, tree.root, tree.total, tree.count, s.chain.now(), s.chain.now() + 30n * DAY, 'https://x.org/l.csv'], 1n), /BadFunding/);
  }
  const fee = await s.chain.deployRaw(K.Tok, [1n, false], 'creator');
  const tree = round(s.A, [['alice', '10']], 6);
  await fee.send('creator', 'approve', [s.factory.address, tree.total]);
  await assert.rejects(create(s, { token: fee.address, tree }), /FeeOnTransfer/);
  // without the approve, the pull fails
  const tok = await s.chain.deployRaw(K.Tok, [0n, false], 'creator');
  await assert.rejects(create(s, { token: tok.address, tree }), /BadFunding/);
  await assert.rejects(create(s, { token: s.A('alice'), tree }), /NotAToken/);
});

test('the window: not before claimStart, not after the deadline; then anyone sweeps, only to the creator', async () => {
  const s = await setup();
  const tree = round(s.A, [['alice', '1'], ['bob', '2']]);
  const c = s.at(await create(s, { tree, startIn: 3n * DAY, days: 10n }));
  await assert.rejects(c.send('alice', 'claim', claimArgs(tree, s.A('alice'))), /NotOpen/);
  await assert.rejects(c.send('anyone', 'sweep'), /StillOpen/);
  s.chain.advance(3n * DAY);
  await c.send('alice', 'claim', claimArgs(tree, s.A('alice')));
  s.chain.advance(10n * DAY);
  await assert.rejects(c.send('bob', 'claim', claimArgs(tree, s.A('bob'))), /Closed/);
  const before = await s.chain.balance('creator');
  const ev = (await c.send('anyone', 'sweep')).find((e) => e?.name === 'Swept');
  assert.equal(ev.args.to, s.A('creator'));
  assert.equal(await s.chain.balance('creator') - before, 2n * E18);
});

test('abort: only the creator, only before any claim; then everything goes back at once', async () => {
  const s = await setup();
  const tree = round(s.A, [['alice', '5'], ['bob', '5']]);
  const c1 = s.at(await create(s, { tree, startIn: 2n * DAY }));
  await assert.rejects(c1.send('alice', 'abort'), /NotCreator/);
  await c1.send('creator', 'abort');
  await assert.rejects(c1.send('creator', 'abort'), /Closed/);
  const before = await s.chain.balance('creator');
  await c1.send('anyone', 'sweep');
  assert.equal(await s.chain.balance('creator') - before, 10n * E18);
  const c2 = s.at(await create(s, { tree }));
  await c2.send('bob', 'claim', claimArgs(tree, s.A('bob')));
  await assert.rejects(c2.send('creator', 'abort'), /ClaimsStarted/);
});

test('claimMany skips what was already claimed; a contract recipient cannot claim twice by re-entering', async () => {
  const s = await setup();
  const greedy = await s.chain.deployRaw(kit().Greedy, [], 'anyone');
  const g = getAddress(greedy.address);
  const csv = `${s.A('alice')},1\n${s.A('bob')},2\n${g},3`;
  const tree = core.buildTree(kec, core.parseList(csv, 18, kec).rows);
  const addr = await create(s, { tree });
  const c = s.at(addr);
  await c.send('alice', 'claim', claimArgs(tree, s.A('alice')));
  const all = [s.A('alice'), s.A('bob')].map((a) => { const p = core.proofFor(tree, a); return [p.index, a, p.amount, p.proof]; });
  const paid = await s.chain.staticCall(s.A('relayer'), addr, CAMPAIGN.encodeFunctionData('claimMany', [all]));
  assert.equal(CAMPAIGN.decodeFunctionResult('claimMany', paid.returnValue)[0], 1n);
  await c.send('relayer', 'claimMany', [all]);
  const gp = core.proofFor(tree, g);
  await greedy.send('anyone', 'arm', [addr, gp.index, gp.amount, gp.proof]);
  await c.send('anyone', 'claim', [gp.index, g, gp.amount, gp.proof]);
  assert.equal(await greedy.call('tries'), 1n);
  assert.equal(await s.chain.balance(at(g)), 3n * E18, 'paid once');
  assert.equal(await c.call('totalClaimed'), 6n * E18);
});

test('factory limits: settings, funding, the list URL; records each campaign by creator', async () => {
  const s = await setup();
  const tree = round(s.A, [['alice', '1']]);
  const now = s.chain.now();
  const make = (over = {}, value = tree.total) => s.factory.send('creator', 'create', [over.token ?? ZeroAddress, over.root ?? tree.root, over.total ?? tree.total,
    over.count ?? tree.count, over.start ?? now, over.deadline ?? now + 30n * DAY, over.uri ?? 'https://x.org/l.csv'], value);
  await assert.rejects(make({ root: `0x${'00'.repeat(32)}` }), /BadConfig/);
  await assert.rejects(make({ total: 0n }, 0n), /BadConfig/);
  await assert.rejects(make({ count: 0n }), /BadConfig/);
  await assert.rejects(make({ deadline: now + DAY - 1n }), /BadConfig/, 'at least one day');
  await assert.rejects(make({ deadline: now + 731n * DAY }), /BadConfig/, 'at most two years');
  await assert.rejects(make({ start: now + 91n * DAY, deadline: now + 120n * DAY }), /BadConfig/, 'starts within 90 days');
  await assert.rejects(make({}, tree.total - 1n), /BadFunding/);
  for (const uri of ['http://x.org/l.csv', 'javascript:alert(1)', 'https://x.org/a b', 'https://x.org/"x', `https://x.org/${'a'.repeat(250)}`, 'ipfs:/']) {
    await assert.rejects(make({ uri }), /BadURI/, uri);
  }
  await make({ uri: 'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi' });
  await make();
  assert.equal(await s.factory.call('campaignCount'), 2n);
  assert.equal((await s.factory.call('campaignsOf', [s.A('creator')])).length, 2);
  assert.equal(await s.factory.call('isCampaign', [s.A('alice')]), false);
});

test('multisend: native split exactly; tokens straight from the sender; all or nothing; limits', async () => {
  const s = await setup();
  const m = await s.chain.deploy('Multisend', [], 'anyone');
  const to = [s.A('alice'), s.A('bob')];
  const before = await s.chain.balance('bob');
  await m.send('creator', 'sendNative', [to, [1n, 2n * E18]], 2n * E18 + 1n);
  assert.equal(await s.chain.balance('bob') - before, 2n * E18);
  assert.equal(await s.chain.balance(at(m.address)), 0n, 'holds nothing');
  await assert.rejects(m.send('creator', 'sendNative', [to, [1n, 2n]], 4n), /BadValue/);
  await assert.rejects(m.send('creator', 'sendNative', [to, [1n]], 1n), /BadInput/);
  await assert.rejects(m.send('creator', 'sendNative', [[s.A('alice'), ZeroAddress], [1n, 1n]], 2n), /BadInput/);
  await assert.rejects(m.send('creator', 'sendNative', [[s.A('alice')], [0n]], 0n), /BadInput/);
  const many = Array.from({ length: 501 }, () => getAddress(hexlify(randomBytes(20))));
  await assert.rejects(m.send('creator', 'sendNative', [many, many.map(() => 1n)], 501n), /BadInput/);
  for (const noReturn of [false, true]) {
    const tok = await s.chain.deployRaw(kit().Tok, [0n, noReturn], 'creator');
    await tok.send('creator', 'approve', [m.address, 30n]);
    await m.send('creator', 'sendToken', [tok.address, to, [10n, 20n]]);
    assert.equal(await tok.call('balanceOf', [s.A('bob')]), 20n);
    assert.equal(await tok.call('balanceOf', [m.address]), 0n);
    await assert.rejects(m.send('creator', 'sendToken', [tok.address, to, [10n, 20n]]), /PayFailed/, 'allowance used up: nothing moves');
    assert.equal(await tok.call('balanceOf', [s.A('alice')]), 10n);
  }
});

test('same address on every chain: CREATE2 through the standard deployer, no constructor arguments', async () => {
  const rec = JSON.parse(readFileSync(new URL('../deployments/airdrop-service.json', import.meta.url), 'utf8'));
  for (const [key, name] of [['factory', 'AirdropFactory'], ['multisend', 'Multisend']]) {
    const a = art(name);
    assert.equal(rec[key].address, getCreate2Address(rec.create2Deployer, rec.salt, keccak256(a.bytecode)), name);
    assert.equal(rec[key].runtimeCodeHash, keccak256(a.deployedBytecode), name);
    assert.equal(a.input.settings.evmVersion, 'paris');
  }
  assert.equal(rec.factory.address, core.SERVICE.factory);
  assert.equal(rec.multisend.address, core.SERVICE.multisend);
  assert.equal(rec.factory.runtimeCodeHash, core.SERVICE.factoryCodeHash);
  assert.equal(rec.multisend.runtimeCodeHash, core.SERVICE.multisendCodeHash);
  // on a chain where the deterministic deployer exists, sending salt ++ initcode to it lands the factory there
  const chain = await createChain(['anyone']);
  await chain.putCode(rec.create2Deployer, '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3');
  const r = await chain.rawSend(chain.acct.anyone.toString(), rec.create2Deployer, rec.salt + art('AirdropFactory').bytecode.slice(2));
  assert.ok(r.ok);
  assert.equal(keccak256(await chain.code(rec.factory.address)), rec.factory.runtimeCodeHash);
});

test('the hub\'s calls are the contracts\' ABI (selectors and encodings)', () => {
  const F = new Interface(art('AirdropFactory').abi);
  const M = new Interface(art('Multisend').abi);
  const a = getAddress(hexlify(randomBytes(20)));
  const root = keccak256('0x01');
  assert.equal(core.encodeCreate({ token: a, root, total: 5n, count: 2, start: 10n, deadline: 99n, uri: 'https://x.org/l.csv' }),
    F.encodeFunctionData('create', [a, root, 5n, 2n, 10n, 99n, 'https://x.org/l.csv']));
  assert.equal(core.encodeClaim(3, a, 7n, [root, root]), CAMPAIGN.encodeFunctionData('claim', [3n, a, 7n, [root, root]]));
  assert.equal(core.encodeSendNative([a, a], [1n, 2n]), M.encodeFunctionData('sendNative', [[a, a], [1n, 2n]]));
  assert.equal(core.encodeSendToken(a, [a], [1n]), M.encodeFunctionData('sendToken', [a, [a], [1n]]));
  assert.equal(core.encodeAddr(core.SEL.campaignsOf, a), F.encodeFunctionData('campaignsOf', [a]));
  assert.equal(core.SEL.isCampaign, F.getFunction('isCampaign').selector);
  for (const fn of ['info', 'isClaimed', 'sweep', 'abort']) assert.equal(core.SEL[fn], CAMPAIGN.getFunction(fn).selector, fn);
  const infoRet = CAMPAIGN.encodeFunctionResult('info', [a, a, root, 10n, 2n, 5n, 9n, 3n, 1n, false, 7n, 'https://x.org/l.csv']);
  assert.deepEqual(core.decodeInfo(infoRet), { token: a.toLowerCase(), creator: a.toLowerCase(), root, total: 10n, count: 2, start: 5, deadline: 9, claimed: 3n, claimCount: 1, aborted: false, balance: 7n, uri: 'https://x.org/l.csv' });
  assert.deepEqual(core.decodeAddresses(F.encodeFunctionResult('campaignsOf', [[a, a]])), [a.toLowerCase(), a.toLowerCase()]);
});

/** Opcodes of runtime code, skipping PUSH data. */
function opcodes(hexCode) {
  const b = getBytes(hexCode);
  const ops = [];
  for (let i = 0; i < b.length; i++) { ops.push(b[i]); if (b[i] >= 0x60 && b[i] <= 0x7f) i += b[i] - 0x5f; }
  return ops;
}

test('no PUSH0 (0x5f) in any of the three contracts, so they run on chains before Shanghai', () => {
  for (const n of ['AirdropFactory', 'AirdropCampaign', 'Multisend']) {
    const a = art(n);
    assert.ok(!opcodes(a.deployedBytecode).includes(0x5f), n);
  }
});

test('a large list: the hub\'s published file round-trips, matches the campaign, and its proofs pass on chain', async () => {
  const s = await setup();
  const rows = Array.from({ length: 777 }, (_, i) => ({ address: hexlify(randomBytes(20)).toLowerCase(), amount: BigInt(i + 1) * 10n ** 15n }));
  const tree = core.buildTree(kec, rows);
  const file = core.listFile(tree);
  const again = core.readListFile(kec, file);
  assert.equal(again.root, tree.root);
  const addr = await create(s, { tree });
  const info = core.decodeInfo((await s.chain.staticCall(s.A('anyone'), addr, CAMPAIGN.encodeFunctionData('info', []))).returnValue);
  assert.equal(core.checkList(again, info), 'ok');
  assert.equal(core.stateOf(info, Number(s.chain.now())), 'open');
  for (const i of [0, 1, 388, 775, 776]) {
    const e = again.entries[i];
    const p = core.proofFor(again, e.address);
    assert.equal(core.rootOf(kec, p.index, e.address, p.amount, p.proof), tree.root);
    assert.equal(await s.at(addr).call('verifyProof', [p.index, e.address, p.amount, p.proof]), true, `entry ${i}`);
  }
  // a list file changed by one unit, reordered, or with another header does not pass
  const lines = file.trim().split('\n');
  const bumped = [...lines]; bumped[5] = bumped[5].replace(/,(\d+)$/, (_, v) => `,${BigInt(v) + 1n}`);
  assert.equal(core.checkList(core.readListFile(kec, `${bumped.join('\n')}\n`), info), 'root');
  const swapped = [...lines]; [swapped[3], swapped[4]] = [swapped[4], swapped[3]];
  assert.throws(() => core.readListFile(kec, swapped.join('\n')), /bad-list/);
  assert.throws(() => core.readListFile(kec, `address,amount\n${lines.slice(1).join('\n')}`), /bad-list/);
});
