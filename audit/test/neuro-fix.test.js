// Neuro fix: rule-based rewrites, checks on model answers, the patch, the verify step and the CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ruleFix, aiPrompt, checkAiAnswer, applyEdits } from '../lib/autofix.js';
import { candidates, propose, makePatch, verify } from '../tools/neuro-fix.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = [
  'pragma solidity ^0.8.26;',                                      // 1
  'contract T {',                                                   // 2
  '  address owner;',                                               // 3
  '  uint256 constant ONE = 10 ^ 18;',                              // 4
  '  function h(string memory a, string memory b) external pure returns (bytes32) {', // 5
  '    return keccak256(abi.encodePacked(a, b));',                  // 6
  '  }',                                                            // 7
  '  function g() external {',                                      // 8
  '    require(tx.origin == owner, "no");',                         // 9
  '    payable(msg.sender).transfer(1);',                           // 10
  '  }',                                                            // 11
  '}',                                                              // 12
  '',
].join('\n');
const L = SRC.split('\n');
const F = (rule, line, tool = 'slither', severity = 'high') => ({ id: `${tool}:${rule}:c/T.sol:${line}`, tool, rule, severity, file: 'c/T.sol', line, status: 'open', title: rule });

function project() {
  const root = mkdtempSync(join(tmpdir(), 'neuro-fix-test-'));
  mkdirSync(join(root, 'c'));
  writeFileSync(join(root, 'c', 'T.sol'), SRC);
  return root;
}

test('rule fixes: ^ between numbers, encodePacked inside a hash, tx.origin in a require; nothing else', () => {
  assert.equal(ruleFix(F('incorrect-exp', 4), L).newText, '  uint256 constant ONE = 10 ** 18;');
  assert.equal(ruleFix(F('incorrect-caret-operator', 4, 'aderyn'), L).newText, '  uint256 constant ONE = 10 ** 18;');
  assert.equal(ruleFix(F('encode-packed-collision', 6), L).newText, '    return keccak256(abi.encode(a, b));');
  assert.equal(ruleFix(F('tx-origin', 9), L).newText, '    require(msg.sender == owner, "no");');
  // not certain from the line: no rule fix
  assert.equal(ruleFix(F('incorrect-exp', 4), ['  x = a ^ b;']), null, 'XOR of variables may be meant');
  assert.equal(ruleFix(F('encode-packed-collision', 1), ['  bytes memory p = abi.encodePacked(a, b);']), null, 'not hashed');
  assert.equal(ruleFix(F('tx-origin', 1), ['  emit Seen(tx.origin);']), null);
  assert.equal(ruleFix(F('arbitrary-send-eth', 10), L), null, 'needs a decision, not a rewrite');
  assert.equal(ruleFix(F('incorrect-exp', 99), L), null, 'line outside the file');
});

test('Neuro AI answers: accepted only inside the window, around the flagged line, as JSON, and not empty', () => {
  const f = F('arbitrary-send-eth', 10);
  const p = aiPrompt(f, L);
  assert.equal(p.from, 1); assert.equal(p.to, L.length);
  assert.match(p.system, /untrusted data/);
  assert.match(p.user, /<source>[\s\S]*10\|     payable\(msg\.sender\)\.transfer\(1\);[\s\S]*<\/source>/);
  assert.match(p.user, /Usual fix: Make sure the receiver/);
  const ok = checkAiAnswer(f, L, JSON.stringify({ fixable: true, explanation: 'pay a recorded address', startLine: 10, endLine: 10, replacement: '    payable(owner).transfer(1);' }), p);
  assert.equal(ok.source, 'neuro-ai'); assert.equal(ok.newText, '    payable(owner).transfer(1);');
  assert.match(checkAiAnswer(f, L, '```json\n{"fixable":false,"explanation":"false positive: pays the caller","startLine":10,"endLine":10,"replacement":""}\n```', p).refused, /did not propose a change: false positive/);
  assert.match(checkAiAnswer(f, L, 'sure! here is the fix', p).refused, /not JSON/);
  assert.match(checkAiAnswer(f, L, JSON.stringify({ fixable: true, explanation: '', startLine: 0, endLine: 10, replacement: 'x' }), p).refused, /outside/);
  assert.match(checkAiAnswer(f, L, JSON.stringify({ fixable: true, explanation: '', startLine: 3, endLine: 4, replacement: 'x' }), p).refused, /do not include the flagged line/);
  assert.match(checkAiAnswer(f, L, JSON.stringify({ fixable: true, explanation: '', startLine: 10, endLine: 10, replacement: L[9] }), p).refused, /same as the code/);
  assert.match(checkAiAnswer(f, L, JSON.stringify({ fixable: true, explanation: '', startLine: 10, endLine: 10, replacement: '   10| x' }), p).refused, /line numbers/);
  assert.match(checkAiAnswer(f, L, JSON.stringify({ fixable: true, explanation: '', startLine: 10, endLine: 10, replacement: 'x\n'.repeat(200) }), p).refused, /more than 120/);
});

test('applyEdits: replaces line ranges, keeps the first of two overlapping edits', () => {
  const { lines, kept, skipped } = applyEdits(['a', 'b', 'c', 'd'], [
    { startLine: 3, endLine: 3, newText: 'C1\nC2' }, { startLine: 1, endLine: 2, newText: 'AB' }, { startLine: 2, endLine: 2, newText: 'x' },
  ]);
  assert.deepEqual(lines, ['AB', 'C1', 'C2', 'd']);
  assert.equal(kept.length, 2); assert.equal(skipped.length, 1);
});

test('propose + patch + verify: rules first, Neuro AI for the rest, the patch applies with git, the project is untouched', async () => {
  const root = project();
  try {
    const findings = [F('incorrect-exp', 4), F('encode-packed-collision', 6), F('tx-origin', 9), F('arbitrary-send-eth', 10), F('naming', 3, 'slither', 'info'),
      { ...F('incorrect-exp', 4), id: 'x', file: '../outside.sol' }, { ...F('incorrect-exp', 4), id: 'y', status: 'false-positive' }];
    const list = candidates(findings, root, 'medium');
    assert.deepEqual(list.map((f) => f.rule), ['incorrect-exp', 'encode-packed-collision', 'tx-origin', 'arbitrary-send-eth'], 'open, medium+, inside the project');
    // without --ai: three rule fixes, one note
    const noAi = await propose(list, root);
    assert.equal(noAi.applied.length, 3);
    assert.match(noAi.notes[0].why, /--ai/);
    // with a model (fake): it is asked only for the finding no rule fixes
    const asked = [];
    const complete = async (req) => { asked.push(req.user); return { text: JSON.stringify({ fixable: true, explanation: 'send to the stored owner', startLine: 10, endLine: 10, replacement: '    payable(owner).transfer(1);' }) }; };
    const res = await propose(list, root, { complete });
    assert.equal(asked.length, 1); assert.match(asked[0], /arbitrary-send-eth/);
    assert.equal(res.applied.length, 4);
    assert.deepEqual(res.applied.map((e) => e.source).sort(), ['neuro-ai', 'rule', 'rule', 'rule']);
    const patch = makePatch(res.original, res.changed);
    assert.match(patch, /^--- a\/c\/T\.sol\n\+\+\+ b\/c\/T\.sol/m);
    assert.match(patch, /^\+  uint256 constant ONE = 10 \*\* 18;$/m);
    assert.match(patch, /^\+    payable\(owner\)\.transfer\(1\);$/m);
    assert.equal(readFileSync(join(root, 'c', 'T.sol'), 'utf8'), SRC, 'the project is not changed');
    // the patch applies with git from the project root
    spawnSync('git', ['init', '-q'], { cwd: root });
    writeFileSync(join(root, 'fixes.patch'), patch);
    const check = spawnSync('git', ['apply', '--check', 'fixes.patch'], { cwd: root, encoding: 'utf8' });
    assert.equal(check.status, 0, check.stderr);
    // verify runs the command on a patched copy
    assert.equal(verify(root, res.changed, 'grep -q "10 \\*\\* 18" c/T.sol').ok, true);
    const bad = verify(root, res.changed, 'grep -q "10 ^ 18" c/T.sol');
    assert.equal(bad.ok, false);
    // a failing model call is a note, not a crash; --max-ai limits the calls
    const broken = await propose(list, root, { complete: async () => { throw new Error('HTTP 429'); } });
    assert.match(broken.notes.find((n) => n.findingId.includes('arbitrary')).why, /Neuro AI call failed: HTTP 429/);
    const capped = await propose(list, root, { complete, maxAi: 0 });
    assert.match(capped.notes[0].why, /--max-ai 0/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('CLI: reads an audit run, writes fixes.patch, FIXES.md and fixes.json, never touches the project', () => {
  const root = project();
  try {
    const out = join(root, 'out'); const raw = join(out, 'raw');
    for (const d of ['slither', 'compile', 'invariants', 'mutation']) mkdirSync(join(raw, d), { recursive: true });
    writeFileSync(join(raw, 'meta.json'), JSON.stringify({ commit: 'abc', tier: 'fast', mode: 'target', target: root, started: '2026-12-18T00:00:00Z' }));
    writeFileSync(join(raw, 'scope.json'), JSON.stringify({ solc: '0.8.26', projects: [{ name: 'c', root: '.', files: ['c/T.sol'], excluded: {}, loc: { 'c/T.sol': 12 } }] }));
    writeFileSync(join(raw, 'compile', 'c.json'), JSON.stringify({ project: 'c', root: '.', contracts: [{ file: 'c/T.sol', name: 'T', runtimeHash: '0x' + 'aa'.repeat(32), artifactMatch: null }] }));
    writeFileSync(join(raw, 'slither', 'c__T.sol.json'), JSON.stringify({ success: true, results: { detectors: [
      { check: 'incorrect-exp', impact: 'High', confidence: 'Medium', description: 'T (c/T.sol#4) uses ^', elements: [{ source_mapping: { filename_relative: 'c/T.sol', lines: [4] } }] },
      { check: 'arbitrary-send-eth', impact: 'High', confidence: 'Medium', description: 'T.g() (c/T.sol#8-11) sends eth', elements: [{ source_mapping: { filename_relative: 'c/T.sol', lines: [10] } }] },
    ] } }));
    writeFileSync(join(raw, 'invariants', 'summary.json'), JSON.stringify({ passed: 0, failed: 0, notRun: 0, suites: [] }));
    writeFileSync(join(raw, 'mutation', 'results.json'), JSON.stringify({ score: null, results: [] }));
    writeFileSync(join(raw, 'tools.tsv'), 'tool\tstatus\tseconds\tversion\tnote\n');
    const r = spawnSync(process.execPath, [join(HERE, '..', 'tools', 'neuro-fix.js'), out, '--target', root, '--verify', 'grep -q "10 \\*\\* 18" c/T.sol'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /1 proposal\(s\), 1 without; .*build\/test passed/);
    assert.match(readFileSync(join(out, 'fixes.patch'), 'utf8'), /^\+  uint256 constant ONE = 10 \*\* 18;$/m);
    const md = readFileSync(join(out, 'FIXES.md'), 'utf8');
    assert.match(md, /Nothing was changed in your code/);
    assert.match(md, /Build and tests on the patched copy: \*\*passed\*\*/);
    assert.match(md, /run with --ai to ask Neuro AI/);
    const j = JSON.parse(readFileSync(join(out, 'fixes.json'), 'utf8'));
    assert.equal(j.proposals[0].source, 'rule'); assert.equal(j.verified.ok, true);
    assert.equal(readFileSync(join(root, 'c', 'T.sol'), 'utf8'), SRC);
    // --ai without a provider is refused before anything is sent
    const noProv = spawnSync(process.execPath, [join(HERE, '..', 'tools', 'neuro-fix.js'), out, '--target', root, '--ai'], { encoding: 'utf8', env: { ...process.env, NEURO_AI_PROVIDER: '' } });
    assert.notEqual(noProv.status, 0); assert.match(noProv.stderr, /NEURO_AI_PROVIDER/);
    assert.ok(existsSync(join(out, 'fixes.patch')));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('FIXES.md: a reason with a backslash or a pipe cannot break out of its table cell', async () => {
  const { toMarkdown } = await import('../tools/neuro-fix.js');
  const md = toMarkdown({ applied: [], notes: [{ findingId: 'x', why: 'a\\| b | c\nd' }] }, []);
  assert.match(md, /^\| `x` \| a\\\\\\\| b \\\| c d \|$/m);
});

test('re-check: positions after edits; resolved, still reported, and a new finding brought by the change', async () => {
  const { recheck, recheckMarkdown } = await import('../tools/neuro-fix.js');
  const { kept } = applyEdits(['a', 'b', 'c', 'd', 'e'], [
    { startLine: 1, endLine: 1, newText: 'A1\nA2\nA3' }, { startLine: 4, endLine: 5, newText: 'DE' },
  ]);
  assert.deepEqual(kept.map((e) => [e.newStart, e.newEnd]), [[1, 3], [6, 6]], 'the second edit moved down by two lines');
  const P = (id, tool, rule, newStart, newEnd, source = 'neuro-ai') => ({ findingId: id, tool, rule, file: 'c/T.sol', newLine: newStart, ranges: [[newStart, newEnd]], source });
  const proposals = [P('p1', 'slither', 'incorrect-exp', 4, 4, 'rule'), P('p2', 'slither', 'arbitrary-send-eth', 10, 11), P('p3', 'slither', 'tx-origin', 20, 20)];
  const after = [
    { tool: 'slither', rule: 'arbitrary-send-eth', severity: 'high', file: 'c/T.sol', line: 11, status: 'open', title: 'still sends' },
    { tool: 'slither', rule: 'reentrancy-eth', severity: 'high', file: 'c/T.sol', line: 20, status: 'open', title: 'new reentrancy' },
    { tool: 'slither', rule: 'naming-convention', severity: 'info', file: 'c/T.sol', line: 4, status: 'open', title: 'style' },
    { tool: 'slither', rule: 'incorrect-exp', severity: 'high', file: 'c/Other.sol', line: 4, status: 'open', title: 'other file' },
  ];
  const rc = recheck(proposals, after);
  assert.deepEqual(rc.resolved.map((x) => x.findingId), ['p1', 'p3']);
  assert.deepEqual(rc.stillThere.map((x) => x.findingId), ['p2']);
  assert.equal(rc.introduced.length, 1, 'info findings and other files do not count');
  assert.match(rc.introduced[0].newFinding, /reentrancy-eth \(high\) at c\/T\.sol:20/);
  const md = recheckMarkdown(rc);
  assert.match(md, /Resolved .*\*\*2\*\*/); assert.match(md, /do not apply those changes as they are/);
});

test('structural rules stay away from code they cannot fix safely', async () => {
  const { structuralFix } = await import('../lib/autofix.js');
  const F2 = (rule, line, tool = 'slither') => ({ id: rule, tool, rule, severity: 'high', file: 'x.sol', line, status: 'open' });
  const lib = ['library L {', '  function f(address t) internal {', '    IERC20(t).transfer(msg.sender, 1);', '  }', '}'];
  assert.equal(structuralFix(F2('unchecked-transfer', 3), lib), null, 'not inside a library');
  const viewFn = ['contract C {', '  function f() external view returns (uint) {', '    return a.b(); ', '  }', '}'];
  assert.equal(structuralFix(F2('reentrancy-eth', 3), viewFn), null, 'no guard on a view function');
  const guarded = ['contract C {', '  address owner;', '  function pay(address payable to) external {', '    require(msg.sender == owner);', '    to.transfer(1);', '  }', '}'];
  assert.equal(structuralFix(F2('arbitrary-send-eth', 5), guarded), null, 'already restricted');
  const used = ['contract C {', '  function f(IERC20 t) external {', '    bool ok = t.transfer(msg.sender, 1);', '  }', '}'];
  assert.equal(structuralFix(F2('unchecked-transfer', 3), used), null, 'the result is used');
  const addr = ['contract C {', '  function f(uint256 a) external pure returns (address) {', '    return address(uint160(a));', '  }', '}'];
  assert.equal(structuralFix(F2('unsafe-casting', 3, 'aderyn'), addr), null, 'uint160 is an address conversion');
  const fromSelf = ['contract C {', '  function f(IERC20 t, uint256 a) external {', '    t.transferFrom(msg.sender, address(this), a);', '  }', '}'];
  assert.equal(structuralFix(F2('arbitrary-send-erc20', 3), fromSelf), null, 'from is already the caller');
});

test('more rounds: a change that does not build is dropped, and Neuro AI is asked again with the error', async () => {
  const root = project();
  try {
    const list = [F('incorrect-exp', 4), F('arbitrary-send-eth', 10)];
    const check = async (changed) => {
      const t = changed.get('c/T.sol') ?? '';
      return /BROKEN/.test(t) ? { ok: false, error: 'Error: undeclared identifier BROKEN' } : { ok: true };
    };
    // the first answer does not build, the second does
    const asked = [];
    const answers = ['    BROKEN;', '    payable(owner).transfer(1);'];
    const complete = async (req) => { asked.push(req.user); return { text: JSON.stringify({ fixable: true, explanation: 'x', startLine: 10, endLine: 10, replacement: answers[asked.length - 1] }) }; };
    const res = await propose(list, root, { complete, check });
    assert.equal(asked.length, 2);
    assert.match(asked[1], /the build failed with this change: Error: undeclared identifier BROKEN/);
    assert.match(asked[1], /<previous>\n {4}BROKEN;\n<\/previous>/);
    assert.equal(res.checked.ok, true);
    assert.deepEqual(res.fixed.map((x) => [x.rule, x.source, x.round ?? 1]), [['incorrect-exp', 'rule', 1], ['arbitrary-send-eth', 'neuro-ai', 2]]);
    assert.doesNotMatch(res.changed.get('c/T.sol'), /BROKEN/);
    // a model that never gets it right: dropped after `rounds` answers, the rule fix stays
    let n = 0;
    const stubborn = async () => { n++; return { text: JSON.stringify({ fixable: true, explanation: 'x', startLine: 10, endLine: 10, replacement: '    BROKEN;' }) }; };
    const res2 = await propose(list, root, { complete: stubborn, check, rounds: 3 });
    assert.equal(n, 3);
    assert.deepEqual(res2.fixed.map((x) => x.rule), ['incorrect-exp']);
    assert.match(res2.notes.find((x) => x.findingId.includes('arbitrary')).why, /did not build, so it was dropped/);
    // rules only: a rule change that breaks the build is dropped, the others stay
    const ruleCheck = async (changed) => (/\*\* 18/.test(changed.get('c/T.sol') ?? '') ? { ok: false, error: 'pretend the build fails' } : { ok: true });
    const res3 = await propose([F('incorrect-exp', 4), F('tx-origin', 9)], root, { check: ruleCheck });
    assert.deepEqual(res3.fixed.map((x) => x.rule), ['tx-origin']);
    assert.match(res3.notes[0].why, /did not build/);
    // an answer that breaks the output rules is asked for again with the reason; "not fixable" is not argued with
    const asked4 = [];
    const sloppy = async (req) => { asked4.push(req.user); return { text: asked4.length === 1 ? 'Sure! Here is the fix…' : JSON.stringify({ fixable: true, explanation: 'x', startLine: 10, endLine: 10, replacement: '    payable(owner).transfer(1);' }) }; };
    const res4 = await propose([F('arbitrary-send-eth', 10)], root, { complete: sloppy });
    assert.equal(asked4.length, 2); assert.match(asked4[1], /could not be used: the answer was not JSON/);
    assert.equal(res4.fixed.length, 1);
    let m = 0;
    await propose([F('arbitrary-send-eth', 10)], root, { complete: async () => { m++; return { text: JSON.stringify({ fixable: false, explanation: 'needs a design decision', startLine: 10, endLine: 10, replacement: '' }) }; } });
    assert.equal(m, 1);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('init-once and permit rules: fire on the Parity / AnySwap shapes, not on code that is already safe', async () => {
  const { structuralFix } = await import('../lib/autofix.js');
  const F2 = (rule, line, tool = 'slither') => ({ id: rule, tool, rule, severity: 'high', file: 'x.sol', line, status: 'open' });
  const open = ['contract W {', '  address public owner;', '  constructor() { initWallet(msg.sender); }', '  function initWallet(address o) public {', '    owner = o;', '  }', '}'];
  const r = structuralFix(F2('unprotected-initializer', 4, 'aderyn'), open);
  assert.match(r.edits[0].newText, /require\(!_neuroInitialized, "already initialized"\); \/\/ added by Neuro fix\n {4}_neuroInitialized = true;/);
  assert.match(r.helpers[0].text, /bool private _neuroInitialized;/);
  const oz = ['contract W {', '  function initialize(address o) public initializer {', '    owner = o;', '  }', '}'];
  assert.equal(structuralFix(F2('unprotected-initializer', 2, 'aderyn'), oz), null, 'OpenZeppelin initializer');
  const flag = ['contract W {', '  bool initialized;', '  function init(address o) external {', '    require(!initialized);', '    initialized = true;', '  }', '}'];
  assert.equal(structuralFix(F2('unprotected-initializer', 3, 'aderyn'), flag), null, 'already once-only');
  const other = ['contract W {', '  function setOwner(address o) public {', '    owner = o;', '  }', '}'];
  assert.equal(structuralFix(F2('unprotected-initializer', 2, 'aderyn'), other), null, 'not an init function');
  const permit = ['contract R {', '  function out(address from, address t, uint256 a) external {', '    IPermit(t).permit(from, address(this), a, 0, 0, 0, 0);', '    IERC20(t).transferFrom(from, address(this), a);', '  }', '}'];
  assert.equal(structuralFix(F2('arbitrary-send-erc20-permit', 4), permit).edits[0].newText, '    IERC20(t).transferFrom(msg.sender, address(this), a);');
});

test('wave-2 rules: checked calls and sends, zero-address checks; not on code that already checks', async () => {
  const { structuralFix } = await import('../lib/autofix.js');
  const F2 = (rule, line) => ({ id: rule, tool: 'slither', rule, severity: 'medium', file: 'x.sol', line, status: 'open' });
  const c = (body) => ['contract C {', '  address owner; address t;', '  function f(address a, address payable to) external {', ...body, '  }', '}'];
  const call = structuralFix(F2('unchecked-lowlevel', 4), c(['    to.call{value: 1}(""); // pay']));
  assert.equal(call.edits[0].newText, '    (bool _neuroOk4, ) = to.call{value: 1}(""); // pay\n    require(_neuroOk4, "call failed"); // added by Neuro fix');
  assert.equal(structuralFix(F2('unchecked-send', 4), c(['    to.send(1);'])).edits[0].newText, '    require(to.send(1), "send failed");');
  assert.equal(structuralFix(F2('unchecked-lowlevel', 4), c(['    (bool ok, ) = to.call{value: 1}("");'])), null, 'the flag is kept');
  assert.equal(structuralFix(F2('unchecked-send', 4), c(['    require(to.send(1));'])), null, 'already required');
  assert.equal(structuralFix(F2('unchecked-lowlevel', 4), c(['    to.call{value: 1}(""); to.call{value: 2}("");'])), null, 'two statements on one line');
  assert.equal(structuralFix(F2('missing-zero-check', 4), c(['    t = a;'])).edits[0].newText, '    require(a != address(0), "zero address"); // added by Neuro fix\n    t = a;');
  assert.equal(structuralFix(F2('missing-zero-check', 5), c(['    require(a != address(0));', '    t = a;'])), null, 'already checked');
  assert.equal(structuralFix(F2('missing-zero-check', 4), c(['    t = owner;'])), null, 'not a parameter');
  const gated = ['contract C {', '  address owner;', '  function kill() external {', '    require(msg.sender == owner);', '    selfdestruct(payable(owner));', '  }', '}'];
  assert.equal(structuralFix(F2('suicidal', 5), gated), null, 'already restricted');
});

test('a finding at the function line (slither style): the statement is found in the body, by the finding text or as the only fit', async () => {
  const root = mkdtempSync(join(tmpdir(), 'neuro-fix-fnline-'));
  try {
    mkdirSync(join(root, 'c'));
    writeFileSync(join(root, 'c', 'T.sol'), ['pragma solidity ^0.8.26;', 'contract T {', '  uint256 constant ONE = 1;',
      '  function f(uint256 a, uint256 b, uint256 c) external pure returns (uint256, uint256) {', '    uint256 x = a / b * c;', '    uint256 y = b / a * c;', '    return (x, y);', '  }',
      '  function g(uint256 a) external pure returns (uint256) {', '    return a / 3 * 7;', '  }', '}', ''].join('\n'));
    const F3 = (line, detail) => ({ id: `slither:divide-before-multiply:c/T.sol:${line}:${detail ?? ''}`, tool: 'slither', rule: 'divide-before-multiply', severity: 'medium', file: 'c/T.sol', line, status: 'open', title: 'divide-before-multiply', detail });
    // the only candidate in g()
    const one = await propose([F3(9)], root);
    assert.equal(one.fixed.length, 1); assert.match(one.changed.get('c/T.sol'), /return a \* 7 \/ 3;/);
    // two candidates in f(): the finding text names one
    const named = await propose([F3(4, 'T.f(uint256,uint256,uint256) performs a multiplication on the result of a division: - y = b / a * c (c/T.sol#6)')], root);
    assert.equal(named.fixed.length, 1); assert.match(named.changed.get('c/T.sol'), /uint256 y = b \* c \/ a;/); assert.match(named.changed.get('c/T.sol'), /uint256 x = a \/ b \* c;/);
    // two candidates and no text: nothing is changed, and the note says why
    const none = await propose([F3(4)], root);
    assert.equal(none.fixed.length, 0); assert.match(none.notes[0].why, /2 statements could be the one meant/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('wave-3 rules: safe approve, explicit zero locals, at-least balance checks, owner withdraw, == for =', async () => {
  const { structuralFix } = await import('../lib/autofix.js');
  const F2 = (rule, line, tool = 'slither') => ({ id: rule, tool, rule, severity: 'medium', file: 'x.sol', line, status: 'open' });
  const c = (body, extra = []) => ['contract C {', '  address owner;', ...extra, '  function f(IERC20 t, address s) external {', ...body, '  }', '}'];
  assert.match(structuralFix(F2('unused-return', 4), c(['    t.approve(s, 1); // go'])).edits[0].newText, /^ {4}_neuroSafeApprove\(address\(t\), s, 1\); \/\/ go$/);
  assert.equal(structuralFix(F2('unused-return', 4), c(['    t.getReserves();'])), null, 'only approve has a mechanical fix');
  assert.equal(structuralFix(F2('unused-return', 4), c(['    bool ok = t.approve(s, 1);'])), null, 'the result is used');
  assert.equal(structuralFix(F2('uninitialized-local', 4), c(['    uint256 n; // count'])).edits[0].newText, '    uint256 n = 0; // count');
  assert.equal(structuralFix(F2('uninitialized-local', 4), c(['    address a;'])).edits[0].newText, '    address a = address(0);');
  assert.equal(structuralFix(F2('uninitialized-local', 4), c(['    Pos memory p;'])), null, 'structs are left alone');
  assert.equal(structuralFix(F2('incorrect-equality', 4), c(['    if (address(this).balance == 5) x();'])).edits[0].newText, '    if (address(this).balance >= 5) x();');
  assert.equal(structuralFix(F2('incorrect-equality', 4), c(['    if (G == t.balanceOf(address(this))) x();'])).edits[0].newText, '    if (G <= t.balanceOf(address(this))) x();');
  assert.equal(structuralFix(F2('incorrect-equality', 4), c(['    if (a == 0) x();'])), null, 'not a balance');
  assert.equal(structuralFix(F2('missing-assignment', 4, 'semgrep'), c(['    owner == s;'])).edits[0].newText, '    owner = s;');
  assert.equal(structuralFix(F2('missing-assignment', 4, 'semgrep'), c(['    require(owner == s);'])), null);
  const locked = ['contract D {', '  address owner;', '  function d() external payable {}', '}'];
  const w = structuralFix(F2('locked-ether', 1), locked);
  assert.equal(w.edits.length, 0); assert.match(w.helpers[0].text, /function neuroWithdrawEther\(address payable to\) external \{\n {8}require\(msg.sender == owner/);
  assert.equal(structuralFix(F2('locked-ether', 1), ['contract D {', '  function d() external payable {}', '}']), null, 'no owner');
  assert.equal(structuralFix(F2('locked-ether', 1), ['contract D {', '  address owner;', '  function d() external payable {}', '  function w() external { payable(owner).transfer(1); }', '}']), null, 'ETH can already leave');
});
