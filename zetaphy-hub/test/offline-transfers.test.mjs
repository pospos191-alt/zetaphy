// Offline transfers, the hub's pure part (offline-transfers-core.js), against ethers, the contract's ABI and the CLI
// (zetaphy-network/src/qsafe/offline.js): the digest, a transfer signed here decodes and checks in the CLI and the
// other way round (one ZOTX1: format), the offline check's reasons, and the calldata.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Interface, AbiCoder, keccak256, getAddress } from 'ethers';
import * as ot from '../offline-transfers-core.js';
import * as cli from '../../zetaphy-network/src/qsafe/offline.js';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const { keccak_256: k, ml_dsa44: ml } = await import('../../zetaphy-wallet/vendor/pqwallet.js');
const I = new Interface(JSON.parse(readFileSync(join(HERE, '..', 'zetaphy-network', 'artifacts', 'ZetaphyOfflineTransfers.json'), 'utf8')).abi);
const abi = AbiCoder.defaultAbiCoder();
const hex = (b) => `0x${Buffer.from(b).toString('hex')}`;
const CTX = { chainId: 3659, contract: '0x3f1b684a7daba92b2a3eb58411fd76ff3b93bf99' };
const vault = ml.keygen(new Uint8Array(32).fill(5));
const TO = '0x' + '7c'.repeat(20), TOKEN = '0x' + '5d'.repeat(20);
const NOW = 1_800_000_000;
const T = { to: TO, amount: 15n * 10n ** 17n, fee: 10n ** 16n, nonce: 12345678901234n, deadline: BigInt(NOW + 3600) };

test('digest, key hash and calldata match ethers and the contract ABI', () => {
  const key = ot.keyHash(k, vault.publicKey);
  assert.equal(key, keccak256(vault.publicKey));
  const t = { ...T, key, token: ot.NATIVE };
  assert.equal(ot.transferDigest(k, CTX, t), cli.pqTransferDigest(CTX, t).toLowerCase());
  assert.equal(ot.transferDigest(k, CTX, t), keccak256(abi.encode(['string', 'uint256', 'address', 'bytes32', 'address', 'address', 'uint256', 'uint256', 'uint256', 'uint256'],
    [ot.TAG, 3659n, CTX.contract, key, ot.NATIVE, TO, T.amount, T.fee, T.nonce, T.deadline])));
  const s = ot.signTransfer(k, ml, vault, CTX, { ...T, token: TOKEN });
  const tup = cli.pqTransferTuple(s.transfer);
  assert.equal(ot.sendData(k, s), I.encodeFunctionData('send', [tup, s.publicKey, s.sig]));
  assert.equal(ot.checkData(k, s), I.encodeFunctionData('check', [tup, s.publicKey, s.sig]));
  assert.equal(ot.fillData(k, vault.publicKey, TOKEN, 7n), I.encodeFunctionData('fill', [hex(vault.publicKey), TOKEN, 7n]));
  assert.equal(ot.fillData(k, vault.publicKey), I.encodeFunctionData('fill', [hex(vault.publicKey), ot.NATIVE, 0n]));
  assert.equal(ot.claimData(k), I.encodeFunctionData('claim', []));
  assert.equal(ot.heldData(k, key, TOKEN), I.encodeFunctionData('held', [key, TOKEN]));
  assert.equal(ot.owedData(k, TO), I.encodeFunctionData('owed', [TO]));
  assert.equal(ot.usedData(k, key, 9n), I.encodeFunctionData('isNonceUsed', [key, 9n]));
  assert.equal(ot.reasonOf(abi.encode(['uint8'], [7])), 'flagged');
  assert.equal(ot.reasonOf(abi.encode(['uint8'], [0])), 'ok');
});

test('one ZOTX1: format: signed here checks in the CLI, signed by the CLI checks here', () => {
  const s = ot.signTransfer(k, ml, vault, CTX, T);
  const text = ot.encodeTransfer(s);
  const viaCli = cli.decodePQTransfer(text);
  assert.equal(cli.checkPQTransfer(viaCli, { now: NOW, chainId: 3659, contract: CTX.contract }).ok, true);
  assert.equal(viaCli.transfer.to, getAddress(TO));
  // the CLI's own signing (src/pq.js key shape: publicKey hex, sign(digestHex) -> sig hex)
  const key = { publicKey: hex(vault.publicKey), sign: (d) => hex(ml.sign(Buffer.from(d.slice(2), 'hex'), vault.secretKey)) };
  const cs = cli.signPQTransfer(key, CTX, { ...T, token: TOKEN });
  const back = ot.decodeTransfer(cli.encodePQTransfer(cs));
  assert.deepEqual(ot.checkTransfer(k, ml, back, { now: NOW, ...CTX }), { ok: true, reason: 'ok' });
  assert.equal(back.transfer.token, TOKEN);
  assert.equal(ot.decodeTransfer(text).transfer.amount, T.amount);
});

test('the offline check: chain, contract, expiry, nonce, signature, vault balances; junk text refused', () => {
  const s = ot.signTransfer(k, ml, vault, CTX, T);
  const chk = (o, x = s) => ot.checkTransfer(k, ml, x, { now: NOW, ...CTX, ...o }).reason;
  assert.equal(chk({}), 'ok');
  assert.equal(chk({ chainId: 56 }), 'chain');
  assert.equal(chk({ contract: TO }), 'contract');
  assert.equal(chk({ now: NOW + 3601 }), 'expired');
  assert.equal(chk({ used: true }), 'used');
  assert.equal(chk({}, { ...s, transfer: { ...s.transfer, amount: s.transfer.amount + 1n } }), 'badSig');
  const other = ml.keygen(new Uint8Array(32).fill(6));
  assert.equal(chk({}, { ...s, publicKey: hex(other.publicKey) }), 'badSig');
  assert.equal(chk({ vault: { ztphy: T.amount + T.fee } }), 'ok');
  assert.equal(chk({ vault: { ztphy: T.amount + T.fee - 1n } }), 'noZtphy');
  const st = ot.signTransfer(k, ml, vault, CTX, { ...T, token: TOKEN });
  assert.equal(chk({ vault: { ztphy: T.fee, token: T.amount - 1n } }, st), 'noToken');
  for (const bad of ['', 'ZOTX1:', 'ZOTX1:!!', 'ZPQC1:abc', `ZOTX1:${'A'.repeat(20000)}`]) assert.throws(() => ot.decodeTransfer(bad), /format/);
  assert.throws(() => ot.signTransfer(k, ml, vault, CTX, { ...T, amount: 0n }), /amount/);
  assert.throws(() => ot.signTransfer(k, ml, vault, CTX, { ...T, to: ot.NATIVE }), /to/);
  assert.ok(ot.newNonce() < 2n ** 64n);
});
