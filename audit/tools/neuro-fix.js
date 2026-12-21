#!/usr/bin/env node
// Neuro fix: proposes a code change for each open finding of an audit run, as a patch a person reviews.
//
//   node audit/tools/neuro-fix.js <out> --target <project dir> [--triage <file>] [--min high|medium]
//        [--ai] [--max-ai 50] [--verify "<build and test command>"] [--rounds 3]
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
//   NEURO_AI_TIMEOUT_MS  optional per-call limit in ms (a local model on a CPU is slow)
// The source lines around each finding go to that provider and nowhere else.
//
// --recheck compares a second audit of the patched copy with the proposals: for each one, whether the
// finding is gone from the changed lines, and whether the change brought a new Medium-or-higher finding.
//
// --verify runs the given command (e.g. "forge build && forge test") in the patched copy and records
// whether it passed. Without it, every proposal is marked "not built or tested". With it, a change that
// makes the command fail is dropped; with --ai the model is asked again with the error (--rounds answers
// at most per finding, default 3). A Neuro AI answer that breaks the output rules is also asked again.

import { readFileSync, writeFileSync, existsSync, mkdtempSync, cpSync, rmSync, mkdirSync } from 'node:fs';
import { join, resolve, relative, dirname, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { collect } from '../report.js';
import { rank } from '../lib/findings.js';
import { ruleFix, structuralFix, statementLines, aiPrompt, checkAiAnswer, applyEdits, AI_SCHEMA } from '../lib/autofix.js';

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
 *
 * `check(changed)` (optional) builds the patched copy, e.g. compiles it or runs the project's build and
 * tests, and returns { ok, error }. When the whole set fails, each finding's change is tried on its own
 * on top of those that passed; a change that breaks the build is dropped, and with Neuro AI the model is
 * asked again with the build error, up to `rounds` times in all for that finding.
 * `rules: false` sends every finding to Neuro AI (used to measure the model on its own).
 */
export async function propose(findings, target, { complete = null, maxAi = 50, log = () => {}, check = null, rounds = 3, rules = true } = {}) {
  const files = new Map();
  const read = (file) => {
    if (!files.has(file)) files.set(file, readFileSync(resolve(target, file), 'utf8').split('\n'));
    return files.get(file);
  };
  const notes = [];
  let aiCalls = 0;
  // ask the model, again with the reason when its answer cannot be used, up to `rounds` answers
  const askAi = async (f, feedback = null) => {
    const lines = read(f.file);
    let fb = feedback;
    for (let round = 1; round <= rounds; round++) {
      if (aiCalls >= maxAi) return { refused: `not asked: --max-ai ${maxAi} reached` };
      aiCalls++;
      const p = aiPrompt(f, lines, fb);
      let text;
      try { ({ text } = await complete({ system: p.system, user: p.user, schema: AI_SCHEMA })); } catch (err) {
        log(`neuro-fix: ${f.id}: ${err?.message ?? err}`);
        return { refused: `Neuro AI call failed: ${String(err?.message ?? err).slice(0, 200)}` };
      }
      const e = checkAiAnswer(f, lines, text, p);
      if (!e.refused) return { ...e, round };
      if (/did not propose a change/.test(e.refused)) return e; // the model's own judgement: do not argue
      fb = { previous: String(text).slice(0, 4000), error: e.refused };
    }
    return { refused: `no usable Neuro AI answer after ${rounds} tries` };
  };
  // one group per finding: its edits and the helpers they need
  const groups = [];
  for (const f of findings) {
    const lines = read(f.file);
    let r = rules && ruleFix(f, lines);
    let st = !r && rules && structuralFix(f, lines);
    // reported at the function's first line (as slither does): find the statement inside the function. A line
    // named in the finding's text wins; otherwise the fix is used only when exactly one line of the body fits.
    if (rules && !r && !st) {
      const hits = [];
      for (const { line, inDetail } of statementLines(f, lines)) {
        const g = { ...f, line };
        const h = ruleFix(g, lines) ?? structuralFix(g, lines);
        if (h) hits.push({ h, inDetail, line });
      }
      const named = hits.filter((x) => x.inDetail);
      const pick = named.length === 1 ? named[0] : !named.length && hits.length === 1 ? hits[0] : null;
      if (pick?.h.edits && !pick.h.newText) st = pick.h; else if (pick) r = pick.h;
      if (hits.length && !pick) notes.push({ findingId: f.id, why: `reported at the function line; ${hits.length} statements could be the one meant, so none was changed` });
      if (hits.length && !pick) continue;
    }
    if (r) { groups.push({ f, edits: [r], helpers: [] }); continue; }
    if (st) { groups.push({ f, edits: st.edits, helpers: st.helpers.map((h) => ({ ...h, findingId: f.id })), helperOnly: !!st.helperOnly, note: st.note }); continue; }
    if (!complete) { notes.push({ findingId: f.id, why: 'no rule-based fix; run with --ai to ask Neuro AI' }); continue; }
    const e = await askAi(f);
    if (e.refused) notes.push({ findingId: f.id, why: e.refused });
    else groups.push({ f, edits: [e], helpers: [] });
  }
  let built = assemble(groups, read);
  let checked = null;
  if (check && groups.length) {
    checked = await check(built.changed);
    if (!checked.ok) {
      const kept = [];
      for (const g of groups) {
        let r = await check(assemble([...kept, g], read).changed);
        let cur = g;
        // a Neuro AI change (or, with Neuro AI, a rule change) that does not build: ask again with the error
        for (let round = (g.edits[0].round ?? 1) + 1; !r.ok && complete && round <= rounds; round++) {
          const e = await askAi(g.f, { previous: cur.edits.map((x) => x.newText).join('\n'), error: `the build failed with this change: ${String(r.error ?? '').slice(0, 1500)}` });
          if (e.refused) break;
          cur = { f: g.f, edits: [{ ...e, round }], helpers: [] };
          r = await check(assemble([...kept, cur], read).changed);
        }
        if (r.ok) kept.push(cur);
        else notes.push({ findingId: g.f.id, why: `the proposed change did not build, so it was dropped: ${String(r.error ?? '').split('\n')[0].slice(0, 300)}` });
      }
      built = assemble(kept, read);
      checked = kept.length ? await check(built.changed) : { ok: true };
    }
  }
  notes.push(...built.notes);
  return { original: files, changed: built.changed, applied: built.applied, fixed: built.fixed, notes, aiCalls, checked };
}

const g0 = (groups, f) => ({ note: groups.find((g) => g.f === f)?.note });

/** Patched files for a set of groups (one per finding). */
function assemble(groups, read) {
  const edits = []; const aliases = []; const notes = [];
  const helpers = new Map(); // file|at|key -> helper: each contract gets a helper once
  const seen = new Map();    // file|start|end|text -> edit: the same change asked for by two findings is made once
  for (const g of groups) {
    for (const e of g.edits) {
      const k = `${e.file}|${e.startLine}|${e.endLine}|${e.newText}`;
      if (seen.has(k)) aliases.push({ ...e, aliasOf: seen.get(k) });
      else { seen.set(k, e); edits.push(e); }
    }
    for (const h of g.helpers) { const k = `${h.file}|${h.at}|${h.key}`; if (!helpers.has(k)) helpers.set(k, { ...h, ids: [] }); helpers.get(k).ids.push(h.findingId); }
  }
  // helpers: one insertion per closing brace, before it (an edit that replaces no line: endLine = startLine - 1)
  const inserts = new Map();
  for (const h of helpers.values()) {
    const k = `${h.file}|${h.at}`;
    if (!inserts.has(k)) inserts.set(k, { file: h.file, startLine: h.at, endLine: h.at - 1, texts: [], source: 'rule', findingId: h.findingId, note: 'helper added by a rule-based fix', helper: true, findingIds: [] });
    inserts.get(k).texts.push(h.text);
    inserts.get(k).findingIds.push(...h.ids);
  }
  for (const i of inserts.values()) edits.push({ ...i, newText: ['', ...i.texts].join('\n') });
  const byFile = new Map();
  for (const e of edits) { if (!byFile.has(e.file)) byFile.set(e.file, []); byFile.get(e.file).push(e); }
  const changed = new Map(); const applied = [];
  for (const [file, list] of byFile) {
    const { lines, kept, skipped } = applyEdits(read(file), list);
    changed.set(file, lines.join('\n'));
    applied.push(...kept);
    for (const s of skipped) notes.push({ findingId: s.findingId, why: 'overlaps another fix in the same lines; run again after applying this patch' });
  }
  // a finding whose change another finding already made: same place in the patched file
  for (const a of aliases) {
    const p = applied.find((x) => x === a.aliasOf || (x.file === a.file && x.startLine === a.startLine && x.newText === a.newText && !x.helper));
    if (p) applied.push({ ...a, newStart: p.newStart, newEnd: p.newEnd, alias: true });
  }
  // per finding: where its line and its changes are in the patched file (for the re-check)
  const keptByFile = new Map();
  for (const e of applied) if (!e.alias) { if (!keptByFile.has(e.file)) keptByFile.set(e.file, []); keptByFile.get(e.file).push(e); }
  const fixed = [];
  for (const { f, helperOnly } of groups) {
    // a fix that only adds a helper (e.g. an owner-only withdraw) is "its" helper insertion
    const mine = applied.filter((e) => (e.findingId === f.id && !e.helper) || (helperOnly && e.helper && e.findingIds?.includes(f.id)))
      .map((e) => (e.helper && helperOnly ? { ...e, source: 'rule', note: g0(groups, f).note ?? e.note } : e));
    if (!mine.length) continue;
    fixed.push({ findingId: f.id, tool: f.tool, rule: String(f.rule ?? ''), severity: f.severity, file: f.file, line: f.line,
      newLine: mapLine(keptByFile.get(f.file) ?? [], f.line), ranges: mine.map((e) => [e.newStart, e.newEnd]),
      source: mine[0].source, note: mine[0].note ?? '', ...(mine[0].round > 1 ? { round: mine[0].round } : {}) });
  }
  return { changed, applied, fixed, notes };
}

/** Line `L` of the original file in the patched one (the start of an edit when L was inside it). */
export function mapLine(kept, L) {
  let shift = 0;
  for (const e of [...kept].sort((a, b) => a.startLine - b.startLine)) {
    const n = e.newText.split('\n').length;
    if (e.endLine < L) shift += n - (e.endLine - e.startLine + 1);
    else if (e.startLine <= L) return e.newStart;
  }
  return L + shift;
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
  const fx = res.fixed ?? [];
  const rules = fx.filter((e) => e.source === 'rule').length;
  const ai = fx.filter((e) => e.source === 'neuro-ai').length;
  L.push(`- Findings with a proposed fix: ${fx.length} (${rules} rule-based, ${ai} Neuro AI${provider ? ` via ${provider}` : ''}); no proposal: ${res.notes.length}.`);
  L.push(`- Build and tests on the patched copy: ${verified == null ? 'not run (use --verify "<command>")' : verified.ok ? '**passed**' : `**FAILED** (exit ${verified.code})`}.`, '');
  for (const e of res.applied.filter((x) => !x.alias)) {
    const f = byId.get(e.findingId);
    L.push(`## ${f ? `${f.tool}/${f.rule} (${f.severity})` : e.findingId} — \`${e.file}:${e.startLine}${e.endLine !== e.startLine ? `-${e.endLine}` : ''}\``, '');
    L.push(`- source: ${e.helper ? 'helper added by a rule-based fix' : e.source === 'rule' ? 'rule-based (mechanical)' : 'Neuro AI (model proposal, unverified)'}`);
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
  const near = (f, p) => f.file === p.file && Number.isInteger(f.line)
    && (Math.abs(f.line - p.newLine) <= 2 || (p.ranges ?? []).some(([a, b]) => f.line >= a && f.line <= b));
  const inRanges = (f, p) => f.file === p.file && Number.isInteger(f.line) && (p.ranges ?? []).some(([a, b]) => f.line >= a && f.line <= b);
  const out = { resolved: [], stillThere: [], introduced: [] };
  for (const p of proposals) {
    const same = open.filter((f) => near(f, p) && f.tool === p.tool && String(f.rule) === p.rule);
    (same.length ? out.stillThere : out.resolved).push({ findingId: p.findingId, source: p.source, file: p.file, line: p.newLine });
    for (const f of open.filter((x) => inRanges(x, p) && !(x.tool === p.tool && String(x.rule) === p.rule) && rank(x.severity) <= rank('medium'))) {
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
  const t = Number(process.env.NEURO_AI_TIMEOUT_MS) || 0; // per-call limit (slow local models)
  return { provider, complete: (req) => complete(settings, t ? { ...req, timeoutMs: t } : req) };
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
  if (!out || !target) { console.error('usage: neuro-fix.js <out> --target <dir> [--triage f] [--min high|medium] [--ai] [--max-ai n] [--verify cmd] [--rounds n]'); process.exit(2); }
  const triagePath = opt('--triage');
  const triageText = triagePath && existsSync(triagePath) ? readFileSync(triagePath, 'utf8') : '';
  const min = opt('--min', 'medium');
  if (!['critical', 'high', 'medium'].includes(min)) { console.error('--min: critical, high or medium'); process.exit(2); }
  const r = collect(out, { triageText });
  const list = candidates(r.findings, target, min);
  const ai = argv.includes('--ai') ? await aiComplete() : null;
  const cmd = opt('--verify');
  const rounds = Number(opt('--rounds', 3));
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 10) { console.error('--rounds: 1..10'); process.exit(2); }
  // with --verify, a change that breaks the build or the tests is dropped (and, with --ai, asked for again)
  const check = cmd ? async (changed) => { const v = verify(target, changed, cmd); return { ok: v.ok, error: v.tail, v }; } : null;
  const res = await propose(list, target, { complete: ai?.complete ?? null, maxAi: Number(opt('--max-ai', 50)), log: console.error, check, rounds });
  const patch = res.changed.size ? makePatch(res.original, res.changed) : '';
  const verified = cmd && res.changed.size ? (res.checked?.v ?? verify(target, res.changed, cmd)) : null;
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'fixes.patch'), patch);
  writeFileSync(join(out, 'FIXES.md'), toMarkdown(res, r.findings, { verified, provider: ai?.provider }));
  writeFileSync(join(out, 'fixes.json'), JSON.stringify({
    proposals: res.fixed,
    noProposal: res.notes, aiCalls: res.aiCalls,
    verified: verified ? { ok: verified.ok, code: verified.code } : null,
  }, null, 1));
  console.log(`neuro-fix: ${res.fixed.length} proposal(s), ${res.notes.length} without; patch ${patch ? join(out, 'fixes.patch') : 'empty'}${verified ? `; build/test ${verified.ok ? 'passed' : 'FAILED'}` : ''}`);
  if (verified && !verified.ok) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  main(process.argv.slice(2)).catch((e) => { console.error(`neuro-fix: ${e.message}`); process.exit(1); });
}
