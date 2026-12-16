using PolymerArchitectureIdentify

println("M\tskeleton\tcategory\tcode")
for row in enumerate_atlas()
    println(row.M, '\t', row.skeleton, '\t', row.category, '\t', row.code)
end
