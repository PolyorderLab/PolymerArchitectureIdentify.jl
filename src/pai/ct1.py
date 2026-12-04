"""CT1: a canonical spine and recursive arms for unrooted A/B trees."""
import re
from collections import Counter

from .graph import _adjacency


def caterpillar_code(nodes, edges, *, colored=True):
    """Return CT1 for an A/B family or its uncolored skeleton.

    Each edge is one block. A run of degree-two vertices becomes an oriented
    word of species, so its block boundaries survive skeleton compression.
    """
    graph = _adjacency(nodes, edges, colored=colored)
    if len(graph) < 2 or colored and any(
            c not in ("A", "B") for adj in graph.values() for c in adj.values()):
        return None
    if not colored:
        graph = {u: dict.fromkeys(neighbors, "X") for u, neighbors in graph.items()}
    branches = [u for u in graph if len(graph[u]) >= 3]
    swap = str.maketrans("AB", "BA")

    def trace(u, v):
        word = [graph[u][v]]
        while len(graph[v]) == 2:
            w = next(w for w in graph[v] if w != u)
            word.append(graph[v][w])
            u, v = v, w
        return v, "".join(word)

    if not branches:
        leaf = next(u for u in graph if len(graph[u]) == 1)
        _, word = trace(leaf, next(iter(graph[leaf])))
        return "CT1-" + min(w for s in (word, word[::-1]) for w in (s, s.translate(swap)))

    links, arms = {}, {}
    for u in branches:
        links[u], arms[u] = {}, []
        for v in graph[u]:
            end, word = trace(u, v)
            if len(graph[end]) == 1:
                arms[u].append(word)
            else:
                links[u][end] = word

    # Enumerate directed paths between terminal junctions, then keep paths
    # containing the most junctions. For a star the only path is one vertex.
    paths = []
    for tip in branches:
        if len(links[tip]) > 1:
            continue
        pending = [(tip, None, (tip,))]
        while pending:
            site, parent, path = pending.pop()
            children = [v for v in links[site] if v != parent]
            if children:
                pending.extend((v, site, path + (v,)) for v in children)
            else:
                paths.append(path)
    longest = max(map(len, paths))

    def encode(path, exchange):
        def word(s):
            return s.translate(swap) if exchange else s

        def group(site, excluded):
            side_arms = [word(s) for s in arms[site]]
            side_arms.extend(word(s) + group(neighbor, {site})
                             for neighbor, s in links[site].items()
                             if neighbor not in excluded)
            words = Counter(side_arms)
            items = [(str(n) if n > 1 else "") + s for s, n in sorted(words.items())]
            return "(" + ".".join(items) + ")"

        parts = []
        for i, site in enumerate(path):
            parts.append(group(site, path))
            if i + 1 < len(path):
                parts.append(word(links[site][path[i + 1]]))
        return "".join(parts)

    return "CT1-" + min(encode(path, exchange) for path in paths if len(path) == longest
                        for exchange in (False, True))


def decode_caterpillar_code(code):
    """Recover connectivity and the CT1 edge labels, including X for skeletons."""
    alphabet = "X" if "X" in code else "AB"
    block_word = f"[{alphabet}]+"
    if not re.fullmatch(rf"CT1-[{alphabet}0-9().]+", code):
        raise ValueError("invalid CT1 notation")
    tokens = iter(re.findall(rf"{block_word}|[0-9]+|[().]", code[4:]))
    token = next(tokens)
    edges = []

    def take(pattern):
        nonlocal token
        if token is None or not re.fullmatch(pattern, token):
            raise ValueError("invalid CT1 notation")
        value = token
        token = next(tokens, None)
        return value

    def group():
        take(r"\(")
        arms = []
        while True:
            count = int(take(r"[1-9][0-9]*")) if token and token.isdecimal() else 1
            word = take(block_word)
            children = group() if token == "(" else []
            arms.append((count, word, children))
            if token != ".":
                break
            take(r"\.")
        take(r"\)")
        return arms

    def add_path(start, word):
        for species in word:
            end = len(edges) + 1
            edges.append((start, end, species))
            start = end
        return start

    def add_arms(start, arms):
        for count, word, children in arms:
            for _ in range(count):
                add_arms(add_path(start, word), children)

    site = 0
    if token != "(":
        add_path(site, take(block_word))
    else:
        while True:
            add_arms(site, group())
            if token is None:
                break
            site = add_path(site, take(block_word))
    if token is not None:
        raise ValueError("unexpected trailing CT1 data")
    return range(len(edges) + 1), edges
