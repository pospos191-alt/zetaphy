// scan.html: the free bug and vulnerability scan for any repository (docs/future/audit-as-a-service.md section 6).
// The scan itself runs in the visitor's own GitHub Actions (.github/actions/zetaphy-audit): the tools (Slither,
// Aderyn, Semgrep, OSV) cannot run in a browser, and no server of ours receives anyone's code. This page gives the
// workflow file to copy, pinned to a full commit, and says what comes out and what it does not mean.
// Texts in 8 languages (scan-i18n.js). Everything is set with textContent; stored: only the chosen language.
import { SCAN } from './scan-i18n.js';

/** The commit of pospos191-alt/zetaphy the workflow pins (a full sha, never a branch). */
export const ACTION_SHA = '9d3295e596c46d7154e62411d842d56a56af9e0f';
const CHECKOUT = 'actions/checkout@08c6903cd8c0fde910a37f88322edcfb5dd907a8 # v5.0.0';
const DOC = 'https://github.com/pospos191-alt/zetaphy/blob/main/docs/future/audit-as-a-service';

/** The workflow file for the visitor's repository; comments in their language (plain ASCII-safe YAML otherwise). */
export function workflowYaml(c) {
  return [
    `# .github/workflows/zetaphy-audit.yml — ${c.yComment}`,
    'name: zetaphy-audit',
    'on:',
    '  pull_request:',
    '  push:',
    '    branches: [main]',
    '  workflow_dispatch:',
    'permissions: {}',
    'jobs:',
    '  audit:',
    '    runs-on: ubuntu-24.04',
    '    permissions: { contents: read, security-events: write }',
    '    steps:',
    `      - uses: ${CHECKOUT}`,
    '        with: { persist-credentials: false }',
    `      - uses: pospos191-alt/zetaphy/.github/actions/zetaphy-audit@${ACTION_SHA}`,
    '        with:',
    `          path: .            # ${c.yPath}`,
    `          tier: fast         # ${c.yTier}`,
    `          fail-on: high      # ${c.yFail}`,
    `          neuro-fix: rules   # ${c.yFix}`,
    '',
  ].join('\n');
}

const LANGS = Object.keys(SCAN);
const LANG_KEY = 'zetaphy-hub:lang';
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } },
};
function startLang() {
  const q = new URLSearchParams(location.search).get('lang');
  if (LANGS.includes(q)) return q;
  const s = store.get(LANG_KEY);
  if (LANGS.includes(s)) return s;
  const n = (navigator.language || 'en').slice(0, 2).toLowerCase();
  return LANGS.includes(n) ? n : 'en';
}
let L = typeof location === 'undefined' ? 'en' : startLang();
const T = () => ({ ...SCAN.en, ...SCAN[L] });

function render() {
  const c = T();
  document.documentElement.lang = L;
  $('lang').value = L;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = c[el.dataset.t] ?? '';
  document.title = c.title;
  $('yaml').textContent = workflowYaml(c);
  $('pin').textContent = ACTION_SHA;
  $('docLink').href = `${DOC}${L === 'th' ? '.th' : ''}.md`;
  $('copied').textContent = '';
}

async function copy() {
  const text = $('yaml').textContent;
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch { /* no clipboard permission */ }
  if (!ok) {
    const r = document.createRange();
    r.selectNodeContents($('yaml'));
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    try { ok = document.execCommand('copy'); } catch { ok = false; }
  }
  $('copied').textContent = ok ? T().copied : T().copyFail;
}

if (typeof document !== 'undefined' && $('lang')) {
  $('lang').addEventListener('change', () => { L = LANGS.includes($('lang').value) ? $('lang').value : 'en'; store.set(LANG_KEY, L); render(); });
  $('copy').addEventListener('click', copy);
  render();
}
