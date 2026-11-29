// SafeTokenFactory / SafeToken on an in-memory EVM (chain id 3659): what a creator gets, what nobody can do, the
// inputs the factory refuses, permit (EIP-2612), and Neuro's own reading of a token it makes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Interface, Wallet, Signature, keccak256, toUtf8Bytes } from 'ethers';
import { createChain } from './helpers/evm.js';

const E18 = 10n ** 18n;
const art = (n) => JSON.parse(readFileSync(new URL(`../artifacts/${n}.json`, import.meta.url), 'utf8'));
const TOKEN = new Interface(art('SafeToken').abi);
const signer = new Wallet('0x' + '42'.repeat(32));

async function setup() {
  const chain = await createChain(['alice', 'bob', 'carol'], { signer: signer.address }, { chainId: 3659 });
  const factory = await chain.deploy('SafeTokenFactory', [], 'alice');
  const make = async (from, name, symbol, whole) => {
    const ev = (await factory.send(from, 'create', [name, symbol, whole])).find((e) => e?.name === 'TokenCreated');
    return ev.args.token;
  };
  const tok = (addr) => ({
    call: (fn, args = []) => chain.callAt(addr, TOKEN, fn, args),
    send: (from, fn, args = []) => chain.sendTo(from, addr, TOKEN, fn, args),
  });
  return { chain, factory, make, tok };
}

test('create: the whole fixed supply goes to the creator; the factory records it; the event names it', async () => {
  const { chain, factory, make, tok } = await setup();
  const addr = await make('bob', 'Good Coin', 'GOOD', 1_000_000n);
  const t = tok(addr);
  assert.equal(await t.call('name'), 'Good Coin');
  assert.equal(await t.call('symbol'), 'GOOD');
  assert.equal(await t.call('decimals'), 18n);
  assert.equal(await t.call('totalSupply'), 1_000_000n * E18);
  assert.equal(await t.call('balanceOf', [chain.acct.bob.toString()]), 1_000_000n * E18);
  assert.equal(await t.call('owner'), '0x0000000000000000000000000000000000000000');
  assert.equal((await t.call('factory')).toLowerCase(), factory.address.toLowerCase());
  assert.equal(await factory.call('isSafeToken', [addr]), true);
  assert.equal(await factory.call('isSafeToken', [chain.acct.bob.toString()]), false);
  assert.equal(await factory.call('allTokensLength'), 1n);
  assert.equal((await factory.call('allTokens', [0n])).toLowerCase(), addr.toLowerCase());
  await make('carol', 'Second', 'TWO', 1n);
  assert.equal(await factory.call('allTokensLength'), 2n);
});

test('nobody has power over holders: the only functions are ERC-20, burn-your-own and permit', () => {
  const fns = new Interface(art('SafeToken').abi).fragments.filter((f) => f.type === 'function').map((f) => f.name).sort();
  assert.deepEqual(fns, ['DOMAIN_SEPARATOR', 'allowance', 'approve', 'balanceOf', 'burn', 'decimals', 'factory', 'name', 'nonces', 'owner', 'permit', 'symbol', 'totalSupply', 'transfer', 'transferFrom']);
  const ffns = new Interface(art('SafeTokenFactory').abi).fragments.filter((f) => f.type === 'function').map((f) => f.name).sort();
  assert.deepEqual(ffns, ['MAX_NAME', 'MAX_SUPPLY_WHOLE', 'MAX_SYMBOL', 'allTokens', 'allTokensLength', 'create', 'isSafeToken'], 'the factory has no owner, fee or settings either');
  // no SELFDESTRUCT (0xff) or DELEGATECALL (0xf4) opcode in the token's runtime code
  const code = art('SafeToken').deployedBytecode.slice(2);
  const ops = [];
  for (let i = 0; i < code.length; i += 2) {
    const op = parseInt(code.slice(i, i + 2), 16);
    if (op === 0xfe && i > 0) break; // INVALID marks the start of the metadata
    ops.push(op);
    if (op >= 0x60 && op <= 0x7f) i += (op - 0x5f) * 2; // PUSH data
  }
  assert.ok(!ops.includes(0xff) && !ops.includes(0xf4));
});

test('transfers, allowances (infinite stays infinite), burn of your own only, no transfer to the zero address', async () => {
  const { chain, make, tok } = await setup();
  const t = tok(await make('alice', 'Plain', 'PLN', 100n));
  const [a, b, c] = ['alice', 'bob', 'carol'].map((n) => chain.acct[n].toString());
  await t.send('alice', 'transfer', [b, 10n * E18]);
  assert.equal(await t.call('balanceOf', [b]), 10n * E18);
  await assert.rejects(t.send('bob', 'transfer', [c, 11n * E18]), /InsufficientBalance/);
  await assert.rejects(t.send('alice', 'transfer', ['0x0000000000000000000000000000000000000000', 1n]), /InvalidReceiver/);
  await t.send('alice', 'approve', [c, 5n * E18]);
  await t.send('carol', 'transferFrom', [a, c, 2n * E18]);
  assert.equal(await t.call('allowance', [a, c]), 3n * E18);
  await assert.rejects(t.send('carol', 'transferFrom', [a, c, 4n * E18]), /InsufficientAllowance/);
  const MAX = 2n ** 256n - 1n;
  await t.send('alice', 'approve', [c, MAX]);
  await t.send('carol', 'transferFrom', [a, c, 1n * E18]);
  assert.equal(await t.call('allowance', [a, c]), MAX);
  await t.send('bob', 'burn', [4n * E18]);
  assert.equal(await t.call('totalSupply'), 96n * E18);
  assert.equal(await t.call('balanceOf', [b]), 6n * E18);
  await assert.rejects(t.send('bob', 'burn', [7n * E18]), /InsufficientBalance/);
});

test('the factory refuses names and symbols that could carry markup, links or confusion, and silly supplies', async () => {
  const { factory } = await setup();
  const bad = [
    ['', 'OK', 1n, /BadName/], ['x'.repeat(33), 'OK', 1n, /BadName/], [' Lead', 'OK', 1n, /BadName/], ['Trail ', 'OK', 1n, /BadName/],
    ['<script>', 'OK', 1n, /BadName/], ['claim.com', 'OK', 1n, /BadName/], ['a/b', 'OK', 1n, /BadName/], ['Quote"', 'OK', 1n, /BadName/],
    ['Thai ไทย', 'OK', 1n, /BadName/], ['Ok', '', 1n, /BadSymbol/], ['Ok', 'TOOLONGSYMBOL', 1n, /BadSymbol/], ['Ok', 'A-B', 1n, /BadSymbol/],
    ['Ok', 'A B', 1n, /BadSymbol/], ['Ok', 'OK', 0n, /BadSupply/], ['Ok', 'OK', 10n ** 15n + 1n, /BadSupply/],
  ];
  for (const [n, s, w, re] of bad) await assert.rejects(factory.send('alice', 'create', [n, s, w]), re, `${n} / ${s} / ${w}`);
  // the edges that are allowed
  await factory.send('alice', 'create', ['x'.repeat(32), 'A'.repeat(11), 10n ** 15n]);
  await factory.send('alice', 'create', ['My-Token_2', 'MT2', 1n]);
});

test('permit (EIP-2612): a signature from the holder approves once; replay, a wrong signer, high-s and expiry are refused', async () => {
  const { chain, make, tok } = await setup();
  const addr = await make('signer', 'Permit Coin', 'PRM', 10n);
  const t = tok(addr);
  const spender = chain.acct.bob.toString();
  const deadline = chain.now() + 3600n;
  const domain = { name: 'Permit Coin', version: '1', chainId: 3659, verifyingContract: addr };
  const types = { Permit: [{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'nonce', type: 'uint256' }, { name: 'deadline', type: 'uint256' }] };
  const sign = async (nonce, w = signer) => Signature.from(await w.signTypedData(domain, types, { owner: signer.address, spender, value: 5n * E18, nonce, deadline }));
  const s0 = await sign(0n);
  await t.send('carol', 'permit', [signer.address, spender, 5n * E18, deadline, s0.v, s0.r, s0.s]);
  assert.equal(await t.call('allowance', [signer.address, spender]), 5n * E18);
  assert.equal(await t.call('nonces', [signer.address]), 1n);
  await assert.rejects(t.send('carol', 'permit', [signer.address, spender, 5n * E18, deadline, s0.v, s0.r, s0.s]), /InvalidSignature/, 'replay');
  const other = await sign(1n, new Wallet('0x' + '43'.repeat(32)));
  await assert.rejects(t.send('carol', 'permit', [signer.address, spender, 5n * E18, deadline, other.v, other.r, other.s]), /InvalidSignature/, 'wrong signer');
  const s1 = await sign(1n);
  const N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141n;
  const highS = '0x' + (N - BigInt(s1.s)).toString(16).padStart(64, '0');
  await assert.rejects(t.send('carol', 'permit', [signer.address, spender, 5n * E18, deadline, s1.v === 27 ? 28 : 27, s1.r, highS]), /InvalidSignature/, 'high-s twin');
  chain.advance(7200);
  await assert.rejects(t.send('carol', 'permit', [signer.address, spender, 5n * E18, deadline, s1.v, s1.r, s1.s]), /PermitExpired/);
  assert.equal(await t.call('DOMAIN_SEPARATOR'), keccak256(new Interface([]).getAbiCoder().encode(['bytes32', 'bytes32', 'bytes32', 'uint256', 'address'],
    [keccak256(toUtf8Bytes('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)')), keccak256(toUtf8Bytes('Permit Coin')), keccak256(toUtf8Bytes('1')), 3659n, addr])));
});

test("Neuro reads a token the factory made as an ERC-20 with ownership renounced and nothing risky", async () => {
  let reader;
  try { reader = await import('../../zetaphy-neuro/src/reader.js'); } catch (e) { throw new Error(`zetaphy-neuro needs npm ci for this test: ${e.message}`); }
  const { chain, make } = await setup();
  const addr = await make('alice', 'Neuro Checked', 'NCK', 1_000n);
  const rpc = { async call(method, params) {
    if (method === 'eth_getCode') return chain.code(params[0]);
    if (method === 'eth_getStorageAt') return chain.storageAt(params[0], params[1]);
    if (method === 'eth_call') { const r = await chain.staticCall(params[0].from ?? '0x' + '00'.repeat(20), params[0].to, params[0].data); if (!r.ok) throw new Error('execution reverted'); return r.returnValue; }
    if (method === 'eth_chainId') return '0xe4b';
    throw new Error(`not mocked: ${method}`);
  } };
  const rep = await reader.readContract('zetaphyMainnet', addr, { rpc, simulate: false, sourcify: false, fetchImpl: async () => { throw new Error('offline'); } });
  const ids = rep.analysis.findings.map((f) => f.id);
  assert.ok(ids.includes('erc20'), ids.join());
  assert.ok(ids.includes('owner-renounced'), ids.join());
  for (const risky of ['can-mint', 'owner-active', 'owner-unknown', 'proxy-upgradeable', 'can-blacklist', 'can-pause', 'fee-changeable']) assert.ok(!ids.includes(risky), `${risky} in ${ids.join()}`);
  assert.ok(['info', 'low'].includes(rep.analysis.level), `level ${rep.analysis.level}: ${JSON.stringify(rep.analysis.findings.map((f) => [f.id, f.severity]))}`);
});

test('build is reproducible and the deploy record names the committed runtime code', async () => {
  const { execFileSync } = await import('node:child_process');
  assert.match(execFileSync(process.execPath, [new URL('../scripts/build.js', import.meta.url).pathname, '--check'], { encoding: 'utf8' }), /artifacts match a fresh build/);
  const { deploymentRecord } = await import('../scripts/deploy.js');
  const r = deploymentRecord({ address: '0x' + '11'.repeat(20), tx: '0x' + '22'.repeat(32), block: 5, deployer: '0x' + '33'.repeat(20) });
  assert.equal(r.chainId, 3659);
  assert.equal(r.runtimeCodeHash, keccak256(art('SafeTokenFactory').deployedBytecode));
});
