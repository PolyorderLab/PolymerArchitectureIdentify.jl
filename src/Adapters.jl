module Adapters

export from_blocks

function _key(record::AbstractDict, name::String)
    if haskey(record, name)
        return record[name]
    elseif haskey(record, Symbol(name))
        return record[Symbol(name)]
    end
    throw(ArgumentError("block is missing required field \"$(name)\""))
end

_has(record::AbstractDict, name::String) = haskey(record, name) || haskey(record, Symbol(name))

function _node_count(value)
    value === nothing && return nothing
    (value isa Integer && !(value isa Bool) && value >= 2) ||
        throw(ArgumentError("node_count must be an integer >= 2"))
    return Int(value)
end

"""Return (nodes, edges) for one chain. Each missing end is a distinct free tip.

Explicit records use `u`/`v`/`species`. Polyorder records use `ends`/`segment`;
`ends` are junction names or integer IDs, and each block has two physical endpoints.
Integer `1` and string `"1"` are distinct junction IDs.
"""
function from_blocks(blocks; node_count=nothing)
    blocks isa Union{AbstractVector,Tuple} ||
        throw(ArgumentError("blocks must be a list of block records"))
    declared = _node_count(node_count)
    records = collect(blocks)
    isempty(records) && throw(ArgumentError("A chain must contain at least one block"))

    schemas = Set{Symbol}()
    for block in records
        block isa AbstractDict || throw(ArgumentError("Each block must be a mapping"))
        explicit = _has(block, "u") || _has(block, "v")
        joined = _has(block, "ends")
        explicit == joined && throw(ArgumentError("Use either u/v or ends for every block"))
        push!(schemas, explicit ? :explicit : :junctions)
    end
    length(schemas) == 1 || throw(ArgumentError("Mixed block endpoint schemas"))

    if first(schemas) == :explicit
        edges = Tuple{Any,Any,Any}[]
        seen = Set{Any}()
        nodes = Any[]
        for block in records
            u = _key(block, "u")
            v = _key(block, "v")
            species = _key(block, "species")
            ukey = u isa Integer && !(u isa Bool) ? Int(u) : u
            vkey = v isa Integer && !(v isa Bool) ? Int(v) : v
            push!(edges, (ukey, vkey, species))
            for n in (ukey, vkey)
                if !(n in seen)
                    push!(seen, n)
                    push!(nodes, n)
                end
            end
        end
        if declared !== nothing
            (Set(nodes) == Set(1:declared)) ||
                throw(ArgumentError("Declared one-based nodes disagree with edge endpoints"))
        end
        return nodes, edges
    end

    junctions = Dict{Any,Int}()
    edges = Tuple{Int,Int,Any}[]
    count = 0
    for block in records
        ends = _key(block, "ends")
        (ends isa AbstractVector || ends isa Tuple) && length(ends) <= 2 ||
            throw(ArgumentError("A block can name up to two junctions"))
        pair = Int[]
        for name in ends
            valid_int = name isa Integer && !(name isa Bool)
            valid_str = name isa AbstractString && !isempty(strip(name))
            (valid_int || valid_str) ||
                throw(ArgumentError("Junction IDs must be integers or nonempty strings"))
            key = valid_int ? Int(name) : String(name)
            if !haskey(junctions, key)
                count += 1
                junctions[key] = count
            end
            push!(pair, junctions[key])
        end
        while length(pair) < 2
            count += 1
            push!(pair, count)
        end
        push!(edges, (pair[1], pair[2], _key(block, "segment")))
    end
    if declared !== nothing && count != declared
        throw(ArgumentError("Declared node count disagrees with expanded endpoints"))
    end
    return collect(1:count), edges
end

end
