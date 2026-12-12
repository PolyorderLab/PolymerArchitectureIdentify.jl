module CT1

export ct1, decode, Edge, read_edges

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
    indices = Dict{Any,Int}()
    for (i, node) in enumerate(nodes)
        (!(node isa Bool) && (node isa Integer || node isa AbstractString)) ||
            throw(ArgumentError("node IDs must be integers or strings"))
        key = node isa Integer ? Int(node) : String(node)
        haskey(indices, key) && throw(ArgumentError("duplicate vertex name"))
        indices[key] = i
    end
    edges isa Union{AbstractVector,Tuple} ||
        throw(ArgumentError("edges must be a list of blocks"))
    blocks = Edge[]
    for edge in edges
        edge isa Union{AbstractVector,Tuple} && (length(edge) == 3 || length(edge) == 4) ||
            throw(ArgumentError("expected a block (u, v, species[, length])"))
        u, v, species = edge[1], edge[2], edge[3]
        (!(u isa Bool) && (u isa Integer || u isa AbstractString)) &&
        (!(v isa Bool) && (v isa Integer || v isa AbstractString)) ||
            throw(ArgumentError("edge refers to an invalid node ID"))
        ukey = u isa Integer ? Int(u) : String(u)
        vkey = v isa Integer ? Int(v) : String(v)
        i, j = get(indices, ukey, 0), get(indices, vkey, 0)
        (i == 0 || j == 0) && throw(ArgumentError("edge refers to an unknown node ID"))
        if species isa AbstractString
            !isempty(strip(species)) || throw(ArgumentError("species must be a nonempty string"))
            label = colored ? (length(species) == 1 ? first(species) : throw(ArgumentError("expected A/B"))) : 'X'
        elseif species isa Char
            label = colored ? species : 'X'
        else
            throw(ArgumentError("species must be a character or nonempty string"))
        end
        push!(blocks, (i, j, label))
    end
    return ct1(length(nodes), blocks; colored)
end

"""Encode a tree on 1:n whose blocks are not (yet) typed as `Edge`."""
function ct1(n::Integer, edges::AbstractVector; colored::Bool=true)
    n isa Bool && throw(ArgumentError("node count must be an integer"))
    return ct1(collect(1:Int(n)), edges; colored)
end

"""Recover connectivity and CT1 edge labels, including X for skeletons."""
function decode(code::AbstractString)
    str = String(code)
    is_skeleton = occursin('X', str)
    alphabet = is_skeleton ? "X" : "AB"
    full_re = Regex("^CT1-[$(alphabet)0-9().]+\$")
    occursin(full_re, str) || throw(ArgumentError("invalid CT1 notation"))

    block_re = Regex("^[$(alphabet)]+\$")
    count_re = r"^[1-9][0-9]*$"
    tok_re = Regex("[$(alphabet)]+|[0-9]+|[().]")
    tokens = [m.match for m in eachmatch(tok_re, str[5:end])]
    isempty(tokens) && throw(ArgumentError("invalid CT1 notation"))

    pos = 1
    peek() = pos <= length(tokens) ? tokens[pos] : nothing

    function take(pattern::Regex)
        tok = peek()
        (tok !== nothing && occursin(pattern, tok)) ||
            throw(ArgumentError("invalid CT1 notation"))
        pos += 1
        return tok
    end

    function parse_group()
        take(r"^\($")
        arms = Vector{Tuple{Int,String,Vector{Any}}}()
        while true
            tok = peek()
            count = if tok !== nothing && all(isdigit, tok)
                parse(Int, take(count_re))
            else
                1
            end
            word = take(block_re)
            children = peek() == "(" ? parse_group() : Any[]
            push!(arms, (count, word, children))
            if peek() != "."
                break
            end
            take(r"^\.$")
        end
        take(r"^\)$")
        return arms
    end

    edges = Edge[]

    function add_path(start::Int, word::AbstractString)
        cur = start
        for species in word
            nxt = length(edges) + 2
            push!(edges, (cur, nxt, species))
            cur = nxt
        end
        return cur
    end

    function add_arms(start::Int, arms)
        for (count, word, children) in arms
            for _ in 1:count
                tip = add_path(start, word)
                add_arms(tip, children)
            end
        end
    end

    site = 1
    if peek() != "("
        add_path(site, take(block_re))
    else
        while true
            add_arms(site, parse_group())
            if peek() === nothing
                break
            end
            site = add_path(site, take(block_re))
        end
    end
    peek() === nothing || throw(ArgumentError("unexpected trailing CT1 data"))
    nodes = collect(1:(length(edges) + 1))
    # Reject syntactically valid but non-canonical spellings, e.g. a two-way
    # "junction" (A)A(A), unsorted arms (B.A), or an explicit count 1A.
    canonical = ct1(length(nodes), edges; colored=!is_skeleton)
    canonical == str ||
        throw(ArgumentError("non-canonical CT1 notation; canonical form is $(canonical)"))
    return nodes, edges
end

"""Parse a semicolon-separated line of u,v,species block records.

Whitespace around fields and empty records (e.g. a trailing `;`) are ignored.
"""
function read_edges(text::AbstractString)
    edges = Edge[]
    for record in split(text, ';')
        isempty(strip(record)) && continue
        fields = strip.(split(record, ','))
        length(fields) == 3 ||
            throw(ArgumentError("expected a block record u,v,species; got \"$(strip(record))\""))
        u = tryparse(Int, fields[1])
        v = tryparse(Int, fields[2])
        (u === nothing || v === nothing) &&
            throw(ArgumentError("block endpoints must be integers; got \"$(strip(record))\""))
        length(fields[3]) == 1 ||
            throw(ArgumentError("species must be a single character; got \"$(fields[3])\""))
        push!(edges, (u, v, only(fields[3])))
    end
    return edges
end

end
