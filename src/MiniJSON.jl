module MiniJSON

export parse_json, to_json, OrderedDict

"""Minimal insertion-ordered dictionary so JSON output keeps a stable field order."""
struct OrderedDict{K,V} <: AbstractDict{K,V}
    keys::Vector{K}
    vals::Dict{K,V}
end
OrderedDict{K,V}() where {K,V} = OrderedDict{K,V}(K[], Dict{K,V}())
function OrderedDict{K,V}(pairs::Pair...) where {K,V}
    d = OrderedDict{K,V}()
    for (k, v) in pairs
        d[k] = v
    end
    return d
end
Base.length(d::OrderedDict) = length(d.keys)
Base.haskey(d::OrderedDict, k) = haskey(d.vals, k)
Base.get(d::OrderedDict, k, default) = get(d.vals, k, default)
Base.getindex(d::OrderedDict, k) = d.vals[k]
function Base.setindex!(d::OrderedDict, v, k)
    haskey(d.vals, k) || push!(d.keys, k)
    d.vals[k] = v
    return d
end
function Base.iterate(d::OrderedDict, i::Int=1)
    i > length(d.keys) && return nothing
    k = d.keys[i]
    return (k => d.vals[k], i + 1)
end

mutable struct Parser
    bytes::Vector{UInt8}
    pos::Int
end

function _skip_ws!(p::Parser)
    n = length(p.bytes)
    while p.pos <= n
        b = p.bytes[p.pos]
        if b == 0x20 || b == 0x09 || b == 0x0a || b == 0x0d
            p.pos += 1
        else
            break
        end
    end
end

function _hex4(p::Parser)
    p.pos + 3 <= length(p.bytes) || throw(ArgumentError("invalid unicode escape"))
    code = UInt32(0)
    for k in 0:3
        b = p.bytes[p.pos + k]
        digit = 0x30 <= b <= 0x39 ? b - 0x30 :
                0x61 <= b <= 0x66 ? b - 0x57 :
                0x41 <= b <= 0x46 ? b - 0x37 :
                throw(ArgumentError("invalid unicode escape"))
        code = (code << 4) | digit
    end
    p.pos += 4
    return code
end

function _parse_string!(p::Parser)
    p.pos += 1 # skip opening '"'
    buf = IOBuffer()
    n = length(p.bytes)
    while p.pos <= n
        b = p.bytes[p.pos]
        if b == 0x22 # '"'
            p.pos += 1
            return String(take!(buf))
        elseif b == 0x5c # '\\'
            p.pos += 1
            p.pos <= n || throw(ArgumentError("unterminated escape sequence"))
            esc = p.bytes[p.pos]
            p.pos += 1
            if esc == 0x22
                write(buf, '"')
            elseif esc == 0x5c
                write(buf, '\\')
            elseif esc == 0x2f
                write(buf, '/')
            elseif esc == 0x62
                write(buf, '\b')
            elseif esc == 0x66
                write(buf, '\f')
            elseif esc == 0x6e
                write(buf, '\n')
            elseif esc == 0x72
                write(buf, '\r')
            elseif esc == 0x74
                write(buf, '\t')
            elseif esc == 0x75 # \uXXXX
                code = _hex4(p)
                if 0xD800 <= code <= 0xDBFF
                    # surrogate pair: a high surrogate must be followed by \u + low surrogate
                    (p.pos + 1 <= n && p.bytes[p.pos] == 0x5c && p.bytes[p.pos + 1] == 0x75) ||
                        throw(ArgumentError("invalid surrogate pair"))
                    p.pos += 2
                    low = _hex4(p)
                    0xDC00 <= low <= 0xDFFF || throw(ArgumentError("invalid surrogate pair"))
                    code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00)
                elseif 0xDC00 <= code <= 0xDFFF
                    throw(ArgumentError("unpaired low surrogate in JSON string"))
                end
                write(buf, Char(code))
            else
                throw(ArgumentError("invalid escape character"))
            end
        elseif b < 0x20
            throw(ArgumentError("unescaped control character in JSON string"))
        else
            write(buf, b)
            p.pos += 1
        end
    end
    throw(ArgumentError("unterminated JSON string"))
end

function _parse_number!(p::Parser)
    start = p.pos
    n = length(p.bytes)
    is_float = false
    if p.pos <= n && p.bytes[p.pos] == 0x2d # '-'
        p.pos += 1
    end
    digits_start = p.pos
    while p.pos <= n && 0x30 <= p.bytes[p.pos] <= 0x39
        p.pos += 1
    end
    p.pos > digits_start || throw(ArgumentError("invalid JSON number"))
    (p.bytes[digits_start] == 0x30 && p.pos - digits_start > 1) &&
        throw(ArgumentError("leading zeros are not allowed in JSON numbers"))
    if p.pos <= n && p.bytes[p.pos] == 0x2e # '.'
        is_float = true
        p.pos += 1
        frac_start = p.pos
        while p.pos <= n && 0x30 <= p.bytes[p.pos] <= 0x39
            p.pos += 1
        end
        p.pos > frac_start || throw(ArgumentError("invalid JSON fraction"))
    end
    if p.pos <= n && (p.bytes[p.pos] == 0x65 || p.bytes[p.pos] == 0x45) # e/E
        is_float = true
        p.pos += 1
        if p.pos <= n && (p.bytes[p.pos] == 0x2b || p.bytes[p.pos] == 0x2d)
            p.pos += 1
        end
        exp_start = p.pos
        while p.pos <= n && 0x30 <= p.bytes[p.pos] <= 0x39
            p.pos += 1
        end
        p.pos > exp_start || throw(ArgumentError("invalid JSON exponent"))
    end
    raw = String(p.bytes[start:(p.pos - 1)])
    is_float && return parse(Float64, raw)
    value = tryparse(Int, raw)
    value === nothing && throw(ArgumentError("JSON integer out of range: $(raw)"))
    return value
end

function _parse_array!(p::Parser)
    p.pos += 1 # skip '['
    arr = Any[]
    _skip_ws!(p)
    if p.pos <= length(p.bytes) && p.bytes[p.pos] == 0x5d # ']'
        p.pos += 1
        return arr
    end
    while true
        push!(arr, _parse_value!(p))
        _skip_ws!(p)
        p.pos <= length(p.bytes) || throw(ArgumentError("unterminated JSON array"))
        b = p.bytes[p.pos]
        if b == 0x5d # ']'
            p.pos += 1
            return arr
        elseif b == 0x2c # ','
            p.pos += 1
        else
            throw(ArgumentError("expected ',' or ']' in JSON array"))
        end
    end
end

function _parse_object!(p::Parser)
    p.pos += 1 # skip '{'
    obj = Dict{String,Any}()
    _skip_ws!(p)
    if p.pos <= length(p.bytes) && p.bytes[p.pos] == 0x7d # '}'
        p.pos += 1
        return obj
    end
    while true
        _skip_ws!(p)
        (p.pos <= length(p.bytes) && p.bytes[p.pos] == 0x22) ||
            throw(ArgumentError("expected string key in JSON object"))
        key = _parse_string!(p)
        _skip_ws!(p)
        (p.pos <= length(p.bytes) && p.bytes[p.pos] == 0x3a) ||
            throw(ArgumentError("expected ':' after key in JSON object"))
        p.pos += 1
        obj[key] = _parse_value!(p)
        _skip_ws!(p)
        p.pos <= length(p.bytes) || throw(ArgumentError("unterminated JSON object"))
        b = p.bytes[p.pos]
        if b == 0x7d # '}'
            p.pos += 1
            return obj
        elseif b == 0x2c # ','
            p.pos += 1
        else
            throw(ArgumentError("expected ',' or '}' in JSON object"))
        end
    end
end

function _match_literal!(p::Parser, lit::String)
    bs = codeunits(lit)
    len = length(bs)
    p.pos + len - 1 <= length(p.bytes) || throw(ArgumentError("unexpected end of JSON"))
    for i in 1:len
        p.bytes[p.pos + i - 1] == bs[i] || throw(ArgumentError("invalid JSON literal"))
    end
    p.pos += len
end

function _parse_value!(p::Parser)
    _skip_ws!(p)
    p.pos <= length(p.bytes) || throw(ArgumentError("unexpected end of JSON"))
    b = p.bytes[p.pos]
    if b == 0x7b # '{'
        return _parse_object!(p)
    elseif b == 0x5b # '['
        return _parse_array!(p)
    elseif b == 0x22 # '"'
        return _parse_string!(p)
    elseif b == 0x74 # 't'
        _match_literal!(p, "true")
        return true
    elseif b == 0x66 # 'f'
        _match_literal!(p, "false")
        return false
    elseif b == 0x6e # 'n'
        _match_literal!(p, "null")
        return nothing
    elseif b == 0x2d || (0x30 <= b <= 0x39)
        return _parse_number!(p)
    else
        throw(ArgumentError("unexpected character in JSON"))
    end
end

function parse_json(text::AbstractString)
    bytes = Vector{UInt8}(codeunits(String(text)))
    pos = (length(bytes) >= 3 && bytes[1] == 0xef && bytes[2] == 0xbb && bytes[3] == 0xbf) ? 4 : 1
    p = Parser(bytes, pos)
    val = _parse_value!(p)
    _skip_ws!(p)
    p.pos == length(p.bytes) + 1 || throw(ArgumentError("trailing data after JSON value"))
    return val
end

function _write_json_string(io::IO, s::AbstractString)
    write(io, '"')
    for c in s
        if c == '"'
            write(io, "\\\"")
        elseif c == '\\'
            write(io, "\\\\")
        elseif c == '\b'
            write(io, "\\b")
        elseif c == '\f'
            write(io, "\\f")
        elseif c == '\n'
            write(io, "\\n")
        elseif c == '\r'
            write(io, "\\r")
        elseif c == '\t'
            write(io, "\\t")
        elseif codepoint(c) < 0x20 || codepoint(c) > 0x7e
            cp = codepoint(c)
            if cp <= 0xffff
                write(io, "\\u", lpad(string(cp; base=16), 4, '0'))
            else
                cp2 = cp - 0x10000
                hi = 0xD800 + (cp2 >> 10)
                lo = 0xDC00 + (cp2 & 0x3ff)
                write(io, "\\u", lpad(string(hi; base=16), 4, '0'),
                          "\\u", lpad(string(lo; base=16), 4, '0'))
            end
        else
            write(io, c)
        end
    end
    write(io, '"')
end

function _write_json(io::IO, val, indent::Int, level::Int)
    if val === nothing
        write(io, "null")
    elseif val isa Bool
        write(io, val ? "true" : "false")
    elseif val isa Integer
        print(io, val)
    elseif val isa AbstractFloat
        isfinite(val) || throw(ArgumentError("cannot serialize non-finite float to JSON"))
        print(io, val)
    elseif val isa Char
        _write_json_string(io, string(val))
    elseif val isa AbstractString
        _write_json_string(io, val)
    elseif val isa AbstractVector || val isa Tuple
        items = collect(val)
        if isempty(items)
            write(io, "[]")
            return
        end
        write(io, "[\n")
        pad = " "^(indent * (level + 1))
        for (i, item) in enumerate(items)
            write(io, pad)
            _write_json(io, item, indent, level + 1)
            write(io, i < length(items) ? ",\n" : "\n")
        end
        write(io, " "^(indent * level), "]")
    elseif val isa AbstractDict
        pairs_list = collect(val)
        if isempty(pairs_list)
            write(io, "{}")
            return
        end
        write(io, "{\n")
        pad = " "^(indent * (level + 1))
        for (i, (k, v)) in enumerate(pairs_list)
            write(io, pad)
            _write_json_string(io, string(k))
            write(io, ": ")
            _write_json(io, v, indent, level + 1)
            write(io, i < length(pairs_list) ? ",\n" : "\n")
        end
        write(io, " "^(indent * level), "}")
    else
        throw(ArgumentError("unsupported JSON type: $(typeof(val))"))
    end
end

function to_json(val; indent::Int=2)
    buf = IOBuffer()
    _write_json(buf, val, indent, 0)
    return String(take!(buf))
end

end
