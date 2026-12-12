# SWD Audit — remote MCP server

Free, read-only, no API key. Endpoint (Streamable HTTP): `https://swd-zetaphy.sawasdeecoin.com/api/mcp`

| Tool | What it does |
|---|---|
| `swd_audit_contract` | What a token's or contract's owner can do (mint, freeze, blacklist, pause, fees, upgrade) and a buy/sell simulation, on Solana and 13 other chains |
| `swd_check_transaction` | Scam patterns in a transaction (approvals, drains, risky calls) |
| `swd_token_info` | Basic token facts |
| `swd_swap_quote` | A Solana swap quote (nothing is built or signed) |
| `swd_info` | What SWD is, links, limits |

Results carry an ML-DSA-44 + Ed25519 attestation that can be verified offline. Accuracy benchmark with dataset and code:
https://swd-zetaphy.sawasdeecoin.com/audit/accuracy

Add it to an MCP client:

```json
{ "mcpServers": { "swd-audit": { "type": "http", "url": "https://swd-zetaphy.sawasdeecoin.com/api/mcp" } } }
```

Listed in the MCP Registry as `io.github.pospos191-alt/swd-audit` (`server.json`, published by
`.github/workflows/mcp-registry-swd.yml`). MIT licensed, like the rest of `integrations/`.
