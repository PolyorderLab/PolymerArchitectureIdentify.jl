function _features(edges, fractions)
    n = length(edges)+1
    graph = CT1.adjacency(n, edges, true)
    f = isnothing(fractions) ? fill(1.0/length(edges), length(edges)) : collect(fractions)
    length(f) == length(edges) && all(x -> x isa Real && !(x isa Bool) && isfinite(x) && x > 0, f) &&
        isapprox(sum(Float64, f), 1.0; atol=1e-7) ||
        throw(ArgumentError("supply one positive fraction per block, summing to one"))
    return length.(graph), Float64.(f)
end

"""Return node degrees, directed COO indices and [A,B,fraction] edge features."""
function gnn_tensors(edges::AbstractVector{Edge}; fractions=nothing, index_base=0)
    index_base in (0,1) || throw(ArgumentError("index_base must be 0 or 1"))
    degrees, f = _features(edges, fractions)
    m = length(edges)
    index = Matrix{Int64}(undef, 2, 2m)
    attr = Matrix{Float32}(undef, 2m, 3)
    for (i,(u,v,c)) in enumerate(edges)
        index[:,i] .= (u,v)
        index[:,i+m] .= (v,u)
        attr[i,:] .= (c == 'A', c == 'B', f[i])
        attr[i+m,:] .= attr[i,:]
    end
    index .-= 1-index_base
    return (x=reshape(Float32.(degrees), :, 1), edge_index=index, edge_attr=attr)
end

"""Build a Polymer.jl system mapping for Polyorder, with explicit interaction strength."""
function polyorder_config(edges::AbstractVector{Edge}; chiN::Real, fractions=nothing)
    degrees, f = _features(edges, fractions)
    isfinite(chiN) && !(chiN isa Bool) || throw(ArgumentError("expected finite chiN"))
    length(unique(last.(edges))) == 2 || throw(ArgumentError("system requires A and B"))
    blocks = [Dict{String,Any}("label"=>"b$i", "segment"=>string(c), "length"=>f[i],
                "ends"=>["J$j" for j in (u,v) if degrees[j] > 1])
              for (i,(u,v,c)) in enumerate(edges)]
    component = Dict{String,Any}("type"=>"BCP", "label"=>"chain", "length"=>1.0,
                                 "volume_fraction"=>1.0, "blocks"=>blocks)
    return Dict{String,Any}("species"=>[Dict("label"=>s) for s in ("A","B")],
                            "χN_map"=>[Any["A","B",Float64(chiN)]], "components"=>[component])
end

"""Write a JSON system file compatible with Polymer.load_config."""
function write_polyorder(path::AbstractString, edges; kwargs...)
    data = MiniJSON.to_json(polyorder_config(edges; kwargs...))
    write(path, data * "\n")
    return path
end
