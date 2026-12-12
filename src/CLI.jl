module CLI

using ..CT1: ct1, decode
using ..Adapters: from_blocks
using ..MiniJSON: parse_json, to_json, OrderedDict

export identify, run_cli

function _get_field(record::AbstractDict, name::String, default=nothing)
    if haskey(record, name)
        return record[name]
    elseif haskey(record, Symbol(name))
        return record[Symbol(name)]
    end
    return default
end

_has_field(record::AbstractDict, name::String) =
    haskey(record, name) || haskey(record, Symbol(name))

"""Recognize one JSON-compatible record in both CT1 modes."""
function identify(record)
    record isa AbstractDict || throw(ArgumentError("expected an architecture object"))
    nodes, edges = if _has_field(record, "blocks")
        from_blocks(_get_field(record, "blocks"); node_count=_get_field(record, "node_count"))
    else
        (_has_field(record, "nodes") && _has_field(record, "edges")) ||
            throw(ArgumentError("expected an architecture with nodes/edges or blocks"))
        nodes = _get_field(record, "nodes")
        edges = _get_field(record, "edges")
        nodes isa AbstractVector ||
            throw(ArgumentError("nodes must be a list of node IDs"))
        edges isa AbstractVector ||
            throw(ArgumentError("edges must be a list of [u, v, species] blocks"))
        (nodes, edges)
    end
    topology = ct1(nodes, edges; colored=true)
    skeleton = ct1(nodes, edges; colored=false)
    id_val = _has_field(record, "id") ? _get_field(record, "id") : _get_field(record, "architecture_id")
    return OrderedDict{String,Any}(
        "id" => id_val,
        "topology_code" => topology,
        "skeleton_code" => skeleton,
    )
end

function _read_json(path::AbstractString, stdin_io::IO)
    text = path == "-" ? read(stdin_io, String) : read(path, String)
    return parse_json(text)
end

const USAGE = """
usage: pai {identify,compare,decode} ...

Command-line recognition and decoding of CT1 (Julia).

commands:
  identify <input>        encode one JSON record or an array (- for stdin)
  compare <left> <right>  compare two JSON records
  decode <code>           recover a connection table from CT1
"""

function run_cli(args::AbstractVector{<:AbstractString}=ARGS;
                 stdin_io::IO=stdin, stdout_io::IO=stdout, stderr_io::IO=stderr)
    if isempty(args) || args[1] in ("-h", "--help")
        print(stdout_io, USAGE)
        return isempty(args) ? 2 : 0
    end
    cmd = args[1]
    rest = args[2:end]
    try
        result = if cmd == "identify"
            length(rest) == 1 || throw(ArgumentError("identify requires exactly one <input> argument"))
            data = _read_json(rest[1], stdin_io)
            data isa AbstractVector ? [identify(record) for record in data] : identify(data)
        elseif cmd == "compare"
            length(rest) == 2 || throw(ArgumentError("compare requires <left> and <right> arguments"))
            count(==("-"), rest) <= 1 ||
                throw(ArgumentError("compare can read at most one input from stdin (-)"))
            left = identify(_read_json(rest[1], stdin_io))
            right = identify(_read_json(rest[2], stdin_io))
            OrderedDict{String,Any}(
                "same_topology" => left["topology_code"] == right["topology_code"],
                "same_skeleton" => left["skeleton_code"] == right["skeleton_code"],
                "left" => left,
                "right" => right,
            )
        elseif cmd == "decode"
            length(rest) == 1 || throw(ArgumentError("decode requires exactly one <code> argument"))
            nodes, edges = decode(rest[1])
            OrderedDict{String,Any}(
                "nodes" => nodes,
                "edges" => [[u, v, string(c)] for (u, v, c) in edges],
            )
        else
            throw(ArgumentError("unknown command: $(cmd)"))
        end
        println(stdout_io, to_json(result))
        return 0
    catch exc
        msg = exc isa ArgumentError ? exc.msg : sprint(showerror, exc)
        println(stderr_io, "pai: ", msg)
        return 2
    end
end

end
