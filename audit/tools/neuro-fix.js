#!/usr/bin/env node
// Neuro fix: proposes a code change for each open finding of an audit run, as a patch a person reviews.
//
//   node audit/tools/neuro-fix.js <out> --target <project dir> [--triage <file>] [--min high|medium]
//        [--ai] [--max-ai 50] [--verify "<build and test command>"]
//   node audit/tools/neuro-fix.js --recheck <out> <out of a second audit run on the patched copy>
//
// Writes <out>/fixes.patch (unified diff, `git apply` from the project root), <out>/FIXES.md and
// <out>/fixes.json. It never changes the project, commits or pushes: the edits are made on a copy.
//
// --ai asks the Neuro AI analyst's model for findings no rule can fix. The model is the caller's own
// (zetaphy-neuro/ai/providers.js), set by environment variables:
//   NEURO_AI_PROVIDER  anthropic | openai | ollama
//   NEURO_AI_KEY       the provider key (a repository secret; not needed for ollama)
//   NEURO_AI_MODEL     optional model id;  NEURO_AI_BASE_URL  optional (openai / ollama)
// The source lines around each finding go to that provider and nowhere else.
//
// --recheck compares a second audit of the patched copy with the proposals: for each one, whether the
// finding is gone from the changed lines, and whether the change brought a new Medium-or-higher finding.
//
// --verify runs the given command (e.g. "forge build && forge test") in the patched copy and records
// whether it passed. Without it, every proposal is marked "not built or tested".

import { readFileSync, writeFileSync, existsSync, mkdtempSync, cpSync, rmSync, mkdirSync } from 'node:fs';
import { join, resolve, relative, dirname, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { collect } from '../report.js';
import { rank } from '../lib/findings.js';
import { ruleFix, aiPrompt, checkAiAnswer, applyEdits, AI_SCHEMA } from '../lib/autofix.js';

const HERE = dirname(new URL(import.meta.url).pathname);
const SOURCE_EXT = /\.(sol|vy)$/;

/** Open findings this tool may fix: at or above `min`, in a Solidity/Vyper file inside the target. */
export function candidates(findings, target, min = 'medium') {
  return findings.filter((f) => f.status === 'open' && rank(f.severity) <= rank(min) && Number.isInteger(f.line) && f.line > 0
    && typeof f.file === 'string' && SOURCE_EXT.test(f.file) && !f.file.includes(':') && inside(target, f.file));
}

function inside(target, file) {
  const abs = resolve(target, file);
  const rel = relative(resolve(target), abs);
  return rel && !rel.startsWith('..') && !rel.startsWith(sep) && existsSync(abs);
}

/**
 * Build the proposals. `complete` is zetaphy-neuro/ai/providers.js complete() bound to the settings,
 * or null for rules only.
 */
export async function propose(findings, target, { complete = null, maxAi = 50, log = () => {} } = {}) {
  const files = new Map();
  const read = (file) => {
    if (!files.has(file)) files.set(file, readFileSync(resolve(target, file), 'utf8').split('\n'));
    return files.get(file);
  };
  const edits = []; const notes = [];
  let aiCalls = 0;
  for (const f of findings) {
    const lines = read(f.file);
    const r = ruleFix(f, lines);
    if (r) { edits.push(r); continue; }
    if (!complete) { notes.push({ findingId: f.id, why: 'no rule-based fix; run with --ai to ask Neuro AI' }); continue; }
    if (aiCalls >= maxAi) { notes.push({ findingId: f.id, why: `not asked: --max-ai ${maxAi} reached` }); continue; }
    aiCalls++;
    const p = aiPrompt(f, lines);
    try {
      const { text } = await complete({ system: p.system, user: p.user, schema: AI_SCHEMA });
      const e = checkAiAnswer(f, lines, text, p);
      if (e.refused) notes.push({ findingId: f.id, why: e.refused });
      else edits.push(e);
    } catch (err) {
      notes.push({ findingId: f.id, why: `Neuro AI call failed: ${String(err?.message ?? err).slice(0, 200)}` });
      log(`neuro-fix: ${f.id}: ${err?.message ?? err}`);
    }
  }
  const byFile = new Map();
  for (const e of edits) { if (!byFile.has(e.file)) byFile.set(e.file, []); byFile.get(e.file).push(e); }
  const changed = new Map(); const applied = [];
  for (const [file, list] of byFile) {
    const { lines, kept, skipped } = applyEdits(read(file), list);
    changed.set(file, lines.join('\n'));
    applied.push(...kept);
    for (const s of skipped) notes.push({ findingId: s.findingId, why: 'overlaps another fix in the same lines; run again after applying this patch' });
  }
  return { original: files, changed, applied, notes, aiCalls };
}

/** Unified diff of every changed file, paths relative to the project root (git apply -p1). */
export function makePatch(original, changed) {
  const dir = mkdtempSync(join(tmpdir(), 'neuro-fix-'));
  try {
    let patch = '';
    for (const [file, text] of [...changed].sort((a, b) => a[0].localeCompare(b[0]))) {
      const a = join(dir, 'a'); const b = join(dir, 'b');
      writeFileSync(a, original.get(file).join('\n')); writeFileSync(b, text);
      const d = spawnSync('diff', ['-u', '--label', `a/${file}`, '--label', `b/${file}`, a, b], { encoding: 'utf8' });
      if (d.status === 1) patch += d.stdout;
      else if (d.status !== 0) throw new Error(`diff failed: ${d.stderr}`);
    }
    return patch;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Run `cmd` in a copy of the project with the changes; returns { ok, code, tail }. */
export function verify(target, changed, cmd) {
  const dir = mkdtempSync(join(tmpdir(), 'neuro-fix-verify-'));
  try {
    const copy = join(dir, 'p');
    cpSync(target, copy, { recursive: true, filter: (s) => !s.split(sep).includes('.git') });
    for (const [file, text] of changed) writeFileSync(join(copy, file), text);
    const r = spawnSync('bash', ['-c', cmd], { cwd: copy, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60 * 60 * 1000 });
    return { ok: r.status === 0, code: r.status, tail: `${r.stdout ?? ''}${r.stderr ?? ''}`.split('\n').slice(-30).join('\n') };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// Markdown table cell: backslashes first, then pipes; newlines become spaces (same as report.js).
const cell = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');

export function toMarkdown(res, findings, { verified = null, provider = null } = {}) {
  const byId = new Map(findings.map((f) => [f.id, f]));
  const L = ['# Neuro fix proposals', ''];
  L.push('> Proposed changes for open findings. **Nothing was changed in your code.** Review each change, then apply',
    '> `fixes.patch` from the project root with `git apply fixes.patch`. A tool finding can be a false positive, and a',
    '> change marked "Neuro AI" is a model\'s proposal: read it as you would a stranger\'s pull request.', '');
  const rules = res.applied.filter((e) => e.source === 'rule').length;
  const ai = res.applied.filter((e) => e.source === 'neuro-ai').length;
  L.push(`- Proposals: ${res.applied.length} (${rules} rule-based, ${ai} Neuro AI${provider ? ` via ${provider}` : ''}); no proposal: ${res.notes.length}.`);
  L.push(`- Build and tests on the patched copy: ${verified == null ? 'not run (use --verify "<command>")' : verified.ok ? '**passed**' : `**FAILED** (exit ${verified.code})`}.`, '');
  for (const e of res.applied) {
    const f = byId.get(e.findingId);
    L.push(`## ${f ? `${f.tool}/${f.rule} (${f.severity})` : e.findingId} — \`${e.file}:${e.startLine}${e.endLine !== e.startLine ? `-${e.endLine}` : ''}\``, '');
    L.push(`- source: ${e.source === 'rule' ? 'rule-based (mechanical, certain from the line)' : 'Neuro AI (model proposal, unverified)'}`);
    if (e.note) L.push(`- why: ${e.note.replace(/[\r\n]+/g, ' ')}`);
    L.push(`- finding id: \`${e.findingId}\``, '', '```solidity', e.newText, '```', '');
  }
  if (res.notes.length) {
    L.push('## No proposal', '', '| Finding | Why |', '|---|---|');
    for (const n of res.notes) L.push(`| \`${n.findingId}\` | ${cell(n.why)} |`);
    L.push('');
  }
  if (verified && !verified.ok) L.push('## Build / test output (last lines)', '', '```', verified.tail, '```', '');
  return L.join('\n');
}

/**
 * Compare the proposals with a second audit of the patched copy. A proposal is "resolved" when no open
 * finding of the same tool and rule is left on its new lines; a Medium-or-higher finding of another rule
 * on those lines is "introduced" by the change.
 */
export function recheck(proposals, after) {
  const open = after.filter((f) => f.status === 'open');
  const on = (f, p) => f.file === p.file && Number.isInteger(f.line) && f.line >= p.newStart && f.line <= p.newEnd;
  const out = { resolved: [], stillThere: [], introduced: [] };
  for (const p of proposals) {
    const same = open.filter((f) => on(f, p) && f.tool === p.tool && String(f.rule) === p.rule);
    (same.length ? out.stillThere : out.resolved).push({ findingId: p.findingId, source: p.source, file: p.file, line: p.newStart });
    for (const f of open.filter((x) => on(x, p) && !(x.tool === p.tool && String(x.rule) === p.rule) && rank(x.severity) <= rank('medium'))) {
      out.introduced.push({ findingId: p.findingId, newFinding: `${f.tool}/${f.rule} (${f.severity}) at ${f.file}:${f.line}: ${String(f.title ?? '').slice(0, 160)}` });
    }
  }
  return out;
}

export function recheckMarkdown(rc) {
  const L = ['', '## Re-check: the audit run again on the patched copy', ''];
  L.push(`- Resolved (the finding is gone from the changed lines): **${rc.resolved.length}**`);
  L.push(`- Still reported on the changed lines: **${rc.stillThere.length}**`);
  L.push(`- New Medium-or-higher findings on the changed lines: **${rc.introduced.length}**${rc.introduced.length ? ' — do not apply those changes as they are' : ''}`, '');
  if (rc.stillThere.length) { L.push('Still reported:', ''); for (const x of rc.stillThere) L.push(`- \`${x.findingId}\` (${x.source}) at \`${x.file}:${x.line}\``); L.push(''); }
  if (rc.introduced.length) { L.push('Introduced by a change:', ''); for (const x of rc.introduced) L.push(`- after \`${x.findingId}\`: ${cell(x.newFinding)}`); L.push(''); }
  L.push('"Resolved" means the tools no longer report it, not that the code is now correct: read the change, and run your tests.', '');
  return L.join('\n');
}

async function aiComplete() {
  const provider = process.env.NEURO_AI_PROVIDER;
  if (!['anthropic', 'openai', 'ollama'].includes(provider)) throw new Error('--ai needs NEURO_AI_PROVIDER=anthropic|openai|ollama');
  const { complete } = await import(join(HERE, '../../zetaphy-neuro/ai/providers.js'));
  const settings = { provider, key: process.env.NEURO_AI_KEY ?? '', model: process.env.NEURO_AI_MODEL || undefined, baseUrl: process.env.NEURO_AI_BASE_URL || undefined };
  if (provider !== 'ollama' && !settings.key) throw new Error('--ai needs NEURO_AI_KEY for this provider');
  return { provider, complete: (req) => complete(settings, req) };
}

async function main(argv) {
  if (argv[0] === '--recheck') {
    const [, out, out2] = argv;
    if (!out || !out2) { console.error('usage: neuro-fix.js --recheck <out> <out2>'); process.exit(2); }
    const fx = JSON.parse(readFileSync(join(out, 'fixes.json'), 'utf8'));
    const rc = recheck(fx.proposals, collect(out2).findings);
    fx.recheck = rc;
    writeFileSync(join(out, 'fixes.json'), JSON.stringify(fx, null, 1));
    writeFileSync(join(out, 'FIXES.md'), readFileSync(join(out, 'FIXES.md'), 'utf8') + recheckMarkdown(rc));
    console.log(`neuro-fix re-check: ${rc.resolved.length} resolved, ${rc.stillThere.length} still reported, ${rc.introduced.length} new finding(s) on changed lines`);
    if (rc.introduced.length) process.exitCode = 1;
    return;
  }
  const out = argv[0];
  const opt = (name, def) => { const i = argv.indexOf(name); return i > 0 ? argv[i + 1] : def; };
  const target = opt('--target');
  if (!out || !target) { console.error('usage: neuro-fix.js <out> --target <dir> [--triage f] [--min high|medium] [--ai] [--max-ai n] [--verify cmd]'); process.exit(2); }
  const triagePath = opt('--triage');
  const triageText = triagePath && existsSync(triagePath) ? readFileSync(triagePath, 'utf8') : '';
  const min = opt('--min', 'medium');
  if (!['critical', 'high', 'medium'].includes(min)) { console.error('--min: critical, high or medium'); process.exit(2); }
  const r = collect(out, { triageText });
  const list = candidates(r.findings, target, min);
  const ai = argv.includes('--ai') ? await aiComplete() : null;
  const res = await propose(list, target, { complete: ai?.complete ?? null, maxAi: Number(opt('--max-ai', 50)), log: console.error });
  const patch = res.changed.size ? makePatch(res.original, res.changed) : '';
  const cmd = opt('--verify');
  const verified = cmd && res.changed.size ? verify(target, res.changed, cmd) : null;
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'fixes.patch'), patch);
  writeFileSync(join(out, 'FIXES.md'), toMarkdown(res, r.findings, { verified, provider: ai?.provider }));
  writeFileSync(join(out, 'fixes.json'), JSON.stringify({
    proposals: res.applied.map((e) => {
      const f = r.findings.find((x) => x.id === e.findingId);
      return { findingId: e.findingId, tool: f?.tool ?? '', rule: String(f?.rule ?? ''), severity: f?.severity ?? '', file: e.file,
        startLine: e.startLine, endLine: e.endLine, newStart: e.newStart, newEnd: e.newEnd, source: e.source, note: e.note ?? '' };
    }),
    noProposal: res.notes, aiCalls: res.aiCalls,
    verified: verified ? { ok: verified.ok, code: verified.code } : null,
  }, null, 1));
  console.log(`neuro-fix: ${res.applied.length} proposal(s), ${res.notes.length} without; patch ${patch ? join(out, 'fixes.patch') : 'empty'}${verified ? `; build/test ${verified.ok ? 'passed' : 'FAILED'}` : ''}`);
  if (verified && !verified.ok) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  main(process.argv.slice(2)).catch((e) => { console.error(`neuro-fix: ${e.message}`); process.exit(1); });
}
