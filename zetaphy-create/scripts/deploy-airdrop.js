#!/usr/bin/env node
// Puts the airdrop service (AirdropFactory + Multisend, contracts/portable/) on an EVM chain, at the same address on
// every chain: CREATE2 through the standard deterministic deployer 0x4e59b44847b379578588920cA78FbF26c0B4956C with
// salt 0 and no constructor arguments. Anyone may do it on any chain; the result is the same contracts.
//   node scripts/deploy-airdrop.js record                       [เปลี่ยนไฟล์] writes deployments/airdrop-service.json
//                                                               (addresses and code hashes from the artifacts)
//   node scripts/deploy-airdrop.js plan --rpc <url>             [อ่าน]  chain id, the deployer, what is there already, gas
//   read -rs PW; export PW; node scripts/deploy-airdrop.js send --rpc <url>
//                                                               [เปลี่ยนเชน] deploys what is missing, checks the code on
//                                                               chain is the committed artifact's; unset PW after
// env: KEYSTORE (default ~/ztphy-deployer/keystore.json). Nothing here has an owner or settings: after this, nobody
// (the deployer included) controls the contracts.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { JsonRpcProvider, Wallet, getCreate2Address, keccak256, formatEther, ZeroHash } from 'ethers';

export const CREATE2_DEPLOYER = '0x4e59b44847b379578588920cA78FbF26c0B4956C';
const root = new URL('../', import.meta.url);
const out = new URL('deployments/airdrop-service.json', root);
const art = (n) => JSON.parse(readFileSync(new URL(`artifacts/${n}.json`, root), 'utf8'));
const NAMES = { factory: 'AirdropFactory', multisend: 'Multisend' };

/** What the artifacts give on any chain. */
export function serviceRecord() {
  const rec = { service: 'zetaphy airdrop service', create2Deployer: CREATE2_DEPLOYER, salt: ZeroHash, evmVersion: 'paris' };
  for (const [key, name] of Object.entries(NAMES)) {
    const a = art(name);
    rec[key] = { contract: name, address: getCreate2Address(CREATE2_DEPLOYER, ZeroHash, keccak256(a.bytecode)),
      initCodeHash: keccak256(a.bytecode), runtimeCodeHash: keccak256(a.deployedBytecode) };
  }
  rec.solc = art('AirdropFactory').solcLongVersion;
  return rec;
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main(cmd) {
  const rec = serviceRecord();
  if (cmd === 'record') {
    const old = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
    writeFileSync(out, `${JSON.stringify({ ...rec, chains: old.chains ?? {} }, null, 2)}\n`);
    console.log(`wrote deployments/airdrop-service.json: factory ${rec.factory.address}, multisend ${rec.multisend.address}`);
    return;
  }
  if (cmd !== 'plan' && cmd !== 'send') throw new Error('usage: deploy-airdrop.js record | plan --rpc <url> | send --rpc <url>');
  const url = arg('--rpc');
  if (!url || !/^https:\/\//.test(url)) throw new Error('--rpc https://… (the chain to deploy on)');
  const p = new JsonRpcProvider(url);
  const chainId = Number((await p.getNetwork()).chainId);
  console.log(`chain ${chainId} (${url})`);
  if ((await p.getCode(CREATE2_DEPLOYER)) === '0x') {
    console.log(`the deterministic deployer ${CREATE2_DEPLOYER} is not on this chain: the service cannot have its common address here; stopping`);
    return;
  }
  const ks = readFileSync(process.env.KEYSTORE || join(homedir(), 'ztphy-deployer/keystore.json'), 'utf8');
  const from = `0x${JSON.parse(ks).address.replace(/^0x/, '')}`;
  const [bal, fee] = await Promise.all([p.getBalance(from), p.getFeeData()]);
  const gasPrice = fee.maxFeePerGas ?? fee.gasPrice ?? 0n;
  console.log(`deployer ${from}  balance ${formatEther(bal)}  gas price ${gasPrice}`);
  const todo = [];
  let cost = 0n;
  for (const [key, name] of Object.entries(NAMES)) {
    const want = rec[key];
    const code = await p.getCode(want.address);
    if (code !== '0x') {
      const same = keccak256(code) === want.runtimeCodeHash;
      console.log(`${name} ${want.address}: already there${same ? ' (code matches the artifact)' : ' BUT THE CODE DIFFERS: stopping'}`);
      if (!same) return;
      continue;
    }
    const data = ZeroHash + art(name).bytecode.slice(2);
    const gas = await p.estimateGas({ from, to: CREATE2_DEPLOYER, data });
    cost += gas * gasPrice;
    console.log(`${name} -> ${want.address}: gas ${gas}`);
    todo.push({ key, name, data, gas });
  }
  console.log(todo.length ? `at most ${formatEther(cost)} in gas` : 'nothing to deploy: the service is on this chain');
  if (cmd === 'plan' || !todo.length) return;
  if (cost > bal) throw new Error('the deployer cannot pay the gas on this chain');
  if (!process.env.PW) throw new Error('PW: the deployer passphrase (read -rs PW; export PW)');
  const w = (await Wallet.fromEncryptedJson(ks, process.env.PW.trim())).connect(p);
  const done = {};
  for (const t of todo) {
    const tx = await w.sendTransaction({ to: CREATE2_DEPLOYER, data: t.data, gasLimit: t.gas + t.gas / 5n });
    console.log(`sent ${t.name}: ${tx.hash}`);
    const r = await tx.wait();
    if (r.status !== 1) throw new Error(`${t.name}: reverted (${tx.hash})`);
    const code = await p.getCode(rec[t.key].address);
    if (keccak256(code) !== rec[t.key].runtimeCodeHash) throw new Error(`${t.name}: the code at ${rec[t.key].address} is not the artifact's`);
    console.log(`DEPLOYED ${t.name} ${rec[t.key].address} (block ${r.blockNumber}); code matches the artifact`);
    done[t.key] = { tx: tx.hash, block: r.blockNumber };
  }
  const file = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { ...rec, chains: {} };
  file.chains = { ...file.chains, [chainId]: { ...(file.chains?.[chainId] ?? {}), ...done, deployer: from, at: new Date().toISOString() } };
  writeFileSync(out, `${JSON.stringify(file, null, 2)}\n`);
  console.log(`recorded chain ${chainId} in deployments/airdrop-service.json`);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv[2]).catch((e) => { console.error(`error: ${e.shortMessage ?? e.message}`); process.exit(1); });
