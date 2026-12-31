using PolymerArchitectureIdentify
using Test

const ROOT = dirname(@__DIR__)

@testset "PAI CT1" begin
    @test PAI === PolymerArchitectureIdentify
    @test ct1(3, read_edges("1,2,A;2,3,B")) == "AB"
    @test ct1(3, read_edges("1,2,A;2,3,B"); colored=false) == "XX"
    @test ct1(["left", "joint", "right"],
              [("left", "joint", "A"), ("joint", "right", "B")]) == "AB"
    edges = [(2, 1, 'A'), (1, 8, 'B'), (1, 5, 'B'), (2, 3, 'A'), (2, 4, 'A'),
             (8, 9, 'A'), (8, 10, 'B'), (5, 6, 'A'), (5, 7, 'A')]
    @test ct1(10, edges) == "(2A)A(B(2A))B(A.B)"
    swapped = [(11 - v, 11 - u, c == 'A' ? 'B' : 'A') for (u, v, c) in reverse(edges)]
    @test ct1(10, swapped) == ct1(10, edges)
    @test ct1(10, swapped; colored=false) == ct1(10, edges; colored=false)
    @test_throws ArgumentError ct1(4, [(1, 2, 'A'), (2, 3, 'B'), (3, 1, 'A')])
    @test_throws ArgumentError ct1(3, [(1, 2, 'A'), (2, 1, 'B')])
end

@testset "PAI Decode & Round-Trip" begin
    code = "(2A)A(B(2A))B(A.B)"
    nodes, edges = decode(code)
    @test length(nodes) == 10
    @test ct1(nodes, edges) == code
    @test ct1(length(nodes), edges) == code
    skel = ct1(nodes, edges; colored=false)
    @test skel == "(2X)X(X(2X))X(2X)"
    snodes, sedges = decode(skel)
    @test ct1(snodes, sedges; colored=false) == skel

    lnodes, ledges = decode("AB")
    @test lnodes == [1, 2, 3]
    @test ledges == [(1, 2, 'A'), (2, 3, 'B')]
    @test ct1(lnodes, ledges) == "AB"

    @test_throws ArgumentError decode("AX")
    @test_throws ArgumentError decode("0A")
    @test_throws ArgumentError decode("CT1-AB")   # the legacy prefix is no longer part of the code
    @test_throws ArgumentError decode("")
    @test_throws ArgumentError decode("BAD-AB")
end

@testset "PAI Adapters & Identify" begin
    blocks = [Dict("segment" => "A", "ends" => [1]),
              Dict("segment" => "B", "ends" => [1])]
    @test identify(Dict("blocks" => blocks))["topology_code"] == "AB"

    mixed = [Dict("segment" => "A", "ends" => [1]),
             Dict("segment" => "B", "ends" => ["1"])]
    @test_throws ArgumentError identify(Dict("blocks" => mixed))

    linear_path = joinpath(ROOT, "examples", "linear-ab.json")
    branched_path = joinpath(ROOT, "examples", "branched-ab.json")
    linear_res = identify(PAI.MiniJSON.parse_json(read(linear_path, String)))
    @test linear_res["id"] == "linear-ab"
    @test linear_res["topology_code"] == "AB"
    @test linear_res["skeleton_code"] == "XX"

    branched_res = identify(PAI.MiniJSON.parse_json(read(branched_path, String)))
    @test branched_res["id"] == "branched-ab"
    @test branched_res["topology_code"] == "(2A)A(B(2A))B(A.B)"
    @test branched_res["skeleton_code"] == "(2X)X(X(2X))X(2X)"
end

@testset "PAI CLI" begin
    linear_path = joinpath(ROOT, "examples", "linear-ab.json")
    branched_path = joinpath(ROOT, "examples", "branched-ab.json")

    out = IOBuffer()
    err = IOBuffer()
    @test PAI.run_cli(["identify", branched_path]; stdout_io=out, stderr_io=err) == 0
    parsed = PAI.MiniJSON.parse_json(String(take!(out)))
    @test parsed["topology_code"] == "(2A)A(B(2A))B(A.B)"
    @test isempty(String(take!(err)))

    # stdin identify
    stdin_buf = IOBuffer(read(linear_path, String))
    @test PAI.run_cli(["identify", "-"]; stdin_io=stdin_buf, stdout_io=out, stderr_io=err) == 0
    parsed_stdin = PAI.MiniJSON.parse_json(String(take!(out)))
    @test parsed_stdin["topology_code"] == "AB"

    # compare
    @test PAI.run_cli(["compare", linear_path, branched_path]; stdout_io=out, stderr_io=err) == 0
    cmp_res = PAI.MiniJSON.parse_json(String(take!(out)))
    @test cmp_res["same_topology"] == false
    @test cmp_res["same_skeleton"] == false

    # decode
    @test PAI.run_cli(["decode", "AB"]; stdout_io=out, stderr_io=err) == 0
    dec_res = PAI.MiniJSON.parse_json(String(take!(out)))
    @test dec_res["nodes"] == [1, 2, 3]
    @test dec_res["edges"] == Any[Any[1, 2, "A"], Any[2, 3, "B"]]

    # invalid code returns exit code 2
    @test PAI.run_cli(["decode", "AX"]; stdout_io=out, stderr_io=err) == 2
    @test occursin("pai:", String(take!(err)))
end

# ---------------------------------------------------------------------------
# Regression tests for fixed bugs
# ---------------------------------------------------------------------------

errmsg(f) = try
    f(); ""
catch e
    e isa ArgumentError ? e.msg : "NOT ArgumentError: $(typeof(e))"
end

@testset "decode rejects non-canonical or invalid CT1" begin
    for (bad, canonical) in [("(A)A(A)", "AAA"),       # two-way \"junctions\"
                             ("(A)", "A"),
                             ("(A.B)", "AB"),
                             ("(B.A)", "AB"),
                             ("(A.A.B)", "(2A.B)"),    # uncompressed multiplicity
                             ("(1A.B)", "AB"),         # explicit count 1
                             ("(3B)A(2A)", "(2A)A(3B)"),  # wrong spine direction
                             ("(2B)B(3A)", "(2A)A(3B)"),  # not the A/B-swap minimum
                             ("BA", "AB"),
                             ("(2A.B(A))", "(2A.BA)"),
                             ("(X.2X)", "(3X)")]
        @test_throws ArgumentError decode(bad)
        @test endswith(errmsg(() -> decode(bad)), "canonical form is $(canonical)")
    end
    for good in ["AA", "A", "(2A)A(3B)", "(3X)", "(2X)X(X(2X))X(2X)"]
        n, e = decode(good)
        @test ct1(n, e; colored=!occursin('X', good)) == good
    end
    out = IOBuffer(); err = IOBuffer()
    @test PAI.run_cli(["decode", "(A)A(A)"]; stdout_io=out, stderr_io=err) == 2
    @test occursin("non-canonical", String(take!(err)))
end

# Independent canonical form (AHU string, minimum over all roots and the A/B swap)
function ahu_code(g, v, p)
    parts = sort!([string(c, ahu_code(g, w, v)) for (w, c) in g[v] if w != p])
    "(" * join(parts) * ")"
end
function reference_canon(n, edges; colored=true)
    labelled = colored ? edges : [(u, v, 'X') for (u, v, _) in edges]
    variants = colored ? (labelled, [(u, v, c == 'A' ? 'B' : 'A') for (u, v, c) in labelled]) : (labelled,)
    best = nothing
    for es in variants
        g = [Tuple{Int,Char}[] for _ in 1:n]
        for (u, v, c) in es
            push!(g[u], (v, c)); push!(g[v], (u, c))
        end
        for r in 1:n
            s = ahu_code(g, r, 0)
            best = (best === nothing || s < best) ? s : best
        end
    end
    best
end
function free_trees(nmax)
    out = Dict(2 => [Edge[(1, 2, 'X')]])
    for n in 3:nmax
        seen = Dict{String,Vector{Edge}}()
        for t in out[n - 1], v in 1:(n - 1)
            e = vcat(t, Edge[(v, n, 'X')])
            get!(seen, reference_canon(n, e; colored=false), e)
        end
        out[n] = collect(values(seen))
    end
    out
end

@testset "CT1 is a complete invariant (exhaustive, <= 8 vertices)" begin
    trees = free_trees(8)
    @test [length(trees[n]) for n in 3:8] == [1, 2, 3, 6, 11, 23]   # OEIS A000055
    code_of = Dict{String,String}()
    class_of = Dict{String,String}()
    conflicts = 0
    roundtrip_failures = 0
    for n in 3:8, t in trees[n], mask in 0:(2^(n - 1) - 1)
        e = Edge[(t[i][1], t[i][2], isodd(mask >> (i - 1)) ? 'B' : 'A') for i in 1:(n - 1)]
        code = ct1(n, e)
        ref = reference_canon(n, e)
        (get!(code_of, ref, code) == code && get!(class_of, code, ref) == ref) || (conflicts += 1)
        for c in (code, ct1(n, e; colored=false))
            dn, de = decode(c)
            reference_canon(length(dn), de; colored=!occursin('X', c)) ==
                reference_canon(n, e; colored=!occursin('X', c)) || (roundtrip_failures += 1)
        end
    end
    @test conflicts == 0
    @test roundtrip_failures == 0
end

@testset "MiniJSON strictness" begin
    pj = PAI.MiniJSON.parse_json
    @test pj("\"\\ud83d\\ude00\"") == "\U1F600"
    @test pj("\"\\u00e9\\u00C9\"") == "éÉ"
    @test_throws ArgumentError pj("\"\\ud800\\u0041\"")   # high surrogate + non-low
    @test_throws ArgumentError pj("\"\\udc00\"")          # lone low surrogate
    @test_throws ArgumentError pj("\"\\ud800\"")          # lone high surrogate
    @test_throws ArgumentError pj("\"\\u+041\"")          # non-hex digit
    @test_throws ArgumentError pj("\"\\uZZZZ\"")
    @test_throws ArgumentError pj("012")
    @test_throws ArgumentError pj("-01")
    @test pj("0") == 0
    @test pj("-0.5") == -0.5
    @test pj("[10, 0, 1e2]") == Any[10, 0, 100.0]
    @test_throws ArgumentError pj("99999999999999999999")
    s = "Ω 😀 \"q\""
    @test pj(PAI.MiniJSON.to_json(s)) == s
end

@testset "CLI output order and stdin handling" begin
    branched_path = joinpath(ROOT, "examples", "branched-ab.json")
    record = identify(PAI.MiniJSON.parse_json(read(branched_path, String)))
    @test collect(keys(record)) == ["id", "topology_code", "skeleton_code"]
    @test record["topology_code"] == "(2A)A(B(2A))B(A.B)"

    keys_in(json) = [m.captures[1] for m in eachmatch(r"^  \"([a-z_]+)\":"m, json)]
    out = IOBuffer(); err = IOBuffer()
    @test PAI.run_cli(["identify", branched_path]; stdout_io=out, stderr_io=err) == 0
    @test keys_in(String(take!(out))) == ["id", "topology_code", "skeleton_code"]
    @test PAI.run_cli(["compare", branched_path, branched_path]; stdout_io=out, stderr_io=err) == 0
    @test keys_in(String(take!(out))) == ["same_topology", "same_skeleton", "left", "right"]
    @test PAI.run_cli(["decode", "AB"]; stdout_io=out, stderr_io=err) == 0
    @test keys_in(String(take!(out))) == ["nodes", "edges"]

    diblock = "{\"blocks\":[{\"segment\":\"A\",\"ends\":[1]},{\"segment\":\"B\",\"ends\":[1]}]}"
    @test PAI.run_cli(["compare", "-", "-"]; stdin_io=IOBuffer(diblock),
                      stdout_io=out, stderr_io=err) == 2
    @test occursin("at most one input from stdin", String(take!(err)))
    @test PAI.run_cli(["compare", "-", branched_path]; stdin_io=IOBuffer(diblock),
                      stdout_io=out, stderr_io=err) == 0
    @test PAI.MiniJSON.parse_json(String(take!(out)))["left"]["topology_code"] == "AB"
end

@testset "read_edges and input validation" begin
    @test read_edges("1, 2, A; 2, 3, B") == [(1, 2, 'A'), (2, 3, 'B')]
    @test read_edges("1,2,A;2,3,B;") == [(1, 2, 'A'), (2, 3, 'B')]
    @test read_edges(" 1,2,A ;\n 2,3,B \n") == [(1, 2, 'A'), (2, 3, 'B')]
    @test_throws ArgumentError read_edges("1,2")
    @test_throws ArgumentError read_edges("1,x,A")
    @test_throws ArgumentError read_edges("1,2,AB")

    @test ct1(3, Any[(1, 2, 'A'), (2, 3, 'B')]) == "AB"
    @test ct1(Int32(3), [(1, 2, "A"), (2, 3, "B")]) == "AB"
    @test_throws ArgumentError ct1(true, Any[(1, 2, 'A')])
    @test occursin("unknown node", errmsg(() -> ct1(["x", "y", "z"], [("x", "q", "A"), ("y", "z", "B")])))
    @test_throws ArgumentError ct1(["x", "y"], [1])

    diblock = [Dict("segment" => "A", "ends" => [1]), Dict("segment" => "B", "ends" => [1])]
    @test identify(Dict("blocks" => diblock, "node_count" => 3))["topology_code"] == "AB"
    @test_throws ArgumentError identify(Dict("blocks" => diblock, "node_count" => "3"))
    @test_throws ArgumentError identify(Dict("blocks" => diblock, "node_count" => true))
    @test_throws ArgumentError identify(Dict("blocks" => diblock, "node_count" => 4))
    @test_throws ArgumentError identify(Dict("blocks" => "AB"))
    @test occursin("segment", errmsg(() -> identify(Dict("blocks" => [Dict("ends" => [1]), diblock[2]]))))
    @test_throws ArgumentError identify(Dict("nodes" => 3, "edges" => Any[Any[1, 2, "A"], Any[2, 3, "B"]]))
    @test_throws ArgumentError identify(Dict("nodes" => [1, 2, 3], "edges" => "1,2,A"))
    @test_throws ArgumentError identify(Dict("id" => "nothing-here"))
end

@testset "Reproduce the architecture atlas" begin
    rows = enumerate_atlas()
    @test length(rows) == length(unique(r.code for r in rows)) == 11499
    @test length(unique(r.skeleton for r in rows)) == 434
    @test [count(r -> r.M == m, rows) for m in 2:10] == [1,2,6,18,56,186,634,2272,8324]
    labels = (:linear,:star,:branch,:comb,:dendrimer,:unassigned)
    @test [count(r -> r.category == c, rows) for c in labels] == [9,548,3946,2172,312,4512]
    @test enumerate_atlas(3) == filter(r -> r.M == 3, rows)
    @test_throws ArgumentError enumerate_atlas(11)
    @test all(rows) do row
        nodes, edges = decode(row.code)
        length(edges) == row.M && topology_class(edges) == row.category &&
            ct1(length(nodes), edges; colored=false) == row.skeleton
    end
end

@testset "Graph and polymer exports" begin
    edges = Edge[(1,2,'B'),(2,3,'A')]
    g = gnn_tensors(edges; fractions=[0.3,0.7])
    @test vec(g.x) == [1,2,1]
    @test g.edge_index == [0 1 1 2; 1 2 0 1]
    @test g.edge_attr == Float32[0 1 .3; 1 0 .7; 0 1 .3; 1 0 .7]
    @test gnn_tensors(edges; index_base=1).edge_index == g.edge_index .+ 1
    @test_throws ArgumentError gnn_tensors(edges; fractions=[0.4,0.3])
    @test_throws ArgumentError gnn_tensors(edges; index_base=2)
    @test_throws ArgumentError polyorder_config(edges; chiN=Inf)
    @test_throws ArgumentError polyorder_config(decode("XX")[2]; chiN=20)
    mktempdir() do dir
        for code in ("AB","(2A.B)","(2A)B(2A)")
            path = write_polyorder(joinpath(dir,"system.json"), decode(code)[2]; chiN=12)
            data = PAI.MiniJSON.parse_json(read(path,String))
            blocks = only(data["components"])["blocks"]
            @test ct1(from_blocks(blocks)...) == code
            @test sum(b["length"] for b in blocks) ≈ 1
        end
    end
end

# Pkg.test installs Polymer. Keep the core suite runnable in a bare checkout.
if Base.find_package("Polymer") !== nothing
    include("polymer.jl")
end
