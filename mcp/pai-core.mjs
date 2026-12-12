import { identifyWithTrace, parseBlocks } from "../web/ct1.mjs";

export const PAI_VERSION = "0.1.0";
export const MAX_BLOCKS = 128;
export const MAX_BATCH_ITEMS = 200;

export const DEFAULT_API_BASE = (process.env.POLYORDER_API_BASE || "").trim();
export const DEFAULT_ATLAS_BASE = (
  process.env.POLYORDER_ATLAS_BASE || DEFAULT_API_BASE
).trim();

export const CT1_SPEC_MARKDOWN = `# PAI · CT1 Polymer Architecture Notation

CT1 encodes connected, acyclic single-chain A/B block copolymer architectures (including recursively branched trees) into canonical, human-readable strings:

- **Colored CT1** (\`topology_code\`, alphabet \`A\` / \`B\`): Canonical under vertex relabeling, spine reversal, and global \`A <-> B\` species exchange.
- **Uncolored CT1** (\`skeleton_code\`, alphabet \`X\`): Preserves exact connectivity and block counts without chemical species labels.

## Encoding Rules
1. Every block is an edge between two endpoints; degree-2 junctions (block boundaries) are preserved.
2. Choose candidate main chains passing through the maximum number of branch points (degree >= 3 vertices). Linear chains are encoded end to end.
3. Encode side arms recursively inside parentheses:
   - Consecutive letters follow one arm (e.g. \`(AA)\` = one arm of two consecutive A blocks).
   - Dots \`.\` separate parallel arms at the same junction (e.g. \`(A.B)\`).
   - Leading positive integers compress identical parallel arms (e.g. \`(2A)\` = two separate A arms, NOT \`(AA)\`).
4. Compare both spine directions (and global A/B swap for colored CT1); the lexicographically smallest string is canonical.

## Supported Inputs
- Connection table text: \`u,v,species\` or \`u,v,species,fraction\` (comma or whitespace separated, \`#\` comments allowed)
- JSON object with \`nodes\` and \`edges\`
- Polymer.jl \`blocks\` array (or single component object with \`blocks\`)
- Polyorder \`config.json\` containing a single component under \`system.components\`
- TAPD \`config.yml\` containing \`system.components[].blocks[]\`
- Lab database \`run_id\` (when \`POLYORDER_API_BASE\` is configured)

## Important Caveats
- Single-component only: For multi-component blends, extract and pass one component at a time.
- Fractions: Either supply \`length\`/\`fraction\` on every block (must be finite in \`(0, 1]\` summing to \`1 +/- 1e-6\`) or omit on all blocks.
- Species exchange: \`ab_swapped_for_canonical: true\` means the canonical CT1 swapped A/B labels, while \`fractions.A\` and \`fractions.B\` always reflect the original input labels.
- Endpoint typing: Integer \`1\` and string \`"1"\` are distinct junction IDs in Polymer records.
`;

export const PAI_EXAMPLES = [
  {
    id: "linear-ab",
    description: "Linear AB diblock copolymer with block fractions",
    expected_topology: "CT1-AB",
    expected_skeleton: "CT1-XX",
    input: {
      nodes: ["left", "junction", "right"],
      edges: [
        ["left", "junction", "A", 0.35],
        ["junction", "right", "B", 0.65],
      ],
    },
  },
  {
    id: "star-a2b",
    description: "3-arm miktoarm star (two A arms, one B arm)",
    expected_topology: "CT1-(2A.B)",
    expected_skeleton: "CT1-(3X)",
    input: "N1,N2,A,0.25\nN1,N3,A,0.25\nN1,N4,B,0.50",
  },
  {
    id: "branched-9-block",
    description: "Recursive 9-block tree with a branching side arm",
    expected_topology: "CT1-(2A)A(B(2A))B(A.B)",
    expected_skeleton: "CT1-(2X)X(X(2X))X(2X)",
    input: {
      nodes: ["N1", "N2", "N3", "N4", "N5", "N6", "N7", "N8", "N9", "N10"],
      edges: [
        ["N1", "N2", "A"],
        ["N1", "N3", "B"],
        ["N1", "N4", "B"],
        ["N2", "N5", "A"],
        ["N2", "N6", "A"],
        ["N3", "N7", "A"],
        ["N3", "N8", "B"],
        ["N4", "N9", "A"],
        ["N4", "N10", "A"],
      ],
    },
  },
  {
    id: "legacy-run-5922-yaml",
    description: "Legacy TAPD YAML configuration (database run 5922)",
    expected_topology: "CT1-(2A)B(A.B)",
    expected_skeleton: "CT1-(2X)X(2X)",
    input: `system:
  components:
    - type: BCP
      label: torus7
      blocks:
        - label: A1
          segment: A
          length: 0.15
          ends: [1]
        - label: A2
          segment: A
          length: 0.05
          ends: [1]
        - label: A3
          segment: A
          length: 0.05
          ends: [2]
        - label: B1
          segment: B
          length: 0.25
          ends: [1, 2]
        - label: B2
          segment: B
          length: 0.5
          ends: [2]`,
  },
];

function toInputText(raw) {
  if (typeof raw === "string") return raw;
  if (raw && typeof raw === "object") return JSON.stringify(raw);
  throw new Error("Input must be a non-empty string or JSON architecture object.");
}

function roundMetric(n) {
  return Number(n.toPrecision(10));
}

function buildAtlasUrls(topologyCode, skeletonCode) {
  const base = DEFAULT_ATLAS_BASE.replace(/\/+$/, "");
  const prefix = base ? `${base}/atlas/topology/` : "/atlas/topology/";
  return {
    topology: `${prefix}?match=exact&id=${encodeURIComponent(topologyCode)}`,
    skeleton: `${prefix}?match=exact&id=${encodeURIComponent(skeletonCode)}`,
  };
}

export function identifyFromInput(rawInput, { id = null } = {}) {
  const text = toInputText(rawInput);
  const parsed = parseBlocks(text);
  const traced = identifyWithTrace(parsed);
  const junctionCount = [...traced.graph.values()].filter((adj) => adj.size >= 3).length;
  const fractions = traced.fractions
    ? {
        total: roundMetric(traced.fractions.total),
        A: roundMetric(traced.fractions.A),
        B: roundMetric(traced.fractions.B),
      }
    : null;

  const result = {
    pai_version: PAI_VERSION,
    topology_code: traced.colored.code,
    skeleton_code: traced.skeleton.code,
    block_count: parsed.edges.length,
    node_count: traced.graph.size,
    junction_count: junctionCount,
    ab_swapped_for_canonical: Boolean(traced.colored.swap),
    fractions,
    spine_nodes: traced.colored.spine,
    atlas_urls: buildAtlasUrls(traced.colored.code, traced.skeleton.code),
  };
  if (id !== null && id !== undefined) {
    result.id = id;
  }
  return result;
}

export async function identifyByRunId(runId, { apiBase = DEFAULT_API_BASE } = {}) {
  const idStr = String(runId ?? "").trim();
  if (!/^[1-9]\d{0,17}$/.test(idStr)) {
    throw new Error("run_id must be a positive integer.");
  }
  const base = (apiBase ?? DEFAULT_API_BASE).trim().replace(/\/+$/, "");
  if (!base) {
    throw new Error(
      "POLYORDER_API_BASE is not configured; set it to your Polyorder workbench base URL to look up runs by ID."
    );
  }
  const url = `${base}/api/runs/${idStr}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  let response;
  try {
    response = await fetch(url, { signal: controller.signal });
  } catch (err) {
    throw new Error(
      `Unable to reach Polyorder database API at ${url}: ${err.name === "AbortError" ? "request timed out" : err.message}`
    );
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    throw new Error(
      response.status === 404
        ? `Database run ${idStr} was not found.`
        : `Database API returned HTTP ${response.status} for run ${idStr}.`
    );
  }
  const record = await response.json();
  if (!record || String(record.id) !== idStr) {
    throw new Error(`Database did not return a valid record for run ${idStr}.`);
  }
  if (!record.config || !Object.keys(record.config).length) {
    throw new Error(`Run ${idStr} does not contain a readable Polymer configuration.`);
  }
  const result = identifyFromInput(record.config, { id: Number(idStr) });
  result.source = {
    type: "polyorder_run",
    run_id: Number(idStr),
    record_url: url,
  };
  return result;
}

export async function identifyArchitecture({ input, run_id, id, apiBase } = {}) {
  const hasInput = input !== undefined && input !== null && input !== "";
  const hasRunId = run_id !== undefined && run_id !== null && run_id !== "";
  if (hasInput && hasRunId) {
    throw new Error("Provide either 'input' or 'run_id', not both.");
  }
  if (!hasInput && !hasRunId) {
    throw new Error("Either 'input' or 'run_id' is required.");
  }
  if (hasRunId) {
    return await identifyByRunId(run_id, { apiBase });
  }
  return identifyFromInput(input, { id });
}

export function compareArchitectures({ left, right } = {}) {
  if (left === undefined || right === undefined) {
    throw new Error("Both 'left' and 'right' architecture inputs are required.");
  }
  const leftResult = identifyFromInput(left);
  const rightResult = identifyFromInput(right);
  return {
    pai_version: PAI_VERSION,
    same_topology: leftResult.topology_code === rightResult.topology_code,
    same_skeleton: leftResult.skeleton_code === rightResult.skeleton_code,
    left: leftResult,
    right: rightResult,
  };
}

/**
 * Faithful JS port of PAI.CT1.decode (src/CT1.jl) with block-count guard.
 */
export function decodeCT1(code) {
  if (typeof code !== "string") {
    throw new Error("CT1 code must be a string.");
  }
  const str = code.trim();
  if (!str.startsWith("CT1-") || str.length < 5) {
    throw new Error("Invalid CT1 notation: must start with 'CT1-'.");
  }
  const body = str.slice(4);
  const isSkeleton = body.includes("X");
  if (isSkeleton && (body.includes("A") || body.includes("B"))) {
    throw new Error("Invalid CT1 notation: cannot mix 'X' with 'A'/'B'.");
  }
  const alphabet = isSkeleton ? "X" : "AB";
  const fullRe = new RegExp(`^CT1-[${alphabet}0-9().]+$`);
  if (!fullRe.test(str)) {
    throw new Error("Invalid CT1 notation: contains unsupported characters.");
  }

  const blockRe = new RegExp(`^[${alphabet}]+$`);
  const countRe = /^[1-9][0-9]*$/;
  const tokRe = new RegExp(`[${alphabet}]+|[0-9]+|[().]`, "g");
  const tokens = body.match(tokRe) || [];
  if (!tokens.length) {
    throw new Error("Invalid CT1 notation: empty body.");
  }

  let pos = 0;
  const peek = () => (pos < tokens.length ? tokens[pos] : null);
  function take(pattern) {
    const tok = peek();
    if (tok === null || !pattern.test(tok)) {
      throw new Error(`Invalid CT1 notation near token '${tok ?? "EOF"}'.`);
    }
    pos += 1;
    return tok;
  }

  function parseGroup() {
    take(/^\($/);
    const arms = [];
    while (true) {
      const tok = peek();
      const count = tok !== null && /^\d+$/.test(tok) ? Number(take(countRe)) : 1;
      if (!Number.isSafeInteger(count) || count < 1 || count > MAX_BLOCKS) {
        throw new Error(`Invalid repetition count in CT1 notation (must be 1..${MAX_BLOCKS}).`);
      }
      const word = take(blockRe);
      const children = peek() === "(" ? parseGroup() : [];
      arms.push({ count, word, children });
      if (peek() !== ".") break;
      take(/^\.$/);
    }
    take(/^\)$/);
    return arms;
  }

  const edges = [];
  function addPath(start, word) {
    let cur = start;
    for (const species of word) {
      if (edges.length >= MAX_BLOCKS) {
        throw new Error(`Decoded architecture exceeds maximum of ${MAX_BLOCKS} blocks.`);
      }
      const nxt = edges.length + 2;
      edges.push([cur, nxt, species]);
      cur = nxt;
    }
    return cur;
  }

  function addArms(start, arms) {
    for (const { count, word, children } of arms) {
      for (let i = 0; i < count; i += 1) {
        const tip = addPath(start, word);
        addArms(tip, children);
      }
    }
  }

  let site = 1;
  if (peek() !== "(") {
    addPath(site, take(blockRe));
  } else {
    while (true) {
      addArms(site, parseGroup());
      if (peek() === null) break;
      site = addPath(site, take(blockRe));
    }
  }
  if (peek() !== null) {
    throw new Error("Invalid CT1 notation: unexpected trailing tokens.");
  }

  const nodes = Array.from({ length: edges.length + 1 }, (_, i) => i + 1);
  const degrees = new Map(nodes.map((n) => [n, 0]));
  for (const [u, v] of edges) {
    degrees.set(u, degrees.get(u) + 1);
    degrees.set(v, degrees.get(v) + 1);
  }
  const junctionCount = [...degrees.values()].filter((d) => d >= 3).length;

  // Verify round-trip canonical code when A/B colored (or X-only skeleton via dummy A)
  const checkEdges = isSkeleton ? edges.map(([u, v]) => [u, v, "A"]) : edges;
  const check = identifyWithTrace({ nodes, edges: checkEdges });
  const canonicalCode = isSkeleton ? check.skeleton.code : check.colored.code;

  return {
    pai_version: PAI_VERSION,
    input_code: str,
    is_skeleton: isSkeleton,
    canonical_code: canonicalCode,
    is_canonical_input: canonicalCode === str,
    block_count: edges.length,
    node_count: nodes.length,
    junction_count: junctionCount,
    nodes,
    edges,
  };
}

export function batchIdentify({ items } = {}) {
  if (!Array.isArray(items) || !items.length) {
    throw new Error("'items' must be a non-empty array.");
  }
  if (items.length > MAX_BATCH_ITEMS) {
    throw new Error(`Batch size exceeds limit of ${MAX_BATCH_ITEMS} items.`);
  }

  const results = [];
  const topologyCounts = new Map();
  const skeletonCounts = new Map();
  let succeeded = 0;
  let failed = 0;

  for (const [index, entry] of items.entries()) {
    const itemId =
      entry && typeof entry === "object" && !Array.isArray(entry) && "id" in entry
        ? entry.id
        : index;
    const raw =
      entry && typeof entry === "object" && !Array.isArray(entry) && "input" in entry
        ? entry.input
        : entry;
    try {
      const identified = identifyFromInput(raw, { id: itemId });
      succeeded += 1;
      topologyCounts.set(
        identified.topology_code,
        (topologyCounts.get(identified.topology_code) || 0) + 1
      );
      skeletonCounts.set(
        identified.skeleton_code,
        (skeletonCounts.get(identified.skeleton_code) || 0) + 1
      );
      results.push({ ok: true, ...identified });
    } catch (err) {
      failed += 1;
      results.push({
        ok: false,
        id: itemId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const sortCounts = (map) =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([code, count]) => ({ code, count }));

  return {
    pai_version: PAI_VERSION,
    summary: {
      total: items.length,
      succeeded,
      failed,
      unique_topologies: topologyCounts.size,
      unique_skeletons: skeletonCounts.size,
      topology_counts: sortCounts(topologyCounts),
      skeleton_counts: sortCounts(skeletonCounts),
    },
    results,
  };
}
