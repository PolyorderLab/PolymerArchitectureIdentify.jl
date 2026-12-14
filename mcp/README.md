# PolymerArchitectureIdentify.jl (PAI) MCP Server

Zero-dependency **Model Context Protocol (MCP)** server for **PAI (Polymer Architecture Identify)**, built directly on top of the repository's verified CT1 engine ([`web/ct1.mjs`](../web/ct1.mjs)) with a faithful JavaScript port of `PAI.CT1.decode` ([`src/CT1.jl`](../src/CT1.jl)).

- **Runtime requirement**: Node.js `>= 20` (zero external npm dependencies, no Julia installation required).
- **Transports**:
  - `stdio` (default) — for Orca / Antigravity, Claude Desktop, Cursor, Codex, VS Code, and local agent pipelines.
  - `Streamable HTTP` (`--http`) — for shared lab servers and remote / web chat clients (`POST /mcp`, `DELETE /mcp`, `GET /health`).

## Capabilities

| Kind | Name / URI | Description |
| --- | --- | --- |
| Tool | `pai_identify` | Identify a connection table, JSON, Polymer.jl `blocks`, Polyorder `config.json`, TAPD `.yml`, or database `run_id` into colored & uncolored CT1 + fraction validation |
| Tool | `pai_compare` | Compare two architectures for colored topology and uncolored skeleton equivalence |
| Tool | `pai_decode` | Decode any colored (`A`/`B`) or uncolored (`X`) CT1 string into `nodes` and `edges` with canonicality check |
| Tool | `pai_batch_identify` | Identify and deduplicate up to 200 architectures in one call with frequency summary |
| Resource | `pai://ct1-spec` | Authoritative CT1 grammar, supported formats, and caveats |
| Resource | `pai://examples` | Verified example architectures (linear, star, 9-block recursive tree, legacy TAPD YAML run 5922) |
| Prompt | `identify-polymer-architecture` | Reusable prompt template for general chat clients |

## Environment Variables (Optional)

| Variable | Purpose |
| --- | --- |
| `POLYORDER_API_BASE` | Base URL of a Polyorder workbench exposing read-only `/api/runs/{id}` (enables `run_id` lookup in `pai_identify`) |
| `POLYORDER_ATLAS_BASE` | Base URL for topology atlas links returned in `atlas_urls` (defaults to `POLYORDER_API_BASE`, or relative `/atlas/topology/` if unset) |

## Quick Verification

```sh
node mcp/test-mcp.mjs
```

To also verify live database lookup (`run_id=5922`) against a running Polyorder workbench:

```sh
POLYORDER_API_BASE=http://<workbench-host>:8768 node mcp/test-mcp.mjs --live-db
```

## Client Configuration Examples

### 1. Local `stdio` (Orca / Antigravity / Claude Desktop / Cursor)

```json
{
  "mcpServers": {
    "pai": {
      "command": "node",
      "args": ["/absolute/path/to/PolymerArchitectureIdentify.jl/mcp/server.mjs"],
      "env": {
        "POLYORDER_API_BASE": "http://<workbench-host>:8768"
      }
    }
  }
}
```

### 2. Local `stdio` (Codex CLI `~/.codex/config.toml`)

```toml
[mcp_servers.pai]
command = "node"
args = ["/absolute/path/to/PolymerArchitectureIdentify.jl/mcp/server.mjs"]

[mcp_servers.pai.env]
POLYORDER_API_BASE = "http://<workbench-host>:8768"
```

### 3. Shared Lab Server (Streamable HTTP)

Start the server on a host:

```sh
POLYORDER_API_BASE=http://127.0.0.1:8768 \
  node mcp/server.mjs --http --host 127.0.0.1 --port 3100
```

Reverse-proxy `/mcp` (for example at `http://<workbench-host>:8768/mcp/pai`), then clients connect with zero local installation:

```json
{
  "mcpServers": {
    "pai": {
      "url": "http://<workbench-host>:8768/mcp/pai"
    }
  }
}
```

## Companion Agent Skill

Pair this MCP server with [`skills/pai/SKILL.md`](../skills/pai/SKILL.md) so agents follow CT1 interpretation rules (`(2A)` vs `(AA)`, global A/B swap reporting, multi-component blend handling, and fraction validation).
