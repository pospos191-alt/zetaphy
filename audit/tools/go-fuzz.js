#!/usr/bin/env node
// Long fuzzing of the chain's own Go code (the ZETAPHY patches' tests in zetaphy-chain/fork-tests, copied into the
// patched Cosmos EVM source). Every `func FuzzXxx(f *testing.F)` found there runs, so a new fuzz target is picked up
// without editing a workflow. security.yml runs some of them for 20-30 s on each chain change; this runs all of them
// for longer, weekly (.github/workflows/chain-fuzz.yml).
//
//   node audit/tools/go-fuzz.js --list [--fork zetaphy-chain/fork-tests]
//   node audit/tools/go-fuzz.js --src <patched cosmos-evm> --time 10m --out <dir> [--fork zetaphy-chain/fork-tests]
//
// A crash (a failing input) is copied from Go's testdata/fuzz/<Target>/ to <out>/crashers/<Target>/ so it can be
// added to the repository as a regression seed. Writes <out>/summary.json and <out>/summary.md; exits 1 when any
// target failed or did not run.
import { readdirSync, readFileSync, statSync, existsSync, mkdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { join, relative, dirname, posix, sep } from 'node:path';
import { spawnSync } from 'node:child_process';

/** Fuzz targets under `fork`: [{ name, dir (relative to fork, posix), module ('.' or 'evmd'), pkg ('./…') }]. */
export function findTargets(fork) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) { if (e !== 'testdata' && e !== 'vendor') walk(p); continue; }
      if (!e.endsWith('_test.go')) continue;
      const src = readFileSync(p, 'utf8');
      for (const m of src.matchAll(/^func (Fuzz\w+)\(\w+ \*testing\.F\)/gm)) {
        const dir = relative(fork, dirname(p)).split(sep).join(posix.sep) || '.';
        // the patched source has two Go modules: the root (github.com/cosmos/evm) and evmd/ (its own go.mod)
        const module = dir === 'evmd' || dir.startsWith('evmd/') ? 'evmd' : '.';
        const inMod = module === '.' ? dir : posix.relative('evmd', dir) || '.';
        out.push({ name: m[1], dir, module, pkg: inMod === '.' ? '.' : `./${inMod}` });
      }
    }
  };
  walk(fork);
  return out.sort((a, b) => (a.dir + a.name < b.dir + b.name ? -1 : 1));
}

const listDir = (d) => (existsSync(d) ? readdirSync(d) : []);

function main() {
  const args = process.argv.slice(2);
  const opt = (k, def) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : def; };
  const fork = opt('--fork', 'zetaphy-chain/fork-tests');
  const targets = findTargets(fork);
  if (args.includes('--list')) { console.log(JSON.stringify(targets, null, 1)); return; }
  const src = opt('--src');
  const time = opt('--time', '10m');
  const out = opt('--out', 'fuzz-out');
  if (!src || !/^\d+[smh]$/.test(time)) { console.error('usage: --src <dir> --time <N[smh]> --out <dir>'); process.exit(2); }
  mkdirSync(out, { recursive: true });
  const results = [];
  for (const t of targets) {
    const cwd = join(src, t.module);
    const corpus = join(cwd, t.pkg, 'testdata', 'fuzz', t.name);
    const before = new Set(listDir(corpus));
    const started = Date.now();
    console.log(`fuzz ${t.dir} ${t.name} for ${time}`);
    const r = spawnSync('go', ['test', '-run', '^$', '-fuzz', `^${t.name}$`, '-fuzztime', time, t.pkg], { cwd, encoding: 'utf8', maxBuffer: 64 << 20 });
    const log = `${r.stdout ?? ''}${r.stderr ?? ''}`;
    writeFileSync(join(out, `${t.name}.log`), log);
    const crashers = listDir(corpus).filter((f) => !before.has(f));
    for (const f of crashers) {
      mkdirSync(join(out, 'crashers', t.name), { recursive: true });
      copyFileSync(join(corpus, f), join(out, 'crashers', t.name, f));
    }
    const status = r.status === 0 ? 'passed' : crashers.length || /--- FAIL|Failing input written/.test(log) ? 'failed' : 'not-run';
    const execs = [...log.matchAll(/execs: (\d+)/g)].map((m) => Number(m[1])).pop() ?? null;
    results.push({ ...t, status, crashers, execs, seconds: Math.round((Date.now() - started) / 1000), tail: status === 'passed' ? '' : log.split('\n').slice(-25).join('\n') });
  }
  const bad = results.filter((r) => r.status !== 'passed');
  writeFileSync(join(out, 'summary.json'), JSON.stringify({ time, results }, null, 1));
  const md = [`# Chain fuzzing (${time} per target)`, '',
    '| Target | Package | Result | Inputs tried | Time |', '|---|---|---|---:|---:|',
    ...results.map((r) => `| \`${r.name}\` | \`${r.dir}\` | ${r.status === 'passed' ? 'passed' : `**${r.status}**`} | ${r.execs ?? '-'} | ${r.seconds}s |`), '',
    bad.length ? `**${bad.length} target(s) failed or did not run.** A crash's input is in the run's artifact (crashers/<Target>/); add it under the test's testdata/fuzz/<Target>/ in zetaphy-chain/fork-tests as a regression seed, then fix the code.` : 'No crash found in this run. (Fuzzing finds what it reaches in the time given; it proves nothing.)',
    ...bad.flatMap((r) => ['', `## ${r.name}`, '', '```', r.tail.slice(-3000), '```'])].join('\n');
  writeFileSync(join(out, 'summary.md'), `${md}\n`);
  console.log(md);
  process.exit(bad.length ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
