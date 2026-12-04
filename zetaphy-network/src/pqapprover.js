// The PQ approver (contracts/PQApprovalIsm.sol, scripts/pq-approver.js): the post-quantum half of a Saphan vault's
// ISM for messages INTO ZETAPHY. A native ML-DSA-44 account approves a message id only when every check passes,
// and the vault's ISM (PQAndIsm) needs that approval AND Hyperlane's ECDSA checkpoint signatures:
//   - the message left one of OUR synthetics (Mailbox Dispatch sender) for ZETAPHY's domain and that route's vault;
//   - the body names that synthetic, its chain, ZETAPHY, the vault and the route's origin token;
//   - the synthetic's Sent(nonce, sender, to, amount, messageId) event in the same transaction says the same;
//   - the amount fits the vault's daily release limit;
//   - Neuro's ThreatRegistry holds neither the sender nor the receiver (a held message waits and is re-checked).
// Pure parts here (decision, Hyperlane aggregation metadata); the script watches the origin chains and approves.
import { AbiCoder, getAddress, zeroPadValue, dataSlice, concat, toBeHex, getBytes, hexlify } from 'ethers';
import { decodeMessage } from './neurovalidator.js';

export const BODY = ['uint256 srcChainId', 'address srcContract', 'uint256 srcNonce', 'address sender', 'address to', 'uint256 amount', 'uint256 dstChainId', 'address dstContract', 'address originToken'];
const b32 = (a) => zeroPadValue(getAddress(a), 32).toLowerCase();
const addrOf32 = (x) => getAddress(dataSlice(x, 12));

/**
 * Whether to approve one inbound message. `route`: { name, synthetic, vault, domain (origin), chainId (origin),
 * originToken, releaseDailyLimit (wei) }; `zetaphy`: { domain, chainId }; `sent`: the synthetic's Sent events of the
 * message's transaction (parsed, with .address); `held`: { address(lower): true } from Neuro.
 * Returns { approve: true, to, amount } or { approve: false, reason, wait? }.
 */
export function decideInbound(message, { route: r, zetaphy, sent = [], held = {} }) {
  let msg;
  try { msg = decodeMessage(message); } catch { return { approve: false, reason: 'not a Hyperlane message' }; }
  if (msg.version !== 3) return { approve: false, reason: `message version ${msg.version}` };
  if (msg.origin !== r.domain) return { approve: false, reason: `origin ${msg.origin}, not ${r.name} (${r.domain})` };
  if (addrOf32(msg.sender) !== getAddress(r.synthetic)) return { approve: false, reason: `not from the ${r.name} synthetic (sender ${addrOf32(msg.sender)})` };
  if (msg.destination !== zetaphy.domain) return { approve: false, reason: `to domain ${msg.destination}, not ZETAPHY` };
  if (msg.recipient.toLowerCase() !== b32(r.vault)) return { approve: false, reason: `to ${msg.recipient}, not the ${r.name} vault ${r.vault}` };
  let body;
  try { body = AbiCoder.defaultAbiCoder().decode(BODY, msg.body); } catch { return { approve: false, reason: 'body does not decode' }; }
  if (getBytes(msg.body).length !== 9 * 32) return { approve: false, reason: 'body length' };
  if (Number(body.srcChainId) !== r.chainId || getAddress(body.srcContract) !== getAddress(r.synthetic)) return { approve: false, reason: 'body names another source' };
  if (Number(body.dstChainId) !== zetaphy.chainId || getAddress(body.dstContract) !== getAddress(r.vault)) return { approve: false, reason: 'body names another destination' };
  if (r.originToken && getAddress(body.originToken) !== getAddress(r.originToken)) return { approve: false, reason: 'body names another origin token' };
  if (body.amount === 0n || getAddress(body.to) === '0x0000000000000000000000000000000000000000') return { approve: false, reason: 'empty transfer' };
  const s = sent.find((e) => String(e.args.messageId).toLowerCase() === msg.id.toLowerCase() && getAddress(e.address) === getAddress(r.synthetic));
  if (!s) return { approve: false, reason: 'no Sent event of the synthetic for this message id in its transaction' };
  if (s.args.nonce !== body.srcNonce || getAddress(s.args.sender) !== getAddress(body.sender) || getAddress(s.args.to) !== getAddress(body.to) || s.args.amount !== body.amount) {
    return { approve: false, reason: 'the synthetic Sent event and the message body disagree' };
  }
  if (r.releaseDailyLimit != null && body.amount > BigInt(r.releaseDailyLimit)) return { approve: false, reason: `amount above the ${r.name} daily release limit` };
  for (const [role, a] of [['sender', body.sender], ['receiver', body.to]]) {
    if (held[getAddress(a).toLowerCase()]) return { approve: false, wait: true, reason: `Neuro holds the ${role} ${getAddress(a)} (ThreatRegistry)` };
  }
  return { approve: true, id: msg.id, to: getAddress(body.to), amount: body.amount };
}

/**
 * Hyperlane's aggregation ISM metadata (AggregationIsmMetadata): n (start, end) uint32 pairs, then each module's
 * metadata. `parts`: one hex string per module, or null for a module without metadata.
 */
export function aggregationMetadata(parts) {
  const head = 8 * parts.length;
  let at = head;
  const ranges = [], bodies = [];
  for (const p of parts) {
    if (p == null) { ranges.push(toBeHex(0, 4), toBeHex(0, 4)); continue; }
    const b = getBytes(p);
    ranges.push(toBeHex(at, 4), toBeHex(at + b.length, 4));
    bodies.push(b);
    at += b.length;
  }
  return hexlify(concat([...ranges, ...bodies]));
}
