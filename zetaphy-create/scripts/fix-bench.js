#!/usr/bin/env node
// Neuro fix benchmark: runs every case of audit/bench/fix/cases.js before and after Neuro's fix, on a local EVM.
//
//   node scripts/fix-bench.js [--ai [--ai-only]] [--slither-lines] [--json out.json]
//   --slither-lines: slither findings are reported at the function's first line, as slither does
//
// For each case: the original must be exploitable (the benchmark checks itself); then the fix is made exactly as
// the audit service makes it (audit/tools/neuro-fix.js propose: rule-based, and Neuro AI with --ai and
// NEURO_AI_PROVIDER / NEURO_AI_KEY), the patched source is compiled, the attack is run again, and normal use is
// run again. "fixed" = compiles, attack blocked, normal use works.

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import solc from 'solc';
import { EVM } from '@ethereumjs/evm';
import { Common, Chain, Hardfork } from '@ethereumjs/common';
import { Address, Account, hexToBytes, bytesToHex } from '@ethereumjs/util';
import { Interface } from 'ethers';
import { CASES, VARIANTS, INCIDENTS, WAVE2, WAVE2_HELD_OUT, WAVE3, WAVE3_HELD_OUT } from '../../audit/bench/fix/cases.js';
import { propose } from '../../audit/tools/neuro-fix.js';
import { codeOnly, enclosingContract, functionsOf } from '../../audit/lib/autofix.js';

const E = 10n ** 18n;

export function compile(source) {
  const out = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: { 'Case.sol': { content: source } },
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  const errors = (out.errors ?? []).filter((e) => e.severity === 'error');
  if (errors.length) return { errors: errors.map((e) => e.formattedMessage) };
  return { contracts: Object.fromEntries(Object.entries(out.contracts['Case.sol']).map(([k, v]) => [k, { abi: v.abi, bytecode: '0x' + v.evm.bytecode.object }])) };
}

/** A fresh chain with funded accounts deployer / alice / mallory, and the helpers the cases use. */
export async function makeEnv(contracts) {
  const evm = await EVM.create({ common: new Common({ chain: Chain.Mainnet, hardfork: Hardfork.Cancun }) });
  const sm = evm.stateManager;
  const acct = {};
  for (const [i, n] of ['deployer', 'alice', 'mallory'].entries()) {
    acct[n] = Address.fromString('0x' + (0xa1 + i).toString(16).repeat(20));
    await sm.putAccount(acct[n], new Account(0n, 1000n * E));
  }
  const who = (x) => acct[x] ?? Address.fromString(x);
  const run = async (from, to, data, value = 0n) => {
    const r = await evm.runCall({ caller: who(from), origin: who(from), to, data: hexToBytes(data), value, gasLimit: 15_000_000n });
    return r;
  };
  const wrap = (address, iface) => ({
    address: address.toString(),
    async send(from, fn, args = [], value = 0n) {
      const r = await run(from, address, iface.encodeFunctionData(fn, args), value);
      if (r.execResult.exceptionError) throw new Error(`${fn} reverted`);
    },
    async sendValue(from, value) {
      const r = await run(from, address, '0x', value);
      if (r.execResult.exceptionError) throw new Error('send reverted');
    },
    async call(fn, args = []) {
      const r = await run('deployer', address, iface.encodeFunctionData(fn, args));
      if (r.execResult.exceptionError) throw new Error(`${fn} reverted`);
      const out = iface.decodeFunctionResult(fn, bytesToHex(r.execResult.returnValue));
      return out.length === 1 ? out[0] : out;
    },
  });
  return {
    addr: (n) => acct[n].toString(),
    async deploy(name, args = [], from = 'deployer', value = 0n) {
      const c = contracts[name];
      if (!c) throw new Error(`no contract ${name}`);
      const iface = new Interface(c.abi);
      const r = await evm.runCall({ caller: who(from), origin: who(from), data: hexToBytes(c.bytecode + iface.encodeDeploy(args).slice(2)), value, gasLimit: 15_000_000n });
      if (r.execResult.exceptionError) throw new Error(`deploy ${name} failed`);
      return wrap(r.createdAddress, iface);
    },
    balance: async (x) => (await sm.getAccount(who(x)))?.balance ?? 0n,
    ok: (p) => p.then(() => true, () => false),
  };
}

async function scenario(contracts, fn) {
  try { return await fn(await makeEnv(contracts)); } catch { return null; } // null: the scenario itself broke
}

/** Runs one case; `complete` is the Neuro AI model call or null. */
export async function runCase(c, { complete = null, aiOnly = false, slitherLines = false } = {}) {
  const res = { name: c.name, rule: `${c.finding.tool}/${c.finding.rule}` };
  const orig = compile(c.source);
  if (orig.errors) return { ...res, error: `the case does not compile: ${orig.errors[0]}` };
  res.originalExploitable = await scenario(orig.contracts, c.exploit);
  res.originalWorks = await scenario(orig.contracts, c.works);
  const lines = c.source.split('\n');
  const line = lines.findIndex((l) => l.includes('@bench-finding')) + 1;
  const dir = mkdtempSync(join(tmpdir(), 'fix-bench-'));
  try {
    mkdirSync(join(dir, 'c'));
    writeFileSync(join(dir, 'c', 'Case.sol'), c.source);
    // slitherLines: report a slither finding the way slither does, at the function's first line, with the
    // statement only in the finding's text
    let at = line; let detail;
    if (slitherLines && c.finding.tool === 'slither') {
      const code = codeOnly(lines); const ct = enclosingContract(lines, line, code);
      const fn = ct && functionsOf(lines, ct, code).filter((x) => x.start <= line).pop();
      if (fn && fn.start !== line) { at = fn.start; detail = `${c.finding.rule} in ${fn.name}: - ${lines[line - 1].replace(/\/\/.*$/, '').trim()} (Case.sol#${line})`; }
    }
    const finding = { ...c.finding, ...(detail ? { detail } : {}), id: `${c.finding.tool}:${c.finding.rule}:c/Case.sol:bench`, file: 'c/Case.sol', line: at, status: 'open', title: c.name };
    // the build check the audit service runs with verify-command: a change that does not compile is dropped
    // (and, with Neuro AI, asked for again with the compiler error)
    const check = async (changed) => { const r = compile(changed.get('c/Case.sol') ?? c.source); return r.errors ? { ok: false, error: r.errors[0] } : { ok: true }; };
    const p = await propose([finding], dir, { complete, check, rules: !aiOnly });
    if (!p.fixed.length) return { ...res, proposed: false, why: p.notes[0]?.why ?? 'no proposal' };
    res.proposed = true; res.source = p.fixed[0].source; res.round = p.fixed[0].round ?? 1; res.aiCalls = p.aiCalls;
    const fixed = compile(p.changed.get('c/Case.sol'));
    if (fixed.errors) return { ...res, compiles: false, compileError: fixed.errors[0].split('\n')[0] };
    res.compiles = true;
    res.exploitAfter = await scenario(fixed.contracts, c.exploit);
    res.worksAfter = await scenario(fixed.contracts, c.works);
    res.fixed = res.exploitAfter === false && res.worksAfter === true;
    return res;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const setOf = (c) => (VARIANTS.includes(c) ? 'held-out' : INCIDENTS.includes(c) ? 'incident' : WAVE2.includes(c) ? 'wave2' : WAVE2_HELD_OUT.includes(c) ? 'wave2-held-out' : WAVE3.includes(c) ? 'wave3' : WAVE3_HELD_OUT.includes(c) ? 'wave3-held-out' : 'base');

export async function runBench({ complete = null, aiOnly = false, slitherLines = false, cases = [...CASES, ...VARIANTS, ...INCIDENTS, ...WAVE2, ...WAVE2_HELD_OUT, ...WAVE3, ...WAVE3_HELD_OUT] } = {}) {
  const results = [];
  for (const c of cases) results.push({ ...(await runCase(c, { complete, aiOnly, slitherLines })), set: setOf(c) });
  const n = results.length;
  const fixed = results.filter((r) => r.fixed).length;
  const broke = results.filter((r) => r.compiles === false || (r.compiles && r.worksAfter !== true)).length;
  return { results, total: n, fixed, proposed: results.filter((r) => r.proposed).length, broke, score: n ? fixed / n : 0 };
}

async function main() {
  let complete = null;
  if (process.argv.includes('--ai')) {
    const provider = process.env.NEURO_AI_PROVIDER;
    const { complete: c } = await import('../../zetaphy-neuro/ai/providers.js');
    const settings = { provider, key: process.env.NEURO_AI_KEY ?? '', model: process.env.NEURO_AI_MODEL || undefined, baseUrl: process.env.NEURO_AI_BASE_URL || undefined };
    if (!['anthropic', 'openai', 'ollama'].includes(provider)) throw new Error('--ai needs NEURO_AI_PROVIDER=anthropic|openai|ollama');
    if (provider !== 'ollama' && !settings.key) throw new Error('--ai needs NEURO_AI_KEY');
    // NEURO_AI_TIMEOUT_MS: per-call limit (a local model on a CPU runner is slow)
    const t = Number(process.env.NEURO_AI_TIMEOUT_MS) || 0;
    complete = (req) => c(settings, t ? { ...req, timeoutMs: t } : req);
  }
  // --ai-only: every case goes to the model, no rule is used (measures Neuro AI on its own)
  const b = await runBench({ complete, aiOnly: process.argv.includes('--ai-only'), slitherLines: process.argv.includes('--slither-lines') });
  for (const r of b.results) {
    const mark = r.fixed ? 'FIXED' : r.proposed === false ? 'NO FIX' : 'FAILED';
    if (r.originalExploitable === false && r.name && !/already safe|returns nothing/.test(r.name) && r.originalWorks !== false) console.log(`CHECK   the original of "${r.name}" is not exploitable: the case is wrong`);
    console.log(`${mark.padEnd(7)} ${r.rule.padEnd(32)} ${r.name}${r.fixed ? '' : `  (${r.why ?? r.compileError ?? (r.exploitAfter ? 'attack still works' : r.worksAfter === false ? 'normal use broke' : r.error ?? '')})`}`);
  }
  for (const set of ['base', 'held-out', 'incident', 'wave2', 'wave2-held-out', 'wave3', 'wave3-held-out']) {
    const r = b.results.filter((x) => x.set === set);
    console.log(`${set}: fixed ${r.filter((x) => x.fixed).length}/${r.length}`);
  }
  console.log(`\nfixed ${b.fixed}/${b.total} (${(b.score * 100).toFixed(0)}%), proposals ${b.proposed}, broke the code ${b.broke}`);
  const i = process.argv.indexOf('--json');
  if (i > 0) writeFileSync(process.argv[i + 1], JSON.stringify(b, null, 1));
}

if (process.argv[1] && process.argv[1].endsWith('fix-bench.js')) main().catch((e) => { console.error(e); process.exit(1); });
