module PolymerExt

import Polymer
import PolymerArchitectureIdentify as PAI

"""Convert live Polymer.jl blocks to a connection table, preserving block order."""
function PAI.from_blocks(blocks::AbstractVector{<:Polymer.PolymerBlock}; node_count=nothing)
    declared = PAI.Adapters._node_count(node_count)
    isempty(blocks) && throw(ArgumentError("A chain must contain at least one block"))

    # Free ends are distinct even when they share a label with each other or a junction.
    junctions = Dict{Symbol,Int}()
    count = Ref(0)
    vertex(::Polymer.FreeEnd) = (count[] += 1)
    vertex(endpt::Polymer.BranchPoint) = get!(junctions, endpt.label) do
        count[] += 1
    end
    edges = [(vertex(b.E1), vertex(b.E2), String(b.segment.label)) for b in blocks]
    if declared !== nothing && count[] != declared
        throw(ArgumentError("Declared node count disagrees with expanded endpoints"))
    end
    return collect(1:count[]), edges
end

"""Identify a single Polymer.jl chain using its segment species and connectivity."""
PAI.identify(chain::Polymer.BlockCopolymer) = PAI.identify(Dict("blocks" => chain.blocks))

"""Encode a Polymer.jl chain as colored CT1 or its X-only skeleton."""
PAI.ct1(chain::Polymer.BlockCopolymer; colored::Bool=true) =
    PAI.ct1(PAI.from_blocks(chain.blocks)...; colored)

end
