// SWD (SAWASDEE), the project's coin on Solana: its one official mint and the official places to see, check and get it.
// ZETAPHY (chain 3659) is the project's own network; SWD stays on Solana and holders were paid ZTPHY in airdrop round 1.
// Fixed facts only (no network call). Anything else that calls itself "SWD" is not this coin: compare the mint.
//
//   import { SWD, isSwdMint } from '@zetaphy/sdk';
//   SWD.mint;                 // 'Cmh2tu6bt5z2a8NKsx6G5WfVmaeQ9f2fcX5VnQbVaGLL'
//   isSwdMint(someMint);      // true only for that exact mint
//
// Licence: BUSL-1.1 with an Additional Use Grant for apps that connect to an Official ZETAPHY Network (LICENSE).

const MINT = 'Cmh2tu6bt5z2a8NKsx6G5WfVmaeQ9f2fcX5VnQbVaGLL';

export const SWD = Object.freeze({
  symbol: 'SWD', name: 'SAWASDEE', chain: 'solana', mint: MINT, decimals: 5,
  links: Object.freeze({
    site: 'https://swd-zetaphy.sawasdeecoin.com',
    hub: 'https://app.sawasdeecoin.com/swd.html',
    explorer: `https://solscan.io/token/${MINT}`,
    swap: `https://jup.ag/swap/SOL-${MINT}`,
    neuro: `https://neuro.sawasdeecoin.com/web/?chain=sol&address=${MINT}`,
    audit: `https://swd-zetaphy.sawasdeecoin.com/audit/sol/${MINT}`,
    airdropLink: 'https://app.sawasdeecoin.com/airdrop-link.html',
  }),
});

/** True only for SWD's own mint (exact, case-sensitive: Solana addresses are base58). */
export const isSwdMint = (mint) => mint === MINT;

/** SWD's smallest units (string or bigint) as a decimal string, e.g. 123456n -> '1.23456'. */
export function formatSwd(units) {
  const v = BigInt(units);
  const neg = v < 0n;
  const a = neg ? -v : v;
  const base = 10n ** BigInt(SWD.decimals);
  const frac = (a % base).toString().padStart(SWD.decimals, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${a / base}${frac ? `.${frac}` : ''}`;
}
