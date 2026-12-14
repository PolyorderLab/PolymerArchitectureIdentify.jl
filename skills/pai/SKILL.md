---
name: pai
description: Identify, compare, decode, and batch-classify A/B block copolymer architectures using PolymerArchitectureIdentify.jl (PAI, CT1 colored topology and X-only skeleton notation). Use when working with polymer connection tables, Polymer.jl blocks, Polyorder config.json, TAPD config.yml, CT1 codes, or lab database Run IDs.
---

# PolymerArchitectureIdentify.jl (PAI) · Polymer Architecture Identify Skill

Use this skill whenever the user needs canonical identification, equivalence comparison, decoding, or batch deduplication of connected, acyclic single-chain A/B block copolymer architectures.

## Execution Order & Discovery

1. **Use `pai-mcp` tools first (when connected)**:
   - `pai_identify`: Identify one architecture (connection table, `nodes/edges` JSON, `blocks`, Polyorder `config.json`, TAPD `.yml`, or database `run_id`).
   - `pai_compare`: Check colored topology and uncolored skeleton equivalence of two architectures.
   - `pai_decode`: Convert a CT1 string such as `(2A)A(B(2A))B(A.B)` back into explicit `nodes` and `edges` and check whether it is canonical.
   - `pai_batch_identify`: Classify and deduplicate up to 200 architectures in one call.
   - Read `pai://ct1-spec` or `pai://examples` when explaining CT1 syntax or verifying edge cases.

2. **Check for an existing local PAI installation (when MCP is not connected)**:
   - **PAI on `PATH`**: `pai identify <file.json>` / `pai compare <a.json> <b.json>` / `pai decode "<CT1>"`
   - **Local repository checkout** (containing `bin/pai.jl` or `mcp/pai-core.mjs`):
     - Julia CLI: `julia --project=. bin/pai.jl identify <file.json>` (or `.\bin\pai.cmd` on Windows, `./bin/pai` on Linux/macOS)
     - Node.js (no Julia needed): `node mcp/server.mjs` or import `identifyArchitecture` / `decodeCT1` from `mcp/pai-core.mjs`
   - **Installed Julia package** (`PolymerArchitectureIdentify`, which also exports the `PAI` alias):
     ```julia
     using PolymerArchitectureIdentify  # exports `PAI === PolymerArchitectureIdentify`
     ct1(3, [(1, 2, 'A'), (2, 3, 'B')])                # "AB"
     ct1(3, [(1, 2, 'A'), (2, 3, 'B')]; colored=false) # "XX"
     decode("(2A)A(B(2A))B(A.B)")
     ```

3. **If neither MCP nor local files (`bin/pai.jl` / `src/PolymerArchitectureIdentify.jl`) exist — where to get PolymerArchitectureIdentify.jl**:
   PAI is published as the zero-dependency Julia 1.10+ package **`PolymerArchitectureIdentify.jl`** (module `PolymerArchitectureIdentify`, alias `PAI`) and also ships a zero-dependency Node.js 20+ JS/MCP engine at **`https://github.com/PolyorderLab/PolymerArchitectureIdentify.jl.git`**.
   - **Option A — Install in Julia**:
     ```sh
     julia -e 'using Pkg; Pkg.add("PolymerArchitectureIdentify")'
     # Or directly from GitHub:
     julia -e 'using Pkg; Pkg.add(url="https://github.com/PolyorderLab/PolymerArchitectureIdentify.jl.git")'
     ```
   - **Option B — Clone the repository** (gives you `bin/pai.jl`, `bin/pai`, `mcp/server.mjs`, and `web/ct1.mjs`):
     ```sh
     git clone https://github.com/PolyorderLab/PolymerArchitectureIdentify.jl.git
     cd PolymerArchitectureIdentify.jl
     # Run with Julia (>= 1.10):
     julia --project=. bin/pai.jl identify examples/branched-ab.json
     # Or register in your default Julia environment:
     julia -e 'using Pkg; Pkg.develop(path=pwd())'
     # Or run as a local stdio MCP server with Node.js (>= 20, no Julia needed):
     node mcp/server.mjs
     ```
   - **Option C — Connect a hosted `pai-mcp` endpoint**: If your team hosts a Streamable HTTP `pai-mcp` server, configure its `/mcp` URL in the client's MCP settings instead of installing locally.
   - If the environment has neither network access nor any local PAI installation, stop and ask the user for the local path to PAI or a hosted `pai-mcp` URL — **do not** fabricate CT1 strings by hand.

## Scientific & Formatting Guardrails (Do Not Skip)
- **Never hand-compute CT1 by eye**: Always run `pai_identify` / `pai_decode` (via MCP, Julia, or Node) to guarantee canonical spine selection, lexicographic ordering, and global A/B exchange symmetry.
- **Distinguish `(2A)` vs `(AA)`**:
  - `(2A)` = two separate parallel A arms attached to the same junction.
  - `(AA)` = one arm made of two consecutive A blocks separated by a degree-2 junction.
- **Global A/B swap vs original fractions**:
  - Colored CT1 is invariant under global `A <-> B` exchange.
  - When `ab_swapped_for_canonical` is `true`, tell the user clearly that the canonical string swapped A/B labels, while `fractions.A` and `fractions.B` still reflect the original input species.
- **Multi-component blends**:
  - PAI identifies one connected single-chain molecule at a time. For a blend (`system.components` with length > 1), split and identify each component separately (or pass each component to `pai_batch_identify`).
- **Fraction validation**:
  - Either provide `length`/`fraction` on every block (finite in `(0, 1]`, summing to `1 ± 1e-6`) or omit fractions on all blocks. Partial fractions are rejected.
- **Endpoint ID typing**:
  - In Polymer JSON/YAML records, integer `1` and string `"1"` denote distinct junctions. Preserve original types when forwarding configs.

## Reporting Format
When presenting identification results to a user, include:
1. Colored CT1 (`topology_code`) and uncolored skeleton (`skeleton_code`)
2. Block count, junction count, and whether global A/B swap occurred
3. Fraction summary (if provided) and provenance (`run_id` / `pai_version`)
