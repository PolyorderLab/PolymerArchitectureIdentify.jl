"""Command-line recognition and decoding of CT1."""
import argparse
import json
import sys
from pathlib import Path

from . import decode, identify


def read_json(path):
    if path == "-":
        return json.load(sys.stdin)
    with Path(path).open(encoding="utf-8-sig") as stream:
        return json.load(stream)


def main(argv=None):
    parser = argparse.ArgumentParser(prog="pai", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    recognize = commands.add_parser("identify", help="encode one JSON record or an array")
    recognize.add_argument("input", help="JSON file or - for stdin")
    compare = commands.add_parser("compare", help="compare two JSON records")
    compare.add_argument("left")
    compare.add_argument("right")
    decoder = commands.add_parser("decode", help="recover a connection table from CT1")
    decoder.add_argument("code")
    args = parser.parse_args(argv)
    try:
        if args.command == "identify":
            data = read_json(args.input)
            result = [identify(record) for record in data] if isinstance(data, list) else identify(data)
        elif args.command == "compare":
            left, right = identify(read_json(args.left)), identify(read_json(args.right))
            result = {"same_topology": left["topology_code"] == right["topology_code"],
                      "same_skeleton": left["skeleton_code"] == right["skeleton_code"],
                      "left": left, "right": right}
        else:
            nodes, edges = decode(args.code)
            result = {"nodes": list(nodes), "edges": edges}
    except (ValueError, KeyError, TypeError, OSError) as exc:
        parser.exit(2, f"pai: {exc}\n")
    print(json.dumps(result, ensure_ascii=True, indent=2))
    return 0
