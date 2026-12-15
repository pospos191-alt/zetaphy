// scripts/immune-feed.js against a local JSON-RPC: on ZETAPHY mainnet (3659) it reads the mainnet registry from
// zetaphy-chain/hyperlane/immune-network.json (`mainnet.registry`) and labels the feed 3659; another chain is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Interface } from 'ethers';
import { REGISTRY_ABI } from '../src/immune/feed.js';

const RI = new Interface(REGISTRY_ABI);
const CFG = JSON.parse(readFileSync(new URL('../../zetaphy-chain/hyperlane/immune-network.json', import.meta.url), 'utf8'));

function node(chainId, asked) {
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const one = (m) => {
        if (m.method === 'eth_chainId') return { jsonrpc: '2.0', id: m.id, result: '0x' + chainId.toString(16) };
        const { to, data } = m.params[0];
        asked.push(to.toLowerCase());
        const fn = RI.parseTransaction({ data }).name;
        return { jsonrpc: '2.0', id: m.id, result: fn === 'historyCount' ? RI.encodeFunctionResult(fn, [0]) : '0x' };
      };
      const msg = JSON.parse(body);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(Array.isArray(msg) ? msg.map(one) : one(msg)));
    });
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv)));
}
const run = (url, out) => new Promise((ok) => execFile(process.execPath, [new URL('../scripts/immune-feed.js', import.meta.url).pathname, '--rpc', url, '--out', out],
  { env: { ...process.env, IMMUNE_FEED_PQ_SEED: '' } }, (err, stdout, stderr) => ok({ code: err ? err.code : 0, stdout, stderr })));

test('immune-feed: on mainnet (3659) it reads the mainnet registry and labels the feed 3659', async () => {
  assert.match(CFG.mainnet.registry, /^0x[0-9a-fA-F]{40}$/);
  const asked = [];
  const srv = await node(3659, asked);
  try {
    const out = mkdtempSync(join(tmpdir(), 'feed-'));
    const r = await run(`http://127.0.0.1:${srv.address().port}`, out);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /registry live/);
    assert.deepEqual([...new Set(asked)], [CFG.mainnet.registry.toLowerCase()], 'only the mainnet registry was read');
    const feed = JSON.parse(readFileSync(join(out, 'feed.json'), 'utf8'));
    assert.equal(feed.source.chainId, 3659);
    assert.equal(feed.source.registry, CFG.mainnet.registry);
    assert.doesNotMatch(readFileSync(join(out, 'rss.xml'), 'utf8'), /testnet/i);
  } finally { srv.close(); }
});

test('immune-feed: an RPC of another chain is refused, nothing read', async () => {
  const asked = [];
  const srv = await node(1, asked);
  try {
    const r = await run(`http://127.0.0.1:${srv.address().port}`, mkdtempSync(join(tmpdir(), 'feed-')));
    assert.notEqual(r.code, 0);
    assert.match(r.stderr, /chain 1, not ZETAPHY mainnet \(3659\)/);
    assert.deepEqual(asked, []);
  } finally { srv.close(); }
});
