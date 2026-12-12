module PolymerArchitectureIdentify

const PAI = PolymerArchitectureIdentify

include("CT1.jl")
include("Adapters.jl")
include("MiniJSON.jl")
include("CLI.jl")

using .CT1: ct1, decode, Edge, read_edges
using .Adapters: from_blocks
using .CLI: identify, run_cli

export PAI, ct1, decode, from_blocks, identify, Edge, read_edges

end
