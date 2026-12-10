// Saphan guard (docs/SAPHAN-GUARD.md): the JS side of four contracts. TESTNET ONLY, not audited.
//   8  SaphanPanic          one pre-signed ML-DSA-44 panic message stops a user's accounts on every chain
//   9  SaphanPreflight      a cross-chain call runs only after k-of-n simulators agree what it does
//   10 SaphanImmune         fingerprints of other bridges' hacks hold matching transfers in quarantine
//   11 SaphanPassportToken  the holder's safety policy travels with the bridged token
import { AbiCoder, Interface, SigningKey, computeAddress, getAddress, getBytes, hexlify, keccak256 } from 'ethers';

const abi = AbiCoder.defaultAbiCoder();
const CALL = 'tuple(address target,uint256 value,bytes data)';
const normCalls = (calls) => calls.map((x) => [getAddress(x.target), BigInt(x.value ?? 0n), x.data ?? '0x']);
const ctxOf = (ctx) => [BigInt(ctx.chainId), getAddress(ctx.contract)];

// ------------------------------------------------------------------ 8 panic
export const PANIC_PREFIX = 'ZPANIC1:';

/** The fixed message SaphanPanic.panic checks (no time, no nonce: sign once, keep on paper). */
export const panicDigest = (ctx) => keccak256(abi.encode(['string', 'uint256', 'address'], ['ZETAPHY SaphanPanic v1: panic', ...ctxOf(ctx)]));
export const recoverDigest = (ctx, calls, nonce) => keccak256(abi.encode(['string', 'uint256', 'address', 'uint256', 'bytes32'],
  ['ZETAPHY SaphanPanic v1: recover', ...ctxOf(ctx), BigInt(nonce), keccak256(abi.encode([`${CALL}[]`], [normCalls(calls)]))]));
export const rearmDigest = (ctx, operator, nonce) => keccak256(abi.encode(['string', 'uint256', 'address', 'uint256', 'address'],
  ['ZETAPHY SaphanPanic v1: rearm', ...ctxOf(ctx), BigInt(nonce), getAddress(operator)]));
export const safeDigest = (ctx, safe, nonce) => keccak256(abi.encode(['string', 'uint256', 'address', 'uint256', 'address'],
  ['ZETAPHY SaphanPanic v1: safe', ...ctxOf(ctx), BigInt(nonce), getAddress(safe)]));
export const panicCalls = (calls) => normCalls(calls);

/** Sign the panic message with the ML-DSA key ({ publicKey, sign(digest) }), offline. */
export function signPanic(key, ctx) {
  return { chainId: BigInt(ctx.chainId), contract: getAddress(ctx.contract), publicKey: hexlify(key.publicKey), sig: key.sign(panicDigest(ctx)) };
}

/** As one line of text (for paper / a QR code): ZPANIC1:<base64url of the ABI-encoded message>. */
export function encodePanic(p) {
  const raw = abi.encode(['uint256', 'address', 'bytes', 'bytes'], [p.chainId, p.contract, p.publicKey, p.sig]);
  return PANIC_PREFIX + Buffer.from(getBytes(raw)).toString('base64url');
}
export function decodePanic(text) {
  const t = String(text).trim();
  if (!t.startsWith(PANIC_PREFIX)) throw new Error(`not a panic message (expected ${PANIC_PREFIX})`);
  const [chainId, contract, publicKey, sig] = abi.decode(['uint256', 'address', 'bytes', 'bytes'], hexlify(Buffer.from(t.slice(PANIC_PREFIX.length), 'base64url')));
  return { chainId, contract: getAddress(contract), publicKey, sig };
}

// ------------------------------------------------------------------ ECDSA quorum (9, 10)
/** Raw-digest ECDSA signatures (65 bytes, v 27/28), in the strictly increasing signer order the contracts want. */
export function signQuorum(privateKeys, digest) {
  return privateKeys
    .map((k) => { const sk = new SigningKey(k); return { who: BigInt(computeAddress(sk.publicKey)), sig: sk.sign(digest).serialized }; })
    .sort((a, b) => (a.who < b.who ? -1 : a.who > b.who ? 1 : 0))
    .map((x) => x.sig);
}

// ------------------------------------------------------------------ 9 pre-flight
export const SAFE = 1;
export const UNSAFE = 2;
const SIM = new Interface(['error Simulated(bool ok, uint256 failedIndex, uint256 ethOut, bytes reason)']);

/** SaphanPreflight's data: where the ETH goes back to, and the calls. */
export const preflightData = ({ refundTo, calls }) => abi.encode(['address', `${CALL}[]`], [getAddress(refundTo), normCalls(calls)]);
export const decodePreflightData = (data) => {
  const [refundTo, calls] = abi.decode(['address', `${CALL}[]`], data);
  return { refundTo, calls: calls.map(([target, value, d]) => ({ target, value, data: d })) };
};

export const verdictDigest = (ctx, id, data, verdict, cap = 0n) => keccak256(abi.encode(['string', 'uint256', 'address', 'uint256', 'bytes32', 'uint8', 'uint256'],
  ['ZETAPHY SaphanPreflight v1', ...ctxOf(ctx), BigInt(id), keccak256(data), verdict, BigInt(cap)]));

/** The outcome in simulate()'s revert data: { ok, failedIndex, ethOut, reason }. */
export function decodeSimulated(revertHex) {
  const e = SIM.parseError(revertHex);
  if (!e) throw new Error('not a Simulated revert');
  return { ok: e.args.ok, failedIndex: e.args.failedIndex, ethOut: e.args.ethOut, reason: e.args.reason };
}

/** Dry-run an item: `staticCall(dataHex)` is an eth_call to the preflight contract returning { ok, returnHex }. */
export async function simulateItem(staticCall, id, data) {
  const iface = new Interface(['function simulate(uint256 id, bytes data)']);
  const r = await staticCall(iface.encodeFunctionData('simulate', [id, data]));
  if (r.ok) throw new Error('simulate() returned instead of reverting');
  return decodeSimulated(r.returnHex);
}

/**
 * A simulator's policy: SAFE only when every call succeeded, the ETH out is within what the sender sent, and every
 * call goes to an allowed target (when a list is given) with no call that hands out more ETH than `maxPerCall`.
 * Returns { verdict, cap, reasons }; cap is the ETH out the simulator saw (the contract enforces it on the real run).
 */
export function judge(sim, { data, value, allowTargets = null, maxPerCall = null }) {
  const reasons = [];
  if (!sim.ok) reasons.push(`call ${sim.failedIndex} fails`);
  if (sim.ethOut > BigInt(value)) reasons.push('spends more ETH than it brought');
  const { calls } = decodePreflightData(data);
  const allow = allowTargets && new Set(allowTargets.map((x) => getAddress(x)));
  calls.forEach((c, i) => {
    if (allow && !allow.has(getAddress(c.target))) reasons.push(`call ${i}: target ${c.target} not allowed`);
    if (maxPerCall != null && c.value > BigInt(maxPerCall)) reasons.push(`call ${i}: sends ${c.value} wei (max ${maxPerCall})`);
  });
  return reasons.length ? { verdict: UNSAFE, cap: 0n, reasons } : { verdict: SAFE, cap: sim.ethOut, reasons };
}

// ------------------------------------------------------------------ 10 immune
export const FINGERPRINT = 'tuple(uint256 srcChainId,address srcContract,address sender,address to,bytes32 toCodeHash,uint256 minAmount)';
const ZERO = '0x' + '00'.repeat(20);
const Z32 = '0x' + '00'.repeat(32);
export const fingerprintTuple = (f) => [BigInt(f.srcChainId ?? 0n), getAddress(f.srcContract ?? ZERO), getAddress(f.sender ?? ZERO), getAddress(f.to ?? ZERO), f.toCodeHash ?? Z32, BigInt(f.minAmount ?? 0n)];
export const ruleId = (f) => keccak256(abi.encode([FINGERPRINT], [fingerprintTuple(f)]));
export const reportDigest = (ctx, id, expiresAt) => keccak256(abi.encode(['string', 'uint256', 'address', 'bytes32', 'uint64'], ['ZETAPHY SaphanImmune v1', ...ctxOf(ctx), id, BigInt(expiresAt)]));

/**
 * A fingerprint from an exploit seen on another bridge: { receiver, receiverCodeHash, sender, amount } as read from
 * its drain transactions. The parts that repeat across copycats are kept: the attacker's contract code (redeployed
 * unchanged), its address (the same key makes the same address on every EVM chain), and an amount floor (a share of
 * the drained amount, so small honest transfers to a shared address are not held).
 * keep: which of 'code', 'to', 'sender' to keep (at least one).
 */
export function fingerprintFromExploit(ex, { keep = ['code'], floorShare = 0.1 } = {}) {
  if (!keep.length) throw new Error('keep at least one of code, to, sender');
  const f = { srcChainId: 0n, srcContract: ZERO, sender: ZERO, to: ZERO, toCodeHash: Z32, minAmount: 0n };
  if (keep.includes('code')) { if (!ex.receiverCodeHash || ex.receiverCodeHash === Z32) throw new Error('no receiver code hash'); f.toCodeHash = ex.receiverCodeHash; }
  if (keep.includes('to')) f.to = getAddress(ex.receiver);
  if (keep.includes('sender')) f.sender = getAddress(ex.sender);
  if (ex.amount != null && floorShare > 0) f.minAmount = (BigInt(ex.amount) * BigInt(Math.round(floorShare * 1e6))) / 1_000_000n;
  return f;
}

// ------------------------------------------------------------------ 11 passport
export const POLICY = 'tuple(uint128 dailyLimit,uint32 delay,address recaller)';
export const policyTuple = (p) => [BigInt(p.dailyLimit ?? 0n), Number(p.delay ?? 0), getAddress(p.recaller ?? ZERO)];
/** The policy as it travels in a bridge message (ABI). */
export const encodePolicy = (p) => abi.encode([POLICY], [policyTuple(p)]);
export const decodePolicy = (hex) => { const [[dailyLimit, delay, recaller]] = abi.decode([POLICY], hex); return { dailyLimit, delay: Number(delay), recaller }; };
