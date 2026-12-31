# PolymerArchitectureIdentify.jl (PAI)

PAI identifies block-copolymer connectivity from a connection table. It generates a readable **CT1** code for an A/B architecture and an **X-only CT1** code for its uncolored skeleton. Both codes apply to connected, acyclic single-chain architectures, including recursively branched trees.

![A nine-block polymer, its numbered tree, recursive arm groups along the selected spine, and the corresponding colored and uncolored CT1 identifiers](docs/workflow.svg)

## Install

PAI is distributed as the native Julia package **`PolymerArchitectureIdentify`** (exporting the short alias `PAI`, with zero external runtime dependencies on Julia 1.10 or later). Install it from Julia's package manager or clone this repository for the CLI, browser tool, and MCP server:

```julia
using Pkg
Pkg.add("PolymerArchitectureIdentify")
# Or directly from GitHub before registration:
# Pkg.add(url="https://github.com/PolyorderLab/PolymerArchitectureIdentify.jl.git")
```

To develop locally or run the `pai` CLI from a checkout:

```sh
git clone https://github.com/PolyorderLab/PolymerArchitectureIdentify.jl.git
cd PolymerArchitectureIdentify.jl
julia -e 'using Pkg; Pkg.develop(path=pwd())'
./bin/pai identify examples/branched-ab.json
```

On Windows PowerShell or Command Prompt, use `.\bin\pai.cmd` (or add `bin/` to `PATH` to invoke `pai` directly). You can also run the CLI script directly via `julia --project=. bin/pai.jl ...`.

### Julia CLI

```sh
pai identify examples/linear-ab.json
pai compare examples/linear-ab.json examples/branched-ab.json
pai decode "(2A)A(B(2A))B(A.B)"
```

`identify` accepts one JSON object or an array of objects. Use `pai identify -` to read JSON from standard input. `compare` returns equality separately for the colored topology and uncolored skeleton.

```json
{
  "id": "linear-ab",
  "nodes": ["left", "junction", "right"],
  "edges": [["left", "junction", "A"], ["junction", "right", "B"]]
}
```

The example yields `AB` and `XX`. Alternatively, a `blocks` array may use explicit `u`, `v`, `species` fields or named `ends` and a `segment` field. Identical junction names share a vertex. Each omitted end creates a distinct free end. See [the branched example](examples/branched-ab.json).

### Julia API

```sh
julia --project=. -e 'using PolymerArchitectureIdentify; println(ct1(3, read_edges("1,2,A;2,3,B")))'
```

```julia
using PolymerArchitectureIdentify
# `PAI` is exported as an alias (`PAI === PolymerArchitectureIdentify`),
# or use `import PolymerArchitectureIdentify as PAI`.

blocks = [(1, 2, 'A'), (2, 3, 'B')]
ct1(3, blocks)                # AB
ct1(3, blocks; colored=false) # XX
decoded_nodes, decoded_edges = decode("AB")
```

To use `PolymerArchitectureIdentify` from another Julia project or your default Julia environment, install it via `Pkg.add("PolymerArchitectureIdentify")` (or develop a local checkout with `Pkg.develop(path="/path/to/PolymerArchitectureIdentify.jl")`). The Julia API accepts one-based integer endpoints, a vector of explicit endpoint labels with a connection table, or block records via `from_blocks` and `identify`.

### Native Polymer.jl chains

If your environment includes Polymer.jl 0.9.1 or a compatible 0.9 release,
loading both packages enables a Julia extension. The core API and CLI still
work without Polymer.jl.

```julia
import Polymer
import PolymerArchitectureIdentify as PAI

sys = Polymer.AB_system()
chain = only(sys.components).molecule
result = PAI.identify(chain)
@assert result["topology_code"] == "AB"
@assert result["skeleton_code"] == "XX"
@assert PAI.ct1(chain) == "AB"
@assert PAI.ct1(chain; colored=false) == "XX"
nodes, edges = PAI.from_blocks(chain.blocks)
@assert PAI.ct1(nodes, edges) == PAI.ct1(chain)
```

Pass one `Polymer.BlockCopolymer` at a time. The result has the same keys
as an unlabeled input record (`id` is `nothing`). The adapter reads species
from `block.segment.label`. Equal `BranchPoint` labels join blocks and each
`FreeEnd` is a distinct tip, even if labels coincide. The connection table
retains block order and endpoint orientation. CT1 ignores block fractions
and names. Colored identification requires A/B species. The existing
connected-tree checks and canonical codes are unchanged.

## Browser tool

The repository includes the browser recognizer under [web/](web/). On the lab site, open **Software → PAI → Online recognition**. Paste one block per row as `u,v,species`, or paste a JSON object with `nodes` and `edges`. The browser calculates the two CT1 codes locally. Its result links open exact matches in the topology atlas.

The result includes an interactive diagram of the submitted graph, including graphs outside the atlas. A pale band marks the spine chosen for the selected CT1 mode. Click a code character, repetition count, or opening parenthesis to highlight the corresponding original blocks. Click an edge to find its letter. Equivalent arms such as the two arms in `2A` share one letter. The drawing retains the input A/B colors when the canonical code uses the global A/B swap.

For fraction validation, supply `length` or `fraction` on every Polymer block, or a fourth column in a connection table (including JSON edges). Each value must be finite and in (0, 1], and their sum must equal 1 within an absolute tolerance of 0.000001. The browser reports totals for A and B. A table with all fractions omitted is accepted for connectivity recognition and marked as lacking fractions.

The browser also accepts Polymer.jl `blocks` records using `segment` and `ends`, a single component object, or a Polyorder `config.json` with one entry at `system.components`. Identical names in `ends` denote the same junction. An unlisted endpoint is a distinct free end. For a blend or a multi-component system, paste the component you want to identify.

TAPD samples can be pasted or opened as their accompanying `.yml` configuration. This reader covers the indentation-based `system.components[].blocks[]` records written by the TAPD generator. It reads `segment` and `ends` for topology. For a binary MATLAB sample, use the accompanying `.yml` file. All examples in the browser use this YAML format.

Polymer endpoint IDs may be integers (as in older `config.yml` files) or names (as in current `config.json` files). The browser includes a real legacy example, run 5922. Integer `1` and the string `"1"` are distinct junction IDs.

On the lab site, enter a database Run ID (for example 5922 or 30238) to identify the configuration stored for that run. This uses the site's read-only `/api/runs/{id}` endpoint and displays the same CT1 codes, fraction check, and interactive topology as pasted input.

## MCP server and Agent skill

PAI ships a zero-dependency **Model Context Protocol (MCP)** server under [mcp/](mcp/) and a companion Agent skill at [skills/pai/SKILL.md](skills/pai/SKILL.md) (Node.js 20 or later; no external npm packages or Julia installation required). It exposes four read-only tools (`pai_identify`, `pai_compare`, `pai_decode`, `pai_batch_identify`), two resources (`pai://ct1-spec`, `pai://examples`), and one prompt template (`identify-polymer-architecture`).

```sh
# Local stdio transport (Orca / Antigravity / Claude Desktop / Cursor / Codex)
node mcp/server.mjs

# Streamable HTTP transport (shared lab / remote clients)
node mcp/server.mjs --http --host 127.0.0.1 --port 3100
```

Set `POLYORDER_API_BASE` to enable optional `run_id` lookups against a Polyorder workbench `/api/runs/{id}` endpoint. See [mcp/README.md](mcp/README.md) for client configuration snippets.

## Where CT1 comes from

CT1 takes its main-spine idea from the [caterpillar tree](https://www.sciencedirect.com/science/article/pii/0012365X73900678), whose non-leaf vertices form a path. PAI applies that idea to block graphs by following uninterrupted block sequences between junctions and extending the notation to recursive side arms. A side arm can itself branch, so the same grammar also encodes trees outside the caterpillar class. CT1 is PAI's notation.

1. Validate the input tree and preserve every block boundary, including degree-two junctions.
2. Keep every candidate main chain that passes through the most branch points. A linear chain is encoded end to end.
3. Write the branches recursively. Consecutive letters follow one arm, dots separate parallel arms, and a count compresses identical arms. For example, `B(2A)` is one B block followed by a junction with two A arms.
4. Compare both directions of every candidate main chain. For colored CT1, also compare the global A/B swap. The lexicographically smallest string is canonical.

Equality of complete CT1 strings is the identification rule. The uncolored mode preserves the same connectivity with every block labeled X. Block length and fraction belong to the sample metadata. CT1 identifies topology and has no dependence on simulation output or a reference catalog.

| Architecture | Colored CT1 | Uncolored CT1 |
| --- | --- | --- |
| Linear AB | `AB` | `XX` |
| Star with two A arms and one B arm | `(2A.B)` | `(3X)` |
| Recursive nine-block tree | `(2A)A(B(2A))B(A.B)` | `(2X)X(X(2X))X(2X)` |

In the last example, the main chain passes through three junctions. Its two connecting blocks are A and B. The middle junction has a B arm that splits into two A arms. Compare `(2A)` (two separate A arms) with `(AA)` (a single arm with two consecutive A blocks).

### References for the notation

- Frank Harary and Allen J. Schwenk (1973), “The Number of Caterpillars,” *Discrete Mathematics* 6, 359–365. The caterpillar spine motivates CT1's decomposition into a main chain and side arms. [Article](https://www.sciencedirect.com/science/article/pii/0012365X73900678)
- Anna Lindeberg (2024), “Isomorphism Testing of Rooted Trees in Linear Time.” This gives background on the Aho–Hopcroft–Ullman approach to rooted-tree isomorphism, including the treatment of unordered branches. [arXiv:2401.07636](https://arxiv.org/abs/2401.07636)

PAI defines the CT1 grammar, the choice among spines with the most junctions, the recursive side-arm notation, and the global A/B exchange convention.

## Architecture atlas and graph exports

~~~julia
using PolymerArchitectureIdentify
rows = enumerate_atlas()                 # also accepts 5 or 3:6
@assert length(rows) == 11499
@assert length(unique(r.skeleton for r in rows)) == 434
nodes, edges = decode("(2A.B)")
@assert topology_class(edges) == :star
g = gnn_tensors(edges; fractions=[0.2, 0.3, 0.5])
system = polyorder_config(edges; chiN=20.0, fractions=[0.2, 0.3, 0.5])
write_polyorder("system.json", edges; chiN=20.0, fractions=[0.2, 0.3, 0.5])
~~~

Run `julia --project=. examples/atlas.jl > atlas.tsv` for the catalog.
Codes omit the legacy `CT1-` prefix. The generator adds one leaf at a time,
deduplicating by uncolored CT1 at each size. Every tree has a leaf, so this
covers all unrooted tree shapes. Colorings require both A and B and a species
change at each degree-two vertex. Isomorphic colorings and global A/B swaps
share a code. These restrictions apply to enumeration only.

| Blocks | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Skeletons | 1 | 2 | 3 | 6 | 11 | 23 | 47 | 106 | 235 |
| Colored | 1 | 2 | 6 | 18 | 56 | 186 | 634 | 2272 | 8324 |

Classification suppresses degree-two sites temporarily. Zero, one and two
junctions give `:linear`, `:star` and `:branch`. A path of at least three
trivalent junctions gives `:comb`. The atlas recognizes `:dendrimer` by
uniform degree within each shell of a single center or by the pruned radial
criteria in [Atlas.jl](src/Atlas.jl). Other shapes retain `:unassigned`
(4,512 colored entries). These are atlas conventions.

Both exporters accept `Vector{Edge}` with consecutive one-based site IDs
and A/B labels. Fractions default to equal block lengths and follow input
edge order. Decoding gives a representative and cannot recover original
species orientation, site IDs or fractions. Use original edges when these matter.

* `gnn_tensors` returns Julia arrays. `x` is the Float32 node degree column,
  `edge_index` is a 2 by 2M Int64 matrix (zero-based by default, use
  `index_base=1` for Julia indexing), and `edge_attr` is a 2M by 3 Float32
  matrix with A indicator, B indicator and fraction. Reverse edges follow
  the M input edges in the same order.
* `polyorder_config` returns a single-component A/B system dictionary.
  `write_polyorder` writes JSON for Polyorder's Polymer.jl dependency.
  With Polymer.jl 0.9.1, run
  `using Polymer; Polymer.PolymerSystem(Polymer.load_config("system.json"))`.
  Defaults use unit segment lengths, component length and volume fraction.
  Solver, grid and cell settings are separate.

See [CONTRIBUTING.md](CONTRIBUTING.md) for support and development.

## Verification

```sh
julia --project=. test/runtests.jl
node web/test.mjs
node web/test-topology-view.mjs
node web/test-run-lookup.mjs
node mcp/test-mcp.mjs
```

The Julia encoder was cross-checked on 11,499 A/B trees with 2–10 blocks covering 434 uncolored skeletons, reproducing every colored and uncolored CT1 code under vertex relabeling and global A/B exchange. The examples and tests in this repository are self-contained. The generator reproduces the catalog without the separate validation corpus.
