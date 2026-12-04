"""Input validation for polymer trees."""

def _adjacency(nodes, edges, colored):
    graph = {}
    for node in nodes:
        if type(node) not in (int, str):
            raise ValueError("node IDs must be integers or strings")
        if node in graph:
            raise ValueError(f"duplicate node ID: {node!r}")
        graph[node] = {}
    if not graph:
        raise ValueError("an empty graph is not a tree")
    count = 0
    for edge in edges:
        if not isinstance(edge, (tuple, list)) or len(edge) not in (3, 4):
            raise ValueError("expected a block (u, v, species[, length])")
        u, v, species = edge[:3]
        if any(type(n) not in (int, str) or n not in graph for n in (u, v)):
            raise ValueError("edge refers to an undeclared node")
        if u == v or v in graph[u]:
            raise ValueError("self-loops and parallel edges are not trees")
        if not isinstance(species, str) or not species.strip():
            raise ValueError("species must be a nonempty string")
        graph[u][v] = graph[v][u] = species if colored else ""
        count += 1
    if count != len(graph) - 1:
        raise ValueError("expected a tree with one fewer edge than nodes")
    first = next(iter(graph))
    seen = {first}
    stack = [first]
    while stack:
        for neighbor in graph[stack.pop()]:
            if neighbor not in seen:
                seen.add(neighbor)
                stack.append(neighbor)
    if len(seen) != len(graph):
        raise ValueError("disconnected graph is not a tree")
    return graph
