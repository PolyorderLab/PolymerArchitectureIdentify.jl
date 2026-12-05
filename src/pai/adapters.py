"""Adapters for the topology scan and Polyorder block-end records."""

def from_blocks(blocks, node_count=None):
    """Return (nodes, edges) for one chain. Each missing end is a distinct free tip.

    Explicit records use u/v/species. Polyorder records use ends/segment;
    ends are junction names or integer IDs, and each block has two physical endpoints.
    Explicit records with node_count follow the scan's one-based node numbering.
    Fractions and block names do not enter the graph.
    """
    records = list(blocks)
    if not records:
        raise ValueError("A chain must contain at least one block")
    schemas = set()
    for block in records:
        explicit = "u" in block or "v" in block
        joined = "ends" in block
        if explicit == joined:
            raise ValueError("Use either u/v or ends for every block")
        schemas.add("explicit" if explicit else "junctions")
    if len(schemas) != 1:
        raise ValueError("Mixed block endpoint schemas")
    if schemas == {"explicit"}:
        edges = [(b["u"], b["v"], b["species"]) for b in records]
        nodes = list(dict.fromkeys(n for u,v,_ in edges for n in (u,v)))
        if node_count is not None and set(nodes) != set(range(1, node_count+1)):
            raise ValueError("Declared one-based nodes disagree with edge endpoints")
        return nodes, edges

    junctions = {}
    edges = []
    count = 0
    for block in records:
        ends = block["ends"]
        if not isinstance(ends, (list, tuple)) or len(ends) > 2:
            raise ValueError("A block can name up to two junctions")
        pair = []
        for name in ends:
            if type(name) is not int and not (isinstance(name, str) and name.strip()):
                raise ValueError("Junction IDs must be integers or nonempty strings")
            if name not in junctions:
                junctions[name] = count
                count += 1
            pair.append(junctions[name])
        while len(pair) < 2:
            pair.append(count)
            count += 1
        edges.append((*pair, block["segment"]))
    if node_count is not None and count != node_count:
        raise ValueError("Declared node count disagrees with expanded endpoints")
    return list(range(count)), edges
