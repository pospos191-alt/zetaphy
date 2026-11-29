#!/usr/bin/env node
// Deploys SafeTokenFactory to ZETAPHY mainnet (chain 3659) from the deployer's keystore, once.
//   node scripts/deploy.js plan                         [อ่าน]  deployer, balance, gas and the address it will get
//   read -rs PW; export PW; node scripts/deploy.js send [เปลี่ยนเชน] deploys, checks the code on chain is the committed
//                                                       artifact's, writes deployments/3659.json; unset PW after
// env: KEYSTORE (default ~/ztphy-deployer/keystore.json), ZETAPHY_RPC (default https://rpc.sawasdeecoin.com).
// The factory has no owner and no settings: after this, nobody (the deployer included) controls it.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { JsonRpcProvider, Wallet, ContractFactory, getCreateAddress, formatEther, keccak256 } from 'ethers';

const CHAIN_ID = 3659;
const root = new URL('../', import.meta.url);
const art = JSON.parse(readFileSync(new URL('artifacts/SafeTokenFactory.json', root), 'utf8'));
const out = new URL('deployments/3659.json', root);

export function deploymentRecord({ address, tx, block, deployer }) {
  return { network: 'zetaphy-mainnet', chainId: CHAIN_ID, safeTokenFactory: address, deployTx: tx, deployBlock: block, deployer,
    runtimeCodeHash: keccak256(art.deployedBytecode), solc: art.solcLongVersion, deployedAt: new Date().toISOString() };
}

async function main(cmd) {
  if (existsSync(out)) { console.log(`already deployed: ${JSON.parse(readFileSync(out, 'utf8')).safeTokenFactory} (deployments/3659.json)`); return; }
  const p = new JsonRpcProvider(process.env.ZETAPHY_RPC || 'https://rpc.sawasdeecoin.com', CHAIN_ID, { staticNetwork: true });
  const net = await p.getNetwork();
  if (Number(net.chainId) !== CHAIN_ID) throw new Error(`RPC is chain ${net.chainId}, not ${CHAIN_ID}`);
  const ks = readFileSync(process.env.KEYSTORE || join(homedir(), 'ztphy-deployer/keystore.json'), 'utf8');
  const from = '0x' + JSON.parse(ks).address.replace(/^0x/, '');
  const [bal, nonce, gasPrice] = await Promise.all([p.getBalance(from), p.getTransactionCount(from), p.getFeeData().then((f) => f.gasPrice ?? 0n)]);
  const f = new ContractFactory(art.abi, art.bytecode);
  const txReq = await f.getDeployTransaction();
  const gas = await p.estimateGas({ from, data: txReq.data });
  const predicted = getCreateAddress({ from, nonce });
  console.log(`deployer ${from}  balance ${formatEther(bal)} ZTPHY  nonce ${nonce}\nSafeTokenFactory will be at ${predicted}\ngas ${gas} x ${gasPrice} = ${formatEther(gas * gasPrice)} ZTPHY`);
  if (cmd === 'plan') return;
  if (cmd !== 'send') throw new Error('usage: deploy.js plan|send');
  if (!process.env.PW) throw new Error('PW: the deployer passphrase (read -rs PW; export PW)');
  const w = (await Wallet.fromEncryptedJson(ks, process.env.PW.trim())).connect(p);
  const tx = await w.sendTransaction({ data: txReq.data, gasLimit: gas + gas / 5n });
  console.log(`sent ${tx.hash}`);
  const r = await tx.wait();
  if (r.status !== 1) throw new Error(`deploy reverted (${tx.hash})`);
  const code = await p.getCode(r.contractAddress);
  if (keccak256(code) !== keccak256(art.deployedBytecode)) throw new Error(`code at ${r.contractAddress} is not the committed artifact's`);
  mkdirSync(new URL('deployments/', root), { recursive: true });
  writeFileSync(out, JSON.stringify(deploymentRecord({ address: r.contractAddress, tx: tx.hash, block: r.blockNumber, deployer: from }), null, 2) + '\n');
  console.log(`DEPLOYED SafeTokenFactory ${r.contractAddress} (block ${r.blockNumber}); code matches the artifact; wrote deployments/3659.json`);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv[2]).catch((e) => { console.error(`error: ${e.shortMessage ?? e.message}`); process.exit(1); });
