import json
import unittest
from pathlib import Path

from pai import ct1, decode, identify

ROOT = Path(__file__).resolve().parents[1]


class PAITest(unittest.TestCase):
    def test_numeric_legacy_junctions(self):
        blocks = [{"segment": "A", "ends": [1]}, {"segment": "B", "ends": [1]}]
        self.assertEqual(identify({"blocks": blocks})["topology_code"], "CT1-AB")
        blocks[1]["ends"] = ["1"]
        with self.assertRaises(ValueError):
            identify({"blocks": blocks})

    def test_recursive_example_round_trip(self):
        record = json.loads((ROOT / "examples" / "branched-ab.json").read_text())
        result = identify(record)
        code = result["topology_code"]
        self.assertEqual(code, "CT1-(2A)A(B(2A))B(A.B)")
        nodes, edges = decode(code)
        self.assertEqual(ct1(nodes, edges), code)
        self.assertEqual(ct1(nodes, edges, colored=False), result["skeleton_code"])
        self.assertEqual(ct1(*decode(result["skeleton_code"]), colored=False),
                         result["skeleton_code"])
        n = len(nodes)
        relabeled = [(n-v, n-u, {"A":"B", "B":"A"}[c])
                     for u, v, c in reversed(edges)]
        self.assertEqual(ct1(range(1, len(nodes)+1), relabeled), code)

    def test_same_skeleton(self):
        nodes = [0, 1, 2, 3]
        left = [(0, 1, "A"), (0, 2, "A"), (0, 3, "A")]
        right = [(0, 1, "A"), (0, 2, "A"), (0, 3, "B")]
        self.assertNotEqual(ct1(nodes, left), ct1(nodes, right))
        self.assertEqual(ct1(nodes, left, colored=False), "CT1-(3X)")
        self.assertEqual(ct1(nodes, right, colored=False), "CT1-(3X)")

    def test_invalid_graph_and_code(self):
        with self.assertRaises(ValueError):
            ct1([0, 1, 2, 3], [(0, 1, "A"), (1, 2, "A"), (2, 0, "B")])
        with self.assertRaises(ValueError):
            decode("CT1-AX")
