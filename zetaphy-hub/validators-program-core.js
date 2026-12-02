// Pure helpers of the validators.html "Program" tab (validators-program.js); no DOM, so tests import them.
/** Whole ZTPHY from azetaphy (BigInt), grouped. */
export const ztphy = (wei) => (wei / 10n ** 18n).toLocaleString('en-US');
/** Your share of the voting power after adding `stake` whole ZTPHY to `bonded` azetaphy, in percent (2 decimals). */
export function shareOf(stake, bonded) {
  const s = BigInt(Math.max(0, Math.floor(Number(stake) || 0))) * 10n ** 18n;
  if (s === 0n) return '0.00%';
  return `${(Number((s * 1000000n) / (bonded + s)) / 10000).toFixed(2)}%`;
}
