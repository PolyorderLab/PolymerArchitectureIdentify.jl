# Suppress degree-two sites only for classification, never for CT1.
function _category(graph)
    keep = findall(a -> length(a) != 2, graph)
    core = Dict(v => Int[] for v in keep)
    for v in keep, (w, _) in graph[v]
        prev, cur = v, w
        while length(graph[cur]) == 2
            a, b = graph[cur]
            prev, cur = cur, first(a) == prev ? first(b) : first(a)
        end
        push!(core[v], cur)
    end
    degree(v) = length(core[v])
    forks = filter(v -> degree(v) >= 3, keep)
    length(forks) <= 2 && return (:linear, :star, :branch)[length(forks)+1]
    radial(v) = count(w -> degree(w) >= 3, core[v])
    all(v -> degree(v) == 3 && radial(v) <= 2, forks) && return :comb

    # Peel leaves together to find the center(s) of the reduced tree.
    live = Set(keep)
    while length(live) > 2
        leaves = [v for v in live if count(in(live), core[v]) <= 1]
        setdiff!(live, leaves)
    end
    for root in live
        depth = Dict(root => 0)
        queue = [root]
        for v in queue, w in core[v]
            haskey(depth, w) && continue
            depth[w] = depth[v]+1
            push!(queue, w)
        end
        height = maximum(values(depth))
        if length(live) == 1 && all(d -> allequal(degree(v) for v in keep if depth[v] == d), 0:height)
            return :dendrimer
        end
        radial(root) >= 3 || continue
        fan = degree(root)
        if height == 2
            tips = degree.(core[root]) .- 1
            maximum(tips)*fan - sum(tips) <= 2 && return :dendrimer
        elseif all(v -> degree(v)-1 <= fan && (depth[v] >= height-2 || degree(v) >= fan), keep)
            return :dendrimer
        end
    end
    return :unassigned
end

"""Classify a tree by reduced connectivity using the atlas conventions."""
topology_class(edges::AbstractVector{Edge}) = _category(CT1.adjacency(length(edges)+1, edges, false))

"""Enumerate the two-species atlas for a block count or range within 2:10."""
function enumerate_atlas(counts=2:10)
    requested = sort!(unique(collect(counts)))
    !isempty(requested) && all(m -> m isa Integer && m in 2:10, requested) ||
        throw(ArgumentError("choose block counts in 2:10"))
    # Every tree can be reduced by deleting a leaf. Deduplicate each layer
    # before attaching the next leaf to every possible parent.
    layer = Dict("X" => Edge[(1,2,'X')])
    rows = NamedTuple{(:M,:skeleton,:category,:code),Tuple{Int,String,Symbol,String}}[]
    for m in 2:Int(last(requested))
        next = empty(layer)
        for edges in values(layer), parent in 1:m
            tree = [edges; Edge[(parent,m+1,'X')]]
            get!(next, ct1(m+1, tree; colored=false), tree)
        end
        layer = next
        m in requested || continue
        for skeleton in sort!(collect(keys(layer)))
            tree = layer[skeleton]
            category = topology_class(tree)
            incident = [Int[] for _ in 1:m+1]
            for (i,(u,v,_)) in enumerate(tree)
                push!(incident[u], i)
                push!(incident[v], i)
            end
            switches = filter(ids -> length(ids) == 2, incident)
            codes = Set{String}()
            # Fix block one to A under global exchange. Mask zero has no B.
            for mask in 1:(2^(m-1)-1)
                bits = mask << 1
                color(i) = isodd(bits >> (i-1)) ? 'B' : 'A'
                any(ids -> color(ids[1]) == color(ids[2]), switches) && continue
                edges = Edge[(u,v,color(i)) for (i,(u,v,_)) in enumerate(tree)]
                push!(codes, ct1(m+1, edges))
            end
            for code in sort!(collect(codes))
                push!(rows, (;M=m, skeleton, category, code))
            end
        end
    end
    return rows
end
enumerate_atlas(m::Integer) = enumerate_atlas(m:m)
