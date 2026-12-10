#!/usr/bin/env node
// Secret scan (docs/SECRETS.md): fails when a tracked file looks like it holds a private key, seed phrase, keystore,
// API token or password. Free, no network, runs in CI on every push and pull request (security.yml) and locally:
//   node .github/scripts/secret-scan.mjs            every tracked file
//   node .github/scripts/secret-scan.mjs --staged   only what `git commit` would add (use as a pre-commit check)
// A reviewed false positive goes into .github/secret-scan-allow.txt as "<sha256 of the matched text>  <file>  <why>"
// (the script prints the hash); never put a real secret there. Seed phrases are checked against the BIP-39 English
// list from ethers when zetaphy-network/node_modules is installed (CI installs it), else that check is skipped.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
process.chdir(ROOT);
const staged = process.argv.includes('--staged');
const files = execFileSync('git', staged ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'] : ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0').filter(Boolean);
const sha = (s) => createHash('sha256').update(s).digest('hex');
const allowFile = '.github/secret-scan-allow.txt';
const allow = new Set(existsSync(allowFile) ? readFileSync(allowFile, 'utf8').split('\n').map((l) => l.trim().split(/\s+/)[0]).filter((h) => /^[0-9a-f]{64}$/.test(h)) : []);

// Well-known PUBLIC development keys (Hardhat / Anvil / Ganache accounts, the secp256k1 generator's "1"): they hold
// nothing on any real chain, every tutorial prints them.
const PUBLIC_DEV_KEYS = new Set([
  'ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80', '59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  '5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a', '7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6',
  '47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a', '8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba',
  '92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e', '4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356',
  'dbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97', '2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6',
  '0000000000000000000000000000000000000000000000000000000000000001',
]);

const RULES = [
  { id: 'pem-private-key', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----/g },
  { id: 'encrypted-keystore', re: /"ciphertext"\s*:\s*"[0-9a-f]{32,}"[\s\S]{0,400}?"kdf"|"kdf"[\s\S]{0,400}?"ciphertext"\s*:\s*"[0-9a-f]{32,}"/g },
  { id: 'github-token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/g },
  { id: 'aws-access-key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { id: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { id: 'slack-token', re: /\bxox[abprs]-[0-9A-Za-z-]{10,}\b/g },
  { id: 'slack-webhook', re: /hooks\.slack\.com\/services\/T[0-9A-Z]+\/B[0-9A-Z]+\/[0-9A-Za-z]{20,}/g },
  { id: 'discord-webhook', re: /discord(?:app)?\.com\/api\/webhooks\/\d+\/[0-9A-Za-z_-]{40,}/g },
  { id: 'telegram-bot-token', re: /\b\d{8,10}:AA[0-9A-Za-z_-]{33}\b/g },
  { id: 'openai-anthropic-key', re: /\bsk-(?:ant-[A-Za-z0-9_-]{40,}|proj-[A-Za-z0-9_-]{40,}|[A-Za-z0-9]{48})\b/g },
  { id: 'stripe-secret', re: /\b(?:sk|rk)_live_[0-9A-Za-z]{20,}\b/g },
  { id: 'url-with-password', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@'"`]+:([^\s:/@'"`]{6,})@[^\s'"`]+/g, group: 1 },
  // a 32-byte hex value assigned to a name that says it is secret (PRIVATE_KEY=…, "mnemonic": …, secretKey: '0x…')
  { id: 'named-private-key', re: /(?:priv(?:ate)?[_-]?key|secret[_-]?key|signer[_-]?key|deployer[_-]?key|seed|secret|passphrase|password)["']?\s*[:=]\s*["'`]?(?:0x)?([0-9a-fA-F]{64})\b/gi, group: 1 },
  { id: 'named-password', re: /\b(?:password|passphrase|passwd|api[_-]?key|auth[_-]?token|access[_-]?token|client[_-]?secret)["']?\s*[:=]\s*["'`]([^"'`\s$]{12,})["'`]/gi, group: 1 },
];
// placeholders and references, not values
const PLACEHOLDER = /^(?:\$\{?|process\.env|env\.|secrets\.|<|\*+$|x+$|your|changeme|example|dummy|test|fake|placeholder|redacted|\.\.\.|…)/i;
const KEY_FILE = /(^|\/)(id_rsa|id_ed25519|id_ecdsa|[^/]*\.(?:key|seed|p12|pfx)|[^/]*private[^/]*\.pem|keystore[^/]*\.json|\.env(?:\.[a-z0-9]+)?)$/i;
const KEY_FILE_OK = /\.(?:example|sample|template)(?:\.[a-z]+)?$|\.env\.example$/i;

let words = null;
const HERE = new URL('../../', import.meta.url).pathname; // this repository, also when scanning another checkout
for (const p of ['zetaphy-network', 'zetaphy-neuro', 'zetaphy-hub'].flatMap((d) => [`${ROOT}/${d}`, `${HERE}${d}`])) {
  try { const { wordlists } = createRequire(`${p}/package.json`)('ethers'); const en = wordlists.en; words = new Set(Array.from({ length: 2048 }, (_, i) => en.getWord(i))); break; } catch { /* not installed */ }
}

const out = [];
const hit = (file, line, rule, text) => {
  const h = sha(text);
  if (allow.has(h)) return;
  out.push({ file, line, rule, h, shown: text.length > 12 ? `${text.slice(0, 4)}…${text.slice(-4)}` : '…' });
};
for (const f of files) {
  if (KEY_FILE.test(f) && !KEY_FILE_OK.test(f)) hit(f, 0, 'secret-file-name', f);
  if (/(^|\/)node_modules\//.test(f) || !existsSync(f)) continue;
  const st = statSync(f);
  if (!st.isFile() || st.size > 3_000_000) continue;
  const buf = readFileSync(f);
  if (buf.subarray(0, 8000).includes(0)) continue; // binary
  const text = buf.toString('utf8');
  const lineOf = (i) => text.slice(0, i).split('\n').length;
  for (const r of RULES) {
    for (const m of text.matchAll(r.re)) {
      const v = r.group ? m[r.group] : m[0];
      if (!v || PLACEHOLDER.test(v)) continue;
      if (r.id === 'named-private-key' && PUBLIC_DEV_KEYS.has(v.toLowerCase())) continue;
      if (r.id === 'named-password' && /^[A-Z0-9_]+$/.test(v)) continue; // an env-var name, not a value
      hit(f, lineOf(m.index), r.id, v);
    }
  }
  if (words) { // 12 or 24 BIP-39 words in a row: a seed phrase
    for (const m of text.matchAll(/\b(?:[a-z]{3,8}[ \t]+){11,23}[a-z]{3,8}\b/g)) {
      const ws = m[0].split(/[ \t]+/);
      for (const n of [24, 12]) {
        for (let i = 0; i + n <= ws.length; i++) {
          const run = ws.slice(i, i + n);
          if (run.every((w) => words.has(w)) && new Set(run).size >= n / 2) { hit(f, lineOf(m.index), `seed-phrase-${n}`, run.join(' ')); i = ws.length; }
        }
      }
    }
  }
}
// "test test … junk" and "abandon … about" are the public development mnemonics
const filtered = out.filter((x) => !(x.rule.startsWith('seed-phrase') && ['test test test test test test test test test test test junk', 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'].some((p) => sha(p) === x.h)));
if (!words) console.log('note: BIP-39 word list not found (npm ci in zetaphy-network); seed-phrase check skipped');
if (!filtered.length) { console.log(`secret scan: ${files.length} file(s), nothing found`); process.exit(0); }
for (const x of filtered) console.log(`::error file=${x.file},line=${x.line}::possible secret (${x.rule}) ${x.shown}  sha256 ${x.h}`);
console.log(`\nsecret scan: ${filtered.length} finding(s). If one is real: remove it, ROTATE the key (it is in git history and maybe already copied), never just delete the line.\nIf one is a reviewed false positive: add "<sha256>  <file>  <why>" to ${allowFile}.`);
process.exit(1);
