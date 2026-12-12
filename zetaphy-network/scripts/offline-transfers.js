#!/usr/bin/env node
// Offline transfers in 3 steps: any coin, fee in ZTPHY, quantum-safe (ML-DSA-44). docs/OFFLINE-TRANSFERS.md.
// contracts/ZetaphyOfflineTransfers.sol; the signing side is src/qsafe/offline.js.
//
//   node scripts/offline-transfers.js 1 --ztphy 5 [--token 0x… --amount 100]      [เปลี่ยนเชน] fill the vault (online)
//   node scripts/offline-transfers.js 2 --to 0x… --amount 1.5 [--token 0x… --decimals 6] [--fee 0.01] [--hours 72]
//                                                                                 [อ่าน] sign with no internet: prints ZOTX1:…
//   node scripts/offline-transfers.js 3 <ZOTX1:… | file>                          [เปลี่ยนเชน] send it (anyone online)
//   node scripts/offline-transfers.js check <ZOTX1:… | file>                      [อ่าน] what step 3 would do
//   node scripts/offline-transfers.js claim                                       [เปลี่ยนเชน] ZTPHY someone else sent to you
//   node scripts/offline-transfers.js vault                                       [อ่าน] the vault key and what it holds
//   node scripts/offline-transfers.js deploy [--send yes]                         [เปลี่ยนเชน] the owner, once per chain
//   node scripts/offline-transfers.js verify                                      [อ่าน] the deployment on chain
//
// The vault key: an ML-DSA-44 seed in ~/.zetaphy/offline-vault.seed (made on first use; scrypt + AES-GCM sealed when
// ZETAPHY_PASSPHRASE is set). Keep a copy: only this key can move what is in the vault. Step 2 needs no network.
// Steps 1 and 3 pay gas from an ordinary wallet: KEYSTORE (default ~/ztphy-deployer/keystore.json), passphrase in M.
// env: ZETAPHY_RPC (default https://rpc.sawasdeecoin.com), OT_FILE (default deployments/offline-transfers-<chain>.json).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { JsonRpcProvider, Wallet, Contract, ContractFactory, getAddress, parseUnits, formatUnits, hexlify } from 'ethers';
import { loadOrCreatePq } from '../src/pq.js';
import { HOME } from '../src/keys.js';
import { signPQTransfer, checkPQTransfer, pqSendArgs, encodePQTransfer, decodePQTransfer, NATIVE } from '../src/qsafe/offline.js';

export const MAINNET = 3659;
export const THREAT_REGISTRY = { [MAINNET]: '0xaACfc7Cf7148b7AE530c2Ab891D4220E648A2139' };
const ART = JSON.parse(readFileSync(new URL('../artifacts/ZetaphyOfflineTransfers.json', import.meta.url), 'utf8'));
const ERC20 = ['function approve(address,uint256) returns (bool)', 'function allowance(address,address) view returns (uint256)', 'function decimals() view returns (uint8)', 'function symbol() view returns (string)'];
const REASONS = ['ok', 'expired', 'nonce already used', 'bad signature or key', 'bad transfer', 'not enough ZTPHY in the vault', 'not enough of the token in the vault', 'token flagged by Neuro'];

const argsOf = (argv) => { const o = { _: [] }; for (let i = 0; i < argv.length; i++) argv[i].startsWith('--') ? (o[argv[i].slice(2)] = argv[++i]) : o._.push(argv[i]); return o; };
const say = (...a) => console.log(...a);
const recordFile = (chainId) => process.env.OT_FILE || fileURLToPath(new URL(`../deployments/offline-transfers-${chainId}.json`, import.meta.url));

/** Step 2 as a pure function (no network): the signed transfer for `o` (CLI options) from the vault key. */
export function buildTransfer(key, { chainId, contract }, o, { now = Math.floor(Date.now() / 1000), nonce } = {}) {
  if (!o.to || !o.amount) throw new Error('--to and --amount are needed');
  const token = o.token ? getAddress(o.token) : NATIVE;
  if (token !== NATIVE && o.decimals == null) throw new Error('--decimals is needed for a token (step 2 runs offline and cannot ask the token)');
  const decimals = token === NATIVE ? 18 : Number(o.decimals);
  const hours = Number(o.hours ?? 72);
  if (!(hours > 0 && hours <= 24 * 366)) throw new Error('--hours: 1 to 8784');
  return signPQTransfer(key, { chainId, contract }, {
    token, to: getAddress(o.to), amount: parseUnits(String(o.amount), decimals), fee: parseUnits(String(o.fee ?? '0.01'), 18),
    nonce: nonce ?? BigInt(hexlify(randomBytes(8))), deadline: BigInt(now + Math.round(hours * 3600)),
  });
}

const readTransfer = (x) => decodePQTransfer(existsSync(String(x)) ? readFileSync(x, 'utf8') : x);

async function main(argv) {
  const o = argsOf(argv), cmd = o._[0];
  const vaultKey = () => loadOrCreatePq(join(HOME, 'offline-vault.seed'));

  if (cmd === '2') { // offline: no provider at all
    const chainId = Number(o['chain-id'] ?? MAINNET);
    const file = recordFile(chainId);
    const contract = o.contract ?? (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).address : null);
    if (!contract) throw new Error(`no contract: pass --contract 0x… (or have ${file})`);
    const s = buildTransfer(vaultKey(), { chainId, contract }, o);
    const text = encodePQTransfer(s), out = `transfer-${s.transfer.nonce}.txt`;
    writeFileSync(out, `${text}\n`);
    say(`signed offline (ML-DSA-44): ${o.amount} ${o.token ? `of ${s.transfer.token}` : 'ZTPHY'} to ${s.transfer.to}, fee ${o.fee ?? '0.01'} ZTPHY, valid ${o.hours ?? 72} h`);
    say(`saved ${out} (${text.length} characters). Give it to the receiver as a file or text; whoever is online first runs step 3.`);
    return;
  }

  if (!['1', '3', 'check', 'claim', 'vault', 'deploy', 'verify'].includes(cmd)) { // help, no network
    say(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 19).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return;
  }
  const provider = new JsonRpcProvider(process.env.ZETAPHY_RPC || 'https://rpc.sawasdeecoin.com', undefined, { staticNetwork: true });
  const chainId = Number((await provider.getNetwork()).chainId);
  const file = recordFile(chainId);
  const rec = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const wallet = async () => {
    if (!process.env.M) throw new Error('M is not set: read -rs M; export M (the passphrase of KEYSTORE)');
    const ks = process.env.KEYSTORE || join(process.env.HOME, 'ztphy-deployer', 'keystore.json');
    return (await Wallet.fromEncryptedJson(readFileSync(ks, 'utf8'), process.env.M.trim())).connect(provider);
  };
  const ot = (runner = provider) => {
    if (!rec?.address) throw new Error(`not deployed on chain ${chainId} (no ${file}): run deploy first`);
    return new Contract(rec.address, ART.abi, runner);
  };

  if (cmd === 'deploy') {
    if (rec?.address && (await provider.getCode(rec.address)) !== '0x') { say(`already deployed: ${rec.address}`); return; }
    const threats = o.threats ? getAddress(o.threats) : (THREAT_REGISTRY[chainId] ?? NATIVE);
    say(`chain ${chainId}: ZetaphyOfflineTransfers(threats = ${threats}), ${(ART.bytecode.length - 2) / 2} bytes, no owner, no setting`);
    if (o.send !== 'yes') { say('plan only: add --send yes to deploy'); return; }
    const c = await new ContractFactory(ART.abi, ART.bytecode, await wallet()).deploy(threats);
    await c.waitForDeployment();
    const r = { chainId, address: getAddress(await c.getAddress()), threats, tx: c.deploymentTransaction()?.hash ?? null, at: new Date().toISOString() };
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(r, null, 2)}\n`);
    say(`deployed ${r.address}; saved ${file}`);
  } else if (cmd === 'verify') {
    const c = ot(), code = await provider.getCode(rec.address);
    const threats = getAddress(await c.threats()), want = getAddress(rec.threats);
    say(`${code !== '0x' ? 'ok ' : 'BAD'} code at ${rec.address} (${(code.length - 2) / 2} bytes)`);
    say(`${threats === want ? 'ok ' : 'BAD'} threats() = ${threats}`);
    say(`${(await c.MLDSA()).toLowerCase() === '0x0000000000000000000000000000000000000900' ? 'ok ' : 'BAD'} ML-DSA-44 precompile 0x…0900`);
    if (code === '0x' || threats !== want) process.exitCode = 1;
  } else if (cmd === 'vault') {
    const k = vaultKey(), c = ot();
    say(`vault key ${k.keyHash}${k.created ? ' (new: keep a copy of ' + k.file + ')' : ''}\nZTPHY     ${formatUnits(await c.held(k.keyHash, NATIVE), 18)}`);
    if (o.token) say(`token     ${await c.held(k.keyHash, getAddress(o.token))} (raw units)`);
  } else if (cmd === '1') {
    const k = vaultKey(), w = await wallet(), c = ot(w);
    const value = parseUnits(String(o.ztphy ?? '0'), 18);
    let token = NATIVE, amount = 0n;
    if (o.token) {
      token = getAddress(o.token);
      const t = new Contract(token, ERC20, w);
      amount = parseUnits(String(o.amount), Number(await t.decimals()));
      if ((await t.allowance(w.address, rec.address)) < amount) { say(`approving ${o.amount} ${await t.symbol()}…`); await (await t.approve(rec.address, amount)).wait(); }
    }
    if (value === 0n && amount === 0n) throw new Error('nothing to fill: --ztphy and/or --token --amount');
    const tx = await c.fill(k.publicKey, token, amount, { value });
    await tx.wait();
    say(`filled vault ${k.keyHash}: ${o.ztphy ?? 0} ZTPHY${o.token ? ` + ${o.amount} of ${token}` : ''} (tx ${tx.hash}). Next: step 2, offline.`);
  } else if (cmd === 'claim') {
    const w = await wallet(), c = ot(w), owed = await c.owed(w.address);
    if (owed === 0n) { say(`nothing owed to ${w.address}`); return; }
    const tx = await c.claim();
    await tx.wait();
    say(`claimed ${formatUnits(owed, 18)} ZTPHY to ${w.address} (tx ${tx.hash})`);
  } else if (cmd === '3' || cmd === 'check') {
    const s = readTransfer(o._[1]), c = ot();
    if (getAddress(s.contract) !== getAddress(rec.address) || BigInt(s.chainId) !== BigInt(chainId)) throw new Error('signed for another chain or contract');
    const t = s.transfer;
    const vault = { ztphy: await c.held(t.key, NATIVE), token: t.token === NATIVE ? 0n : await c.held(t.key, t.token) };
    const off = checkPQTransfer(s, { vault, used: await c.isNonceUsed(t.key, t.nonce), chainId, contract: rec.address });
    const code = Number(await c.check(...pqSendArgs(s)));
    say(`offline check: ${off.reason}\non chain:      ${REASONS[code] ?? code}`);
    if (code !== 0) { process.exitCode = 1; return; }
    if (cmd === '3') {
      const tx = await ot(await wallet()).send(...pqSendArgs(s));
      await tx.wait();
      const waits = t.token === NATIVE && getAddress(t.to) !== getAddress(await (await wallet()).getAddress());
      say(`sent: ${t.amount} (raw) to ${t.to}; fee ${formatUnits(t.fee, 18)} ZTPHY to you (tx ${tx.hash})${waits ? '. The receiver runs `claim` to take the ZTPHY.' : ''}`);
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message ?? e); process.exit(1); });
}
