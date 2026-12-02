// Browser test: validators.html "Program" tab on a built dist/ with the site's CSP: the free Oracle steps, the chain's
// numbers read from the node's REST (active, not jailed validators; bonded ZTPHY; your share computed from them), the
// runner + validator command and the proof command, the apply form and the rules links; an unreadable node says so;
// 8 languages follow the guide's own language switch; no wallet call; phone width.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { build } from '../build.mjs';
import { VP } from '../validators-program-i18n.js';
import { NETWORKS } from '../network.js';
import { shareOf } from '../validators-program-core.js';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH || undefined;
const vercel = JSON.parse(readFileSync(join(HERE, 'vercel.json'), 'utf8'));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const Z = 10n ** 18n;
const VALS = [
  { operator_address: 'zetaphyvaloper1a', status: 'BOND_STATUS_BONDED', jailed: false, tokens: String(1000000n * Z) },
  { operator_address: 'zetaphyvaloper1b', status: 'BOND_STATUS_BONDED', jailed: false, tokens: String(90000n * Z) },
  { operator_address: 'zetaphyvaloper1c', status: 'BOND_STATUS_BONDED', jailed: true, tokens: String(5000n * Z) },
];

test('shareOf: your share after adding your stake', () => {
  assert.equal(shareOf(10000, 90000n * Z), '10.00%');
  assert.equal(shareOf(0, 1n * Z), '0.00%');
  assert.equal(shareOf('abc', 1n * Z), '0.00%');
});

test('validators.html#program: free Oracle steps, live numbers, runner, apply; 8 languages; node down', { timeout: 120_000 }, async () => {
  for (const l of Object.keys(VP)) assert.deepEqual(Object.keys(VP[l]).sort(), Object.keys(VP.en).sort(), l);
  assert.equal(Object.keys(VP).length, 8);
  const site = await serve(build(), { headers: { 'Content-Security-Policy': CSP } });
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  const rest = NETWORKS.mainnet.rest;
  try {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const asked = [];
    await ctx.route(`${rest}/**`, (route) => {
      asked.push(route.request().url());
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ validators: VALS }) });
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(() => { window.__calls = []; window.ethereum = { request: async (a) => { window.__calls.push(a); throw new Error('never'); } }; });
    await page.goto(`${site.url}validators.html?lang=en#program`);
    await page.waitForSelector('#p-program:not([hidden])');
    assert.equal(await page.getAttribute('#t-program', 'aria-selected'), 'true');
    assert.equal(await page.textContent('#t-program'), VP.en.tab);
    await page.waitForSelector('#vp-facts:not([hidden])');
    assert.equal(await page.textContent('#vp-vals'), '2', 'active, not jailed');
    assert.equal(await page.textContent('#vp-bonded'), '1,090,000');
    assert.equal(await page.textContent('#vp-share'), shareOf(10000, 1090000n * Z));
    await page.fill('#vp-stake', '1090000');
    assert.equal(await page.textContent('#vp-share'), '50.00%');
    assert.ok(asked.length > 0 && asked.every((u) => u.startsWith(`${rest}/cosmos/staking/v1beta1/validators?`)), 'only the staking validators list');
    assert.match(await page.textContent('#vp-both'), /install\.sh \| sudo MONIKER=my-node bash -s -- runner validator$/);
    assert.match(await page.textContent('#vp-prove'), /validator-program\.js prove zetaphyvaloper1…$/);
    assert.equal(await page.getAttribute('#vp-apply', 'href'), 'https://github.com/pospos191-alt/zetaphy/issues/new?template=validator-program.yml');
    assert.match(await page.getAttribute('#vp-rules', 'href'), /docs\/VALIDATOR-PROGRAM\.md$/);
    assert.equal(await page.locator('#free ol.steps li').count(), 4);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
    for (const l of Object.keys(VP)) {
      await page.selectOption('#lang', l);
      assert.equal(await page.textContent('#t-program'), VP[l].tab, l);
      assert.equal(await page.textContent('[data-p="freeH"]'), VP[l].freeH, l);
    }
    assert.deepEqual(await page.evaluate(() => window.__calls), [], 'no wallet call');
    assert.deepEqual(errors, []);
    await ctx.close();
    // the node does not answer: it says so, no numbers
    const c2 = await browser.newContext();
    await c2.route(`${rest}/**`, (route) => route.fulfill({ status: 502, body: 'bad gateway', headers: { 'access-control-allow-origin': '*' } }));
    const p2 = await c2.newPage();
    await p2.goto(`${site.url}validators.html?lang=en#program`);
    await p2.waitForFunction((txt) => document.getElementById('vp-state').textContent === txt, VP.en.liveErr);
    assert.equal(await p2.isHidden('#vp-facts'), true);
    await c2.close();
  } finally { await browser.close(); site.close(); }
});
