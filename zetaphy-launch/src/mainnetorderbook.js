// The P2P order book (zetaphy-dex/contracts/ZetaphyOrderBook.sol): swap any two tokens person to person, with no pool.
// It has no owner, no admin and no fee, so nothing is handed over: the step only deploys it, wired to the chain's
// ThreatRegistry (a flagged token can no longer be offered or filled; cancelling always works). Runs on every resume,
// so a mainnet launched before the book existed gets it; nothing when it is there.
import { Contract, getAddress } from 'ethers';
import { outputs } from './runner.js';
import { art, signer, same } from './steps.js';
import { dep, deployOne } from './plan.js';

const BOOK = () => art('zetaphy-dex', 'ZetaphyOrderBook');

export function orderBookStep() {
  return {
    name: 'orderbook', always: true,
    describe: 'ZetaphyOrderBook: person-to-person swaps of any two tokens (ZTPHY through its precompile), no pool, no owner, no fee; reads the ThreatRegistry',
    plan: (ctx, o = {}) => {
      if (o.orderBook) return { deploys: [], calls: [`(checks) ZetaphyOrderBook ${o.orderBook} is there already`] };
      return { deploys: [dep('orderBook', 'ZetaphyOrderBook', [o.threatRegistry ?? '<the ThreatRegistry>'], { pkg: 'zetaphy-dex', note: 'no owner, no admin, no fee: nothing to hand over' })], calls: [] };
    },
    async run(ctx, state) {
      const o = outputs(state);
      const st = (state.steps.orderbook ??= {});
      const r = (st.partial ??= {});
      const known = o.orderBook ?? r.orderBook;
      if (known && (await ctx.provider.getCode(known)) !== '0x') { ctx.log(`  ZetaphyOrderBook ${known} (there already)`); return { orderBook: getAddress(known) }; }
      if (!o.threatRegistry) throw new Error('no ThreatRegistry in the state: the threats step comes first');
      if ((await ctx.provider.getCode(o.threatRegistry)) === '0x') throw new Error(`ThreatRegistry ${o.threatRegistry}: no contract there`);
      const k = await deployOne(ctx, signer(ctx), dep('orderBook', 'ZetaphyOrderBook', [o.threatRegistry], { pkg: 'zetaphy-dex' }));
      r.orderBook = getAddress(k.target);
      ctx.saveState?.(state);
      if (!same(await k.registry(), o.threatRegistry)) throw new Error('ZetaphyOrderBook: its registry is not the ThreatRegistry');
      ctx.log(`  ZetaphyOrderBook ${r.orderBook}: reads ThreatRegistry ${o.threatRegistry}; no owner, nothing to hand over`);
      return { orderBook: r.orderBook };
    },
  };
}

/** The on-chain check (verifyMainnet): code there, wired to the run's ThreatRegistry. */
export async function verifyOrderBook(ctx, o, problems) {
  if (!o.orderBook) return;
  if ((await ctx.provider.getCode(o.orderBook)) === '0x') { problems.push(`ZetaphyOrderBook ${o.orderBook}: no code`); return; }
  const reg = await new Contract(o.orderBook, BOOK().abi, ctx.provider).registry();
  if (o.threatRegistry && !same(reg, o.threatRegistry)) problems.push(`ZetaphyOrderBook ${o.orderBook}: registry ${reg}, not the ThreatRegistry ${o.threatRegistry}`);
}
