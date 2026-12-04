module CT1

export ct1, Edge, read_edges

const Edge = Tuple{Int,Int,Char}
const Neighbors = Vector{Vector{Tuple{Int,Char}}}

function adjacency(n, edges, colored)
    n >= 2 || throw(ArgumentError("a polymer must have at least one block"))
    length(edges) == n - 1 || throw(ArgumentError("expected n-1 blocks"))
    graph = [Tuple{Int,Char}[] for _ in 1:n]
    for (u, v, label) in edges
        1 <= u <= n && 1 <= v <= n && u != v ||
            throw(ArgumentError("invalid block endpoints"))
        all(entry -> first(entry) != v, graph[u]) ||
            throw(ArgumentError("duplicate block"))
        colored && label ∉ ('A', 'B') && throw(ArgumentError("expected A/B"))
        species = colored ? label : 'X'
        push!(graph[u], (v, species))
        push!(graph[v], (u, species))
    end
    seen = falses(n)
    pending = [1]
    seen[1] = true
    while !isempty(pending)
        for (v, _) in graph[pop!(pending)]
            if !seen[v]
                seen[v] = true
                push!(pending, v)
            end
        end
    end
    all(seen) || throw(ArgumentError("disconnected graph"))
    return graph
end

function corridor(graph::Neighbors, u, v, first_label)
    buffer = IOBuffer()
    print(buffer, first_label)
    while length(graph[v]) == 2
        left, right = graph[v]
        w, label = first(left) == u ? right : left
        print(buffer, label)
        u, v = v, w
    end
    return v, String(take!(buffer))
end

function longest_spines(links, junctions)
    paths = Vector{Int}[]
    longest = 0
    for tip in junctions
        length(links[tip]) <= 1 || continue
        pending = [(tip, 0, [tip])]
        while !isempty(pending)
            site, parent, path = pop!(pending)
            terminal = true
            for (neighbor, _) in links[site]
                neighbor == parent && continue
                terminal = false
                push!(pending, (neighbor, site, [path; neighbor]))
            end
            terminal || continue
            if length(path) > longest
                empty!(paths)
                longest = length(path)
            end
            length(path) == longest && push!(paths, path)
        end
    end
    return paths
end

swap_ab(word) = replace(word, 'A' => 'B', 'B' => 'A')
paint(word, swap) = swap ? swap_ab(word) : word

function arm_group(links, arms, site, excluded, swap)
    words = [paint(word, swap) for word in arms[site]]
    for (neighbor, word) in links[site]
        neighbor in excluded && continue
        push!(words, paint(word, swap) * arm_group(links, arms, neighbor, (site,), swap))
    end
    sort!(words)
    buffer = IOBuffer()
    print(buffer, '(')
    i = 1
    while i <= length(words)
        j = i + 1
        while j <= length(words) && words[j] == words[i]
            j += 1
        end
        i > 1 && print(buffer, '.')
        j - i > 1 && print(buffer, j - i)
        print(buffer, words[i])
        i = j
    end
    print(buffer, ')')
    return String(take!(buffer))
end

function write_spine(links, arms, path, swap)
    buffer = IOBuffer()
    for (i, site) in enumerate(path)
        print(buffer, arm_group(links, arms, site, path, swap))
        if i < length(path)
            neighbor = path[i + 1]
            edge = links[site][findfirst(edge -> first(edge) == neighbor, links[site])]
            print(buffer, paint(last(edge), swap))
        end
    end
    return String(take!(buffer))
end

"""Encode a tree on 1:n. Each block is (endpoint, endpoint, species)."""
function ct1(n::Int, edges::AbstractVector{Edge}; colored::Bool=true)
    graph = adjacency(n, edges, colored)
    junctions = findall(adj -> length(adj) >= 3, graph)
    if isempty(junctions)
        leaf = findfirst(adj -> length(adj) == 1, graph)
        v, label = only(graph[leaf])
        _, word = corridor(graph, leaf, v, label)
        variants = (word, reverse(word))
        best = colored ? min(variants..., swap_ab(word), swap_ab(reverse(word))) : min(variants...)
        return "CT1-" * best
    end
    links = [Tuple{Int,String}[] for _ in 1:n]
    arms = [String[] for _ in 1:n]
    for u in junctions, (v, label) in graph[u]
        end_node, word = corridor(graph, u, v, label)
        if length(graph[end_node]) == 1
            push!(arms[u], word)
        else
            push!(links[u], (end_node, word))
        end
    end
    paths = longest_spines(links, junctions)
    colorings = colored ? (false, true) : (false,)
    return "CT1-" * minimum(write_spine(links, arms, path, swap)
                            for path in paths for swap in colorings)
end

"""Normalize explicit vertex names to Julia indices before encoding."""
function ct1(nodes::AbstractVector, edges; colored::Bool=true)
    indices = Dict(node => i for (i, node) in enumerate(nodes))
    length(indices) == length(nodes) || throw(ArgumentError("duplicate vertex name"))
    blocks = Edge[]
    for (u, v, species) in edges
        i, j = get(indices, u, 0), get(indices, v, 0)
        label = colored && species isa AbstractString ? only(species) : species
        push!(blocks, (i, j, colored ? Char(label) : 'X'))
    end
    return ct1(length(nodes), blocks; colored)
end

"""Parse a semicolon-separated line of u,v,species block records."""
function read_edges(text)
    edges = Edge[]
    for record in split(text, ';')
        u, v, label = split(record, ',')
        push!(edges, (parse(Int, u), parse(Int, v), only(label)))
    end
    return edges
end

end
