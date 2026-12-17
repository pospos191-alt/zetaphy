// audit/tools/go-fuzz.js: finds every Fuzz target in the fork tests (with its module: the patched source has two),
// runs each, and on a crash copies the failing input out and fails. Runs a tiny Go module with a planted crash when Go
// is installed (GitHub's runners have it); the discovery test needs no Go.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findTargets } from '../tools/go-fuzz.js';

const TOOL = fileURLToPath(new URL('../tools/go-fuzz.js', import.meta.url));
const FORK = fileURLToPath(new URL('../../zetaphy-chain/fork-tests', import.meta.url));

test('every fuzz target of the fork tests is found, in its own module', () => {
  const t = findTargets(FORK);
  const names = t.map((x) => x.name);
  for (const n of ['FuzzUnmarshalVerify', 'FuzzVerify', 'FuzzEVMCallUnmarshal', 'FuzzRPCGuardComet', 'FuzzRPCGuardWSFrame']) assert.ok(names.includes(n), n);
  assert.deepEqual(t.find((x) => x.name === 'FuzzVerify'), { name: 'FuzzVerify', dir: 'precompiles/mldsa', module: '.', pkg: './precompiles/mldsa' });
  assert.deepEqual(t.find((x) => x.name === 'FuzzRPCGuardComet'), { name: 'FuzzRPCGuardComet', dir: 'evmd', module: 'evmd', pkg: '.' });
});

const hasGo = spawnSync('go', ['version']).status === 0;
test('a crash is found, copied out and fails the run; a clean target passes', { skip: !hasGo && 'Go not installed', timeout: 300_000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'gofuzz-'));
  const fork = join(root, 'fork', 'pkg', 'p');
  const src = join(root, 'src');
  mkdirSync(fork, { recursive: true });
  mkdirSync(join(src, 'pkg', 'p'), { recursive: true });
  writeFileSync(join(src, 'go.mod'), 'module example.com/f\n\ngo 1.22\n');
  const body = `package p

import "testing"

func FuzzClean(f *testing.F) {
	f.Add([]byte("a"))
	f.Fuzz(func(t *testing.T, b []byte) { _ = len(b) })
}

func FuzzPlanted(f *testing.F) {
	f.Add([]byte{})
	f.Fuzz(func(t *testing.T, b []byte) {
		if len(b) >= 2 {
			t.Fatal("planted crash")
		}
	})
}
`;
  writeFileSync(join(fork, 'p_test.go'), body);
  writeFileSync(join(src, 'pkg', 'p', 'p_test.go'), body);
  const out = join(root, 'out');
  const r = spawnSync('node', [TOOL, '--fork', join(root, 'fork'), '--src', src, '--time', '5s', '--out', out], { encoding: 'utf8', env: { ...process.env, GOFLAGS: '-mod=mod' } });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const s = JSON.parse(readFileSync(join(out, 'summary.json'), 'utf8'));
  assert.deepEqual(s.results.map((x) => [x.name, x.status]), [['FuzzClean', 'passed'], ['FuzzPlanted', 'failed']]);
  assert.ok(existsSync(join(out, 'crashers', 'FuzzPlanted')) && readdirSync(join(out, 'crashers', 'FuzzPlanted')).length >= 1, 'the failing input is copied out');
  assert.match(readFileSync(join(out, 'summary.md'), 'utf8'), /\*\*1 target\(s\) failed or did not run\.\*\*/);
});
