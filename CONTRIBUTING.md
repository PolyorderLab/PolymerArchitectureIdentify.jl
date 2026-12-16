# Contributing to PolymerArchitectureIdentify.jl

Use [GitHub Issues](https://github.com/PolyorderLab/PolymerArchitectureIdentify.jl/issues)
for support, bugs and feature requests. Include the package revision, OS,
Julia or Node version, minimal synthetic input, expected result and observed
output. Omit credentials, private endpoints and unpublished data. Report
sensitive issues privately to the maintainers.

Branch from main. From the root with Julia 1.10+ and Node.js 20 or 22, run:

~~~sh
julia --project=. test/runtests.jl
npm test
~~~

The tests are self-contained and require no lab database. For CT1 changes,
explain the equivalence relation, add regression cases and test both Julia
and browser implementations. For atlas changes, explain any count differences.

Open a pull request with motivation, relevant issue, tests and documentation.
Describe compatibility implications for stored identifiers. Maintainers review
changes and decide on merges and releases. Contributions use the MIT license.
