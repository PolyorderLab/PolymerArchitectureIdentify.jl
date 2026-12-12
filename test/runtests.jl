using PolymerArchitectureIdentify
using Test

const ROOT = dirname(@__DIR__)

@testset "PAI CT1" begin
    @test PAI === PolymerArchitectureIdentify
    @test ct1(3, read_edges("1,2,A;2,3,B")) == "CT1-AB"
    @test ct1(3, read_edges("1,2,A;2,3,B"); colored=false) == "CT1-XX"
    @test ct1(["left", "joint", "right"],
              [("left", "joint", "A"), ("joint", "right", "B")]) == "CT1-AB"
    edges = [(2, 1, 'A'), (1, 8, 'B'), (1, 5, 'B'), (2, 3, 'A'), (2, 4, 'A'),
             (8, 9, 'A'), (8, 10, 'B'), (5, 6, 'A'), (5, 7, 'A')]
    @test ct1(10, edges) == "CT1-(2A)A(B(2A))B(A.B)"
    swapped = [(11 - v, 11 - u, c == 'A' ? 'B' : 'A') for (u, v, c) in reverse(edges)]
    @test ct1(10, swapped) == ct1(10, edges)
    @test ct1(10, swapped; colored=false) == ct1(10, edges; colored=false)
    @test_throws ArgumentError ct1(4, [(1, 2, 'A'), (2, 3, 'B'), (3, 1, 'A')])
    @test_throws ArgumentError ct1(3, [(1, 2, 'A'), (2, 1, 'B')])
end

@testset "PAI Decode & Round-Trip" begin
    code = "CT1-(2A)A(B(2A))B(A.B)"
    nodes, edges = decode(code)
    @test length(nodes) == 10
    @test ct1(nodes, edges) == code
    @test ct1(length(nodes), edges) == code
    skel = ct1(nodes, edges; colored=false)
    @test skel == "CT1-(2X)X(X(2X))X(2X)"
    snodes, sedges = decode(skel)
    @test ct1(snodes, sedges; colored=false) == skel

    lnodes, ledges = decode("CT1-AB")
    @test lnodes == [1, 2, 3]
    @test ledges == [(1, 2, 'A'), (2, 3, 'B')]
    @test ct1(lnodes, ledges) == "CT1-AB"

    @test_throws ArgumentError decode("CT1-AX")
    @test_throws ArgumentError decode("CT1-0A")
    @test_throws ArgumentError decode("BAD-AB")
end

@testset "PAI Adapters & Identify" begin
    blocks = [Dict("segment" => "A", "ends" => [1]),
              Dict("segment" => "B", "ends" => [1])]
    @test identify(Dict("blocks" => blocks))["topology_code"] == "CT1-AB"

    mixed = [Dict("segment" => "A", "ends" => [1]),
             Dict("segment" => "B", "ends" => ["1"])]
    @test_throws ArgumentError identify(Dict("blocks" => mixed))

    linear_path = joinpath(ROOT, "examples", "linear-ab.json")
    branched_path = joinpath(ROOT, "examples", "branched-ab.json")
    linear_res = identify(PAI.MiniJSON.parse_json(read(linear_path, String)))
    @test linear_res["id"] == "linear-ab"
    @test linear_res["topology_code"] == "CT1-AB"
    @test linear_res["skeleton_code"] == "CT1-XX"

    branched_res = identify(PAI.MiniJSON.parse_json(read(branched_path, String)))
    @test branched_res["id"] == "branched-ab"
    @test branched_res["topology_code"] == "CT1-(2A)A(B(2A))B(A.B)"
    @test branched_res["skeleton_code"] == "CT1-(2X)X(X(2X))X(2X)"
end

@testset "PAI CLI" begin
    linear_path = joinpath(ROOT, "examples", "linear-ab.json")
    branched_path = joinpath(ROOT, "examples", "branched-ab.json")

    out = IOBuffer()
    err = IOBuffer()
    @test PAI.run_cli(["identify", branched_path]; stdout_io=out, stderr_io=err) == 0
    parsed = PAI.MiniJSON.parse_json(String(take!(out)))
    @test parsed["topology_code"] == "CT1-(2A)A(B(2A))B(A.B)"
    @test isempty(String(take!(err)))

    # stdin identify
    stdin_buf = IOBuffer(read(linear_path, String))
    @test PAI.run_cli(["identify", "-"]; stdin_io=stdin_buf, stdout_io=out, stderr_io=err) == 0
    parsed_stdin = PAI.MiniJSON.parse_json(String(take!(out)))
    @test parsed_stdin["topology_code"] == "CT1-AB"

    # compare
    @test PAI.run_cli(["compare", linear_path, branched_path]; stdout_io=out, stderr_io=err) == 0
    cmp_res = PAI.MiniJSON.parse_json(String(take!(out)))
    @test cmp_res["same_topology"] == false
    @test cmp_res["same_skeleton"] == false

    # decode
    @test PAI.run_cli(["decode", "CT1-AB"]; stdout_io=out, stderr_io=err) == 0
    dec_res = PAI.MiniJSON.parse_json(String(take!(out)))
    @test dec_res["nodes"] == [1, 2, 3]
    @test dec_res["edges"] == Any[Any[1, 2, "A"], Any[2, 3, "B"]]

    # invalid code returns exit code 2
    @test PAI.run_cli(["decode", "CT1-AX"]; stdout_io=out, stderr_io=err) == 2
    @test occursin("pai:", String(take!(err)))
end
