// ZETAPHY Saphan on mainnet: ZTPHY between ZETAPHY (3659) and each destination chain (BNB Smart Chain, Base).
// The pure part of the hub's bridge page (saphan-mainnet.js): calldata, the message id a transfer will have on the
// other end, and what a queued payout's state means. No network, no DOM; test/saphan-mainnet.test.mjs checks it.
//
// The contracts (zetaphy-network/contracts/SaphanTokens.sol, docs/SAPHAN-MAINNET.md):
//   out:  ZETAPHY  ZetaphyTokenVault.lock(to, amount), msg.value = quote(to, amount); ZTPHY is taken with
//         transferFrom on the native-coin ERC-20 (0xEeee…EEeE), so the vault needs an allowance first.
//         The destination's SaphanSyntheticToken queues the mint (Queued) for its delay (1 h); then anyone sends
//         claim(id) there and it mints to `to`.
//   back: dest     SaphanSyntheticToken.sendBack(to, amount), msg.value = quote(to, amount); burns the caller's ZTPHY.
//         The vault on ZETAPHY queues the release for its delay (6 h); then anyone sends claim(id) on ZETAPHY.
//   id:   keccak256(body), body = abi.encode(srcChainId, srcContract, nonce, sender, to, amount, dstChainId,
//         dstContract, originToken), the nonce from the source's Sent event.
import { encodeArgs, decodeArgs, calldata, keccakHex, strip } from './work-core.js';

export const NATIVE_TOKEN = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
export const ZETAPHY_CHAIN_ID = 3659;
const ADDR = /^0x[0-9a-fA-F]{40}$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;
export const isAddr = (a) => ADDR.test(String(a ?? ''));

export const SIG = Object.freeze({
  lock: 'lock(address,uint256)',
  sendBack: 'sendBack(address,uint256)',
  claim: 'claim(bytes32)',
  quote: 'quote(address,uint256)',
  approve: 'approve(address,uint256)',
  allowance: 'allowance(address,address)',
  balanceOf: 'balanceOf(address)',
  pending: 'pending(bytes32)',
  paused: 'paused()',
  delay: 'delay()',
  dailyLimit: 'dailyLimit()',
  remainingToday: 'remainingToday()',
  locked: 'locked()',
  lockCap: 'lockCap()',
  totalSupply: 'totalSupply()',
  supplyCap: 'supplyCap()',
});
/** keccak256("Sent(uint256,address,address,uint256,bytes32)"), computed by the caller's keccak (sentTopic). */
export const SENT_EVENT = 'Sent(uint256,address,address,uint256,bytes32)';
export const sentTopic = (k) => keccakHex(k, new TextEncoder().encode(SENT_EVENT));

/**
 * The routes the build found (hub-config.json mainnet.saphan, build.mjs saphanMainnetHub), checked: each needs a
 * name, a chain id other than ZETAPHY's, https RPCs, an https explorer and both contract addresses.
 */
export function mainnetRoutes(cfg) {
  const list = Array.isArray(cfg?.routes) ? cfg.routes : [];
  return list.filter((r) => r && typeof r.key === 'string' && /^[a-z0-9-]{1,24}$/.test(r.key) && typeof r.displayName === 'string'
    && Number.isInteger(r.chainId) && r.chainId > 0 && r.chainId !== ZETAPHY_CHAIN_ID
    && Array.isArray(r.rpc) && r.rpc.length > 0 && r.rpc.every((u) => /^https:\/\/[^\s"'<>]+$/.test(u))
    && /^https:\/\/[^\s"'<>]+$/.test(r.explorer ?? '') && isAddr(r.vault) && isAddr(r.synthetic))
    .map((r) => ({ key: r.key, displayName: r.displayName, chainId: r.chainId, rpc: [...r.rpc], explorer: r.explorer.replace(/\/+$/, ''),
      vault: r.vault, synthetic: r.synthetic, gasSymbol: typeof r.gasSymbol === 'string' ? r.gasSymbol.slice(0, 8) : 'ETH' }));
}

export const callData = (k, name, values = []) => calldata(k, SIG[name], values);

/** The message body both ends hash (SaphanTokenEndpoint.body, from the source's point of view). */
export function messageBody({ srcChainId, srcContract, nonce, sender, to, amount, dstChainId, dstContract, originToken = NATIVE_TOKEN }) {
  return encodeArgs(['uint256', 'address', 'uint256', 'address', 'address', 'uint256', 'uint256', 'address', 'address'],
    [BigInt(srcChainId), srcContract, BigInt(nonce), sender, to, BigInt(amount), BigInt(dstChainId), dstContract, originToken]);
}
export const messageId = (k, body) => keccakHex(k, body);

/** The two ends of a transfer on `route`: out = ZETAPHY vault -> synthetic, back = synthetic -> ZETAPHY vault. */
export function ends(route, dir) {
  if (dir === 'out') return { srcChainId: ZETAPHY_CHAIN_ID, srcContract: route.vault, dstChainId: route.chainId, dstContract: route.synthetic };
  if (dir === 'back') return { srcChainId: route.chainId, srcContract: route.synthetic, dstChainId: ZETAPHY_CHAIN_ID, dstContract: route.vault };
  throw new Error(`direction: ${dir}`);
}

/**
 * The Sent event of `receipt` emitted by `srcContract` (the vault going out, the synthetic coming back):
 * { nonce, sender, to, amount, messageId }, or null when the transaction did not send.
 */
export function sentFrom(k, receipt, srcContract) {
  const topic = sentTopic(k);
  const log = (receipt?.logs ?? []).find((l) => String(l.address).toLowerCase() === String(srcContract).toLowerCase()
    && String(l.topics?.[0]).toLowerCase() === topic && l.topics.length === 4);
  if (!log) return null;
  const word = (t) => strip(t).padStart(64, '0');
  const [amount, mid] = decodeArgs(['uint256', 'bytes32'], log.data);
  return { nonce: BigInt(`0x${word(log.topics[1])}`), sender: `0x${word(log.topics[2]).slice(24)}`, to: `0x${word(log.topics[3]).slice(24)}`, amount: BigInt(amount), messageId: mid };
}

/** A transfer's id on the destination, from its Sent event and route. */
export function transferId(k, route, dir, sent) {
  return messageId(k, messageBody({ ...ends(route, dir), nonce: sent.nonce, sender: sent.sender, to: sent.to, amount: sent.amount }));
}

/** pending(id) as the contract returns it: (to, readyAt, done, vetoed, amount). */
export function decodePending(hex) {
  const [to, readyAt, done, vetoed, amount] = decodeArgs(['address', 'uint64', 'bool', 'bool', 'uint256'], hex);
  return { to, readyAt: Number(readyAt), done: Boolean(done), vetoed: Boolean(vetoed), amount: BigInt(amount) };
}

/**
 * Where a payout stands on the destination: 'unknown' (not read), 'notArrived' (no message yet: the relayer has not
 * delivered it), 'waiting' (in its delay; guardians can veto), 'ready' (anyone can claim), 'done', 'vetoed', or
 * 'paused' (the destination end is paused: nothing is paid until governance unpauses it).
 */
export function payoutState(p, { now = Math.floor(Date.now() / 1000), paused = false } = {}) {
  if (!p) return 'unknown';
  if (!p.readyAt) return 'notArrived';
  if (p.done) return 'done';
  if (p.vetoed) return 'vetoed';
  if (paused) return 'paused';
  return now < p.readyAt ? 'waiting' : 'ready';
}

/**
 * Why a send of `amount` (wei) cannot go now, or null: the source end paused, more than the balance, more than the
 * vault's lock cap allows (out) or the synthetic's supply (back), or more than one day's limit on the paying end
 * (it would wait until governance raises the limit: docs/SAPHAN-MAINNET.md says never to send more than that at once).
 */
export function sendProblem({ dir, amount, balance, srcPaused, dstPaused, locked, lockCap, dailyLimit }) {
  if (amount == null || amount <= 0n) return 'amount';
  if (srcPaused) return 'srcPaused';
  if (dstPaused) return 'dstPaused';
  if (balance != null && amount > balance) return 'balance';
  if (dir === 'out' && locked != null && lockCap != null && locked + amount > lockCap) return 'lockCap';
  if (dailyLimit != null && amount > dailyLimit) return 'dailyLimit';
  return null;
}

/** A saved transfer, checked (localStorage is the reader's own, but never trusted blindly). */
export function cleanSaved(list) {
  return (Array.isArray(list) ? list : []).filter((t) => t && (t.dir === 'out' || t.dir === 'back') && typeof t.route === 'string'
    && HASH.test(t.id ?? '') && HASH.test(t.hash ?? '') && isAddr(t.to) && /^[0-9]+$/.test(String(t.amount ?? '')))
    .slice(0, 50);
}
