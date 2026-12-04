"""PAI graph recognition for block-copolymer trees."""

from .adapters import from_blocks
from .ct1 import caterpillar_code as ct1, decode_caterpillar_code as decode

__all__ = ["ct1", "decode", "from_blocks", "identify"]


def identify(record):
    """Recognize one JSON-compatible record in both CT1 modes."""
    if not isinstance(record, dict):
        raise ValueError("expected an architecture object")
    if "blocks" in record:
        nodes, edges = from_blocks(record["blocks"], record.get("node_count"))
    else:
        nodes, edges = record["nodes"], record["edges"]
    topology = ct1(nodes, edges)
    if topology is None:
        raise ValueError("a polymer must contain at least one A/B block")
    return {"id": record.get("id", record.get("architecture_id")),
            "topology_code": topology, "skeleton_code": ct1(nodes, edges, colored=False)}
