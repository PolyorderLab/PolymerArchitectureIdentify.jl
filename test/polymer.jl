import Polymer

@testset "Polymer.jl BlockCopolymer" begin
    @test Base.get_extension(PAI, :PolymerExt) !== nothing
    chain = only(Polymer.AB_system().components).molecule
    record = Dict("nodes" => [1, 2, 3], "edges" => [(1, 2, "A"), (2, 3, "B")])
    @test identify(chain) == identify(record)
    @test ct1(chain) == "AB"
    @test ct1(chain; colored=false) == "XX"
    @test ct1(from_blocks(chain.blocks; node_count=3)...) == "AB"
    @test_throws ArgumentError from_blocks(chain.blocks; node_count=4)
    @test_throws ArgumentError from_blocks(empty(chain.blocks))

    # The same label is reused for the three free tips and the shared junction.
    tip = Polymer.FreeEnd(:J)
    joint = Polymer.BranchPoint(:J)
    blocks = [
        Polymer.PolymerBlock(; label=:arm1, specie=:A, f=0.2, E1=tip, E2=joint),
        Polymer.PolymerBlock(; label=:arm2, specie=:B, f=0.3, E1=joint, E2=tip),
        Polymer.PolymerBlock(; label=:arm3, specie=:B, f=0.5, E1=tip, E2=joint),
    ]
    star = Polymer.BlockCopolymer(:star, blocks)
    serialized = Dict("blocks" => [Dict("ends" => ["J"], "segment" => s)
                                    for s in ("A", "B", "B")])
    @test identify(star) == identify(serialized)
    @test identify(Polymer.BlockCopolymer(:other, reverse(blocks))) == identify(star)
    @test ct1(star) == "(2A.B)"
    @test ct1(star; colored=false) == "(3X)"
    @test from_blocks(blocks) == (1:4, [(1, 2, "A"), (2, 3, "B"), (4, 2, "B")])

    # Reject disconnected molecules and unsupported colors via the usual CT1 checks.
    disconnected = Polymer.BlockCopolymer(:pair, [
        Polymer.PolymerBlock(; label=:a, specie=:A, f=0.5),
        Polymer.PolymerBlock(; label=:b, specie=:B, f=0.5),
    ])
    @test_throws ArgumentError identify(disconnected)
    abc = only(Polymer.ABC_system().components).molecule
    @test_throws ArgumentError identify(abc)
    @test ct1(abc; colored=false) == "XXX"

    # Cross-check multiple junctions through the actual Polymer.jl JSON reader.
    mktempdir() do dir
        for code in ("AB", "(2A.B)", "(2A)B(2A)")
            path = write_polyorder(joinpath(dir, "system.json"), decode(code)[2]; chiN=12)
            sys = Polymer.PolymerSystem(Polymer.load_config(path))
            molecule = only(sys.components).molecule
            @test identify(molecule)["topology_code"] == code
            @test ct1(molecule; colored=false) == ct1(decode(code)...; colored=false)
        end
    end
end
