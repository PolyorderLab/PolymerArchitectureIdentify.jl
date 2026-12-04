# PAI · Polymer Architecture Identify

PAI identifies block-copolymer connectivity from a connection table. It generates a readable **CT1** code for an A/B architecture and an **X-only CT1** code for its uncolored skeleton. Both codes apply to connected, acyclic single-chain architectures, including recursively branched trees.

![PAI workflow showing input, validation, spine and side-arm encoding, canonicalization, and comparison](docs/workflow.svg)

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

## How CT1 works

1. Validate the input tree and preserve every block boundary, including degree-two junctions.
2. Keep every candidate main chain that passes through the most branch points. A linear chain is encoded end to end.
3. Write the branches recursively. Consecutive letters follow one arm, dots separate parallel arms, and a count compresses identical arms. For example, `B(2A)` is one B block followed by a junction with two A arms.
4. Compare both directions of every candidate main chain. For colored CT1, also compare the global A/B swap. The lexicographically smallest string is canonical.

Equality of complete CT1 strings is the identification rule. The uncolored mode preserves the same connectivity with every block labeled X. Block length and fraction belong to the sample metadata. CT1 identifies topology and has no dependence on simulation output or a reference catalog.

## Verification

```sh
python -m unittest discover -s tests
julia --project=. test/runtests.jl
```

The Python and Julia encoders were cross-checked on 11,499 A/B trees with 2–10 blocks covering 434 uncolored skeletons. Both reproduced every colored and uncolored CT1 code. The check included vertex relabeling and global A/B exchange. The examples and tests in this repository are self-contained. The atlas corpus is maintained separately.
