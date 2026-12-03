// The ML-DSA-44 twins of the offline contracts (zetaphy-network/contracts/ZetaphyPQCheques.sol, ZetaphyPQOfflineOrders.sol):
// cheques and relayed offline orders checked by ZETAPHY's precompile 0x…0900, no ecrecover, so a quantum computer
// that derives secp256k1 keys cannot forge them (docs/QUANTUM-READINESS.md, row contract-ecrecover). Like the classic
// ones (the offline step) they have no owner, no fee and no upgrade: nothing to hand over. Runs on every resume, so a
// mainnet launched before them gets them; nothing for a contract already there.
import { Contract, getAddress } from 'ethers';
import { outputs } from './runner.js';
import { NET, signer, same } from './steps.js';
import { dep, deployOne } from './plan.js';

const PQ = [
  { key: 'pqCheques', name: 'ZetaphyPQCheques', args: () => [], note: 'no owner; cheques signed with ML-DSA-44 (precompile 0x…0900)' },
  { key: 'pqOfflineOrders', name: 'ZetaphyPQOfflineOrders', args: (o) => [o.dex?.contracts?.router ?? '<the DEX router>'], note: 'no owner; ML-DSA-44 orders swap on the ZETAPHY DEX router' },
];
export const PQ_HUB_KEYS = PQ.map((c) => c.key);

export function pqOfflineStep() {
  return {
    name: 'pqoffline', always: true,
    describe: 'ZetaphyPQCheques + ZetaphyPQOfflineOrders: the offline cheques and orders signed with ML-DSA-44 (no ecrecover); no owner, nothing to hand over',
    plan: (ctx, o = {}) => {
      const todo = PQ.filter((c) => !o[c.key]);
      return { deploys: todo.map((c) => dep(c.key, c.name, c.args(o), { note: c.note })),
        calls: PQ.filter((c) => o[c.key]).map((c) => `(checks) ${c.name} ${o[c.key]} is there already`) };
    },
    async run(ctx, state) {
      const o = outputs(state);
      const r = ((state.steps.pqoffline ??= {}).partial ??= {});
      const out = {};
      for (const c of PQ) {
        const known = o[c.key] ?? r[c.key];
        if (known && (await ctx.provider.getCode(known)) !== '0x') { ctx.log(`  ${c.name} ${known} (there already)`); out[c.key] = getAddress(known); continue; }
        if (c.key === 'pqOfflineOrders') {
          const router = o.dex?.contracts?.router;
          if (!router) throw new Error('no DEX router in the state: ZetaphyPQOfflineOrders swaps on it (the dex step comes first)');
          if ((await ctx.provider.getCode(router)) === '0x') throw new Error(`DEX router ${router}: no contract there`);
        }
        const k = await deployOne(ctx, signer(ctx), dep(c.key, c.name, c.args(o)));
        r[c.key] = out[c.key] = getAddress(k.target);
        ctx.saveState?.(state);
        if (c.key === 'pqOfflineOrders' && !same(await k.router(), o.dex.contracts.router)) throw new Error('ZetaphyPQOfflineOrders: not on the DEX router');
      }
      ctx.log(`  ML-DSA-44 offline contracts: ${PQ.map((c) => `${c.name} ${out[c.key]}`).join(', ')}; no owner, nothing to hand over`);
      return out;
    },
  };
}

/** The on-chain check (verifyMainnet): code there; the orders contract on the run's DEX router. */
export async function verifyPqOffline(ctx, o, problems) {
  for (const c of PQ) if (o[c.key] && (await ctx.provider.getCode(o[c.key])) === '0x') problems.push(`${c.name} ${o[c.key]}: no code`);
  if (o.pqOfflineOrders && o.dex?.contracts?.router) {
    const router = await new Contract(o.pqOfflineOrders, NET('ZetaphyPQOfflineOrders').abi, ctx.provider).router();
    if (!same(router, o.dex.contracts.router)) problems.push(`ZetaphyPQOfflineOrders: router ${router}, not the DEX router ${o.dex.contracts.router}`);
  }
}
