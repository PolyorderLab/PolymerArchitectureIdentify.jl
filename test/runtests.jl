using PAI
using Test

@testset "PAI CT1" begin
    @test ct1(3, read_edges("1,2,A;2,3,B")) == "CT1-AB"
    @test ct1(3, read_edges("1,2,A;2,3,B"); colored=false) == "CT1-XX"
    @test ct1(["left","joint","right"],
              [("left","joint","A"),("joint","right","B")]) == "CT1-AB"
    edges = [(2,1,'A'), (1,8,'B'), (1,5,'B'), (2,3,'A'), (2,4,'A'),
             (8,9,'A'), (8,10,'B'), (5,6,'A'), (5,7,'A')]
    @test ct1(10, edges) == "CT1-(2A)A(B(2A))B(A.B)"
    swapped = [(11-v, 11-u, c == 'A' ? 'B' : 'A') for (u,v,c) in reverse(edges)]
    @test ct1(10, swapped) == ct1(10, edges)
    @test ct1(10, swapped; colored=false) == ct1(10, edges; colored=false)
    @test_throws ArgumentError ct1(4, [(1,2,'A'),(2,3,'B'),(3,1,'A')])
    @test_throws ArgumentError ct1(3, [(1,2,'A'),(2,1,'B')])
end
