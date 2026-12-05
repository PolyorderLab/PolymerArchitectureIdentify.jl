# PAI · Polymer Architecture Identify

PAI identifies block-copolymer connectivity from a connection table. It generates a readable **CT1** code for an A/B architecture and an **X-only CT1** code for its uncolored skeleton. Both codes apply to connected, acyclic single-chain architectures, including recursively branched trees.

![Color PAI workflow with a nine-block tree annotated alongside its colored and uncolored CT1 names](docs/workflow.svg)

## Install locally

Clone the repository and run the commands below from its root.

```sh
git clone https://github.com/PolyorderLab/PAI.git
cd PAI
python -m pip install .
pai identify examples/branched-ab.json
```

Python 3.10 or later is required. The Python package distribution is `polymerarchitectureidentify`, the import is `pai`, and the executable is `pai`. Runtime dependencies are limited to the Python standard library. The module invocation `python -m pai` provides the same commands as the executable.

### Python CLI

```sh
pai identify examples/linear-ab.json
pai compare examples/linear-ab.json examples/branched-ab.json
pai decode "CT1-(2A)A(B(2A))B(A.B)"
```

`identify` accepts one JSON object or an array of objects. Use `pai identify -` to read JSON from standard input. `compare` returns equality separately for the colored topology and uncolored skeleton.

```json
{
  "id": "linear-ab",
  "nodes": ["left", "junction", "right"],
  "edges": [["left", "junction", "A"], ["junction", "right", "B"]]
}
```

The example yields `CT1-AB` and `CT1-XX`. Alternatively, a `blocks` array may use explicit `u`, `v`, `species` fields or named `ends` and a `segment` field. Identical junction names share a vertex. Each omitted end creates a distinct free end. See [the branched example](examples/branched-ab.json).

```python
from pai import ct1, decode

nodes = [0, 1, 2]
edges = [(0, 1, "A"), (1, 2, "B")]
assert ct1(nodes, edges) == "CT1-AB"
assert ct1(nodes, edges, colored=False) == "CT1-XX"
decoded_nodes, decoded_edges = decode("CT1-AB")
```

### Julia

PAI is also a native Julia package with no external runtime dependencies. Start Julia 1.10 or later with the repository as its active project.

```sh
julia --project=. -e 'using PAI; println(ct1(3, read_edges("1,2,A;2,3,B")))'
```

```julia
using PAI

blocks = [(1, 2, 'A'), (2, 3, 'B')]
ct1(3, blocks)                # CT1-AB
ct1(3, blocks; colored=false) # CT1-XX
```

To use PAI from another Julia project, develop the local checkout with `Pkg.develop(path="/path/to/PAI")`. The Julia API accepts one-based integer endpoints or a vector of explicit endpoint labels with a connection table. JSON loading and decoding are available through the Python CLI.

## Browser tool

The repository includes the browser recognizer under [web/](web/). On the lab site, open **Software → PAI → Online recognition**. Paste one block per row as `u,v,species`, or paste a JSON object with `nodes` and `edges`. The browser calculates the two CT1 codes locally. Its result links open exact matches in the topology atlas.

The result includes an interactive diagram of the submitted graph, including graphs outside the atlas. A pale band marks the spine chosen for the selected CT1 mode. Click a code character, repetition count, or opening parenthesis to highlight the corresponding original blocks. Click an edge to find its letter. Equivalent arms such as the two arms in `2A` share one letter. The drawing retains the input A/B colors when the canonical code uses the global A/B swap.

For fraction validation, supply `length` or `fraction` on every Polymer block, or a fourth column in a connection table (including JSON edges). Each value must be finite and in (0, 1], and their sum must equal 1 within an absolute tolerance of 0.000001. The browser reports totals for A and B. A table with all fractions omitted is accepted for connectivity recognition and marked as lacking fractions.

The browser also accepts Polymer.jl `blocks` records using `segment` and `ends`, a single component object, or a Polyorder `config.json` with one entry at `system.components`. Identical names in `ends` denote the same junction. An unlisted endpoint is a distinct free end. For a blend or a multi-component system, paste the component you want to identify.

TAPD samples can be pasted or opened as their accompanying `.yml` configuration. This reader covers the indentation-based `system.components[].blocks[]` records written by the TAPD generator. It reads `segment` and `ends` for topology. For a binary MATLAB sample, use the accompanying `.yml` file. All examples in the browser use this YAML format.

Polymer endpoint IDs may be integers (as in older `config.yml` files) or names (as in current `config.json` files). The browser includes a real legacy example, run 5922. Integer `1` and the string `"1"` are distinct junction IDs.

On the lab site, enter a database Run ID (for example 5922 or 30238) to identify the configuration stored for that run. This uses the site's read-only `/api/runs/{id}` endpoint and displays the same CT1 codes, fraction check, and interactive topology as pasted input.

## Where CT1 comes from

CT1 takes its main-spine idea from the [caterpillar tree](https://www.sciencedirect.com/science/article/pii/0012365X73900678), whose non-leaf vertices form a path. PAI applies that idea to block graphs by following uninterrupted block sequences between junctions and extending the notation to recursive side arms. A side arm can itself branch, so the same grammar also encodes trees outside the caterpillar class. CT1 is PAI's notation.

1. Validate the input tree and preserve every block boundary, including degree-two junctions.
2. Keep every candidate main chain that passes through the most branch points. A linear chain is encoded end to end.
3. Write the branches recursively. Consecutive letters follow one arm, dots separate parallel arms, and a count compresses identical arms. For example, `B(2A)` is one B block followed by a junction with two A arms.
4. Compare both directions of every candidate main chain. For colored CT1, also compare the global A/B swap. The lexicographically smallest string is canonical.

Equality of complete CT1 strings is the identification rule. The uncolored mode preserves the same connectivity with every block labeled X. Block length and fraction belong to the sample metadata. CT1 identifies topology and has no dependence on simulation output or a reference catalog.

| Architecture | Colored CT1 | Uncolored CT1 |
| --- | --- | --- |
| Linear AB | `CT1-AB` | `CT1-XX` |
| Star with two A arms and one B arm | `CT1-(2A.B)` | `CT1-(3X)` |
| Recursive nine-block tree | `CT1-(2A)A(B(2A))B(A.B)` | `CT1-(2X)X(X(2X))X(2X)` |

In the last example, the main chain passes through three junctions. Its two connecting blocks are A and B. The middle junction has a B arm that splits into two A arms. Compare `(2A)` (two separate A arms) with `(AA)` (a single arm with two consecutive A blocks).

### References for the notation

- Frank Harary and Allen J. Schwenk (1973), “The Number of Caterpillars,” *Discrete Mathematics* 6, 359–365. The caterpillar spine motivates CT1's decomposition into a main chain and side arms. [Article](https://www.sciencedirect.com/science/article/pii/0012365X73900678)
- Anna Lindeberg (2024), “Isomorphism Testing of Rooted Trees in Linear Time.” This gives background on the Aho–Hopcroft–Ullman approach to rooted-tree isomorphism, including the treatment of unordered branches. [arXiv:2401.07636](https://arxiv.org/abs/2401.07636)

PAI defines the CT1 grammar, the choice among spines with the most junctions, the recursive side-arm notation, and the global A/B exchange convention.

## Verification

```sh
python -m unittest discover -s tests
julia --project=. test/runtests.jl
```

The Python and Julia encoders were cross-checked on 11,499 A/B trees with 2–10 blocks covering 434 uncolored skeletons. Both reproduced every colored and uncolored CT1 code. The check included vertex relabeling and global A/B exchange. The examples and tests in this repository are self-contained. The atlas corpus is maintained separately.
