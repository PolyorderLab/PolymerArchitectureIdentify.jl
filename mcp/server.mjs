#!/usr/bin/env node
/**
 * PAI (Polymer Architecture Identify) MCP Server
 * Zero external runtime dependencies (Node.js >= 20).
 *
 * Transports:
 *   - stdio (default):  node mcp/server.mjs
 *   - Streamable HTTP:  node mcp/server.mjs --http [--host 127.0.0.1] [--port 3100]
 */

import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import {
  CT1_SPEC_MARKDOWN,
  PAI_EXAMPLES,
  PAI_VERSION,
  batchIdentify,
  compareArchitectures,
  decodeCT1,
  identifyArchitecture,
} from "./pai-core.mjs";

const SERVER_INFO = {
  name: "pai-mcp",
  version: PAI_VERSION,
};

const SUPPORTED_PROTOCOL_VERSIONS = ["2025-03-26", "2024-11-05"];
const MAX_HTTP_BODY_BYTES = 1024 * 1024;

const TOOLS = [
  {
    name: "pai_identify",
    description:
      "Identify a single-chain A/B block copolymer architecture and return canonical colored CT1 (topology_code), uncolored X-only CT1 (skeleton_code), block/junction counts, and optional block-fraction validation. Accepts a connection table, nodes/edges JSON, Polymer.jl blocks, Polyorder config.json, TAPD config.yml, or a lab database run_id.",
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        input: {
          description:
            "Architecture specification as a string (connection table, JSON, or TAPD YAML) or a JSON object ({nodes, edges}, {blocks}, or Polyorder config with one component).",
          oneOf: [{ type: "string" }, { type: "object" }],
        },
        run_id: {
          type: "integer",
          minimum: 1,
          description:
            "Optional Polyorder lab database Run ID (e.g. 5922 or 30238). Provide either 'input' or 'run_id', not both.",
        },
        id: {
          type: "string",
          description: "Optional caller-supplied label echoed in the response.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "pai_compare",
    description:
      "Compare two A/B block copolymer architectures for equivalence under vertex relabeling, spine reversal, and global A/B exchange. Returns same_topology (colored CT1 equality) and same_skeleton (uncolored connectivity equality).",
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        left: {
          description: "First architecture (string or JSON object in any PAI-supported format).",
          oneOf: [{ type: "string" }, { type: "object" }],
        },
        right: {
          description: "Second architecture (string or JSON object in any PAI-supported format).",
          oneOf: [{ type: "string" }, { type: "object" }],
        },
      },
      required: ["left", "right"],
      additionalProperties: false,
    },
  },
  {
    name: "pai_decode",
    description:
      "Decode a colored (A/B) or uncolored (X-only) CT1 string (e.g. '(2A)A(B(2A))B(A.B)') back into an explicit connection table (nodes and edges), and report whether the input code is already canonical.",
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        code: {
          type: "string",
          description: "CT1 code such as '(2A)A(B(2A))B(A.B)' or 'XX'.",
        },
      },
      required: ["code"],
      additionalProperties: false,
    },
  },
  {
    name: "pai_batch_identify",
    description:
      "Identify and deduplicate up to 200 block-copolymer architectures in one call, returning per-item CT1 results plus grouped topology and skeleton frequency counts.",
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          minItems: 1,
          maxItems: 200,
          description:
            "Array of architecture items. Each item may be a raw architecture string/object or an envelope { id, input }.",
          items: {
            oneOf: [{ type: "string" }, { type: "object" }],
          },
        },
      },
      required: ["items"],
      additionalProperties: false,
    },
  },
];

const RESOURCES = [
  {
    uri: "pai://ct1-spec",
    name: "CT1 Grammar & Usage Specification",
    description:
      "Authoritative rules for PAI's colored and uncolored CT1 polymer topology notation, input formats, and validation caveats.",
    mimeType: "text/markdown",
  },
  {
    uri: "pai://examples",
    name: "Verified PAI Architecture Examples",
    description:
      "Built-in example architectures (linear, star, 9-block recursive tree, legacy TAPD YAML run 5922) with expected CT1 codes.",
    mimeType: "application/json",
  },
];

const PROMPTS = [
  {
    name: "identify-polymer-architecture",
    description:
      "Guide an assistant to identify a block-copolymer architecture with PAI, verify block fractions, and explain the CT1 code.",
    arguments: [
      {
        name: "architecture",
        description: "Raw connection table, JSON, YAML, or Polyorder Run ID to identify.",
        required: true,
      },
    ],
  },
];

function toolSuccess(data) {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
    isError: false,
  };
}

function toolFailure(message) {
  return {
    content: [{ type: "text", text: `PAI error: ${message}` }],
    isError: true,
  };
}

async function handleToolCall(name, args) {
  try {
    switch (name) {
      case "pai_identify":
        return toolSuccess(await identifyArchitecture(args || {}));
      case "pai_compare":
        return toolSuccess(compareArchitectures(args || {}));
      case "pai_decode":
        return toolSuccess(decodeCT1(args?.code));
      case "pai_batch_identify":
        return toolSuccess(batchIdentify(args || {}));
      default:
        return toolFailure(`Unknown tool '${name}'.`);
    }
  } catch (err) {
    return toolFailure(err instanceof Error ? err.message : String(err));
  }
}

function handleResourceRead(uri) {
  if (uri === "pai://ct1-spec") {
    return {
      contents: [
        {
          uri,
          mimeType: "text/markdown",
          text: CT1_SPEC_MARKDOWN,
        },
      ],
    };
  }
  if (uri === "pai://examples") {
    return {
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify(PAI_EXAMPLES, null, 2),
        },
      ],
    };
  }
  const err = new Error(`Resource not found: ${uri}`);
  err.code = -32002;
  throw err;
}

function handlePromptGet(name, args = {}) {
  if (name !== "identify-polymer-architecture") {
    const err = new Error(`Unknown prompt: ${name}`);
    err.code = -32602;
    throw err;
  }
  const arch = args?.architecture ?? "";
  return {
    description: "Identify and explain a block-copolymer architecture using PAI.",
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text:
            `Use the \`pai_identify\` tool to identify the following polymer architecture and verify its block fractions (if present). ` +
            `Report both the colored CT1 (\`topology_code\`) and uncolored skeleton (\`skeleton_code\`), note whether canonicalization applied a global A/B swap, ` +
            `and briefly describe the main spine and side arms.\n\nArchitecture input:\n${arch}`,
        },
      },
    ],
  };
}

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

export async function dispatchJsonRpc(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(msg?.id ?? null, -32600, "Invalid JSON-RPC 2.0 request");
  }
  const isNotification = msg.id === undefined;
  const { id, method, params } = msg;

  try {
    if (method === "notifications/initialized" || method === "notifications/cancelled") {
      return null;
    }
    if (method === "initialize") {
      const requested = params?.protocolVersion;
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : SUPPORTED_PROTOCOL_VERSIONS[0];
      return rpcResult(id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
          prompts: { listChanged: false },
        },
        serverInfo: SERVER_INFO,
        instructions:
          "PAI identifies connected, acyclic single-chain A/B block copolymer architectures into canonical CT1 topology and X-only skeleton codes. Pass one component at a time for multi-component blends.",
      });
    }
    if (method === "ping") {
      return isNotification ? null : rpcResult(id, {});
    }
    if (method === "tools/list") {
      return rpcResult(id, { tools: TOOLS });
    }
    if (method === "tools/call") {
      const toolName = params?.name;
      if (typeof toolName !== "string") {
        return rpcError(id, -32602, "tools/call requires a string 'name'");
      }
      const result = await handleToolCall(toolName, params?.arguments);
      return rpcResult(id, result);
    }
    if (method === "resources/list") {
      return rpcResult(id, { resources: RESOURCES });
    }
    if (method === "resources/read") {
      const uri = params?.uri;
      if (typeof uri !== "string") {
        return rpcError(id, -32602, "resources/read requires a string 'uri'");
      }
      return rpcResult(id, handleResourceRead(uri));
    }
    if (method === "prompts/list") {
      return rpcResult(id, { prompts: PROMPTS });
    }
    if (method === "prompts/get") {
      const promptName = params?.name;
      if (typeof promptName !== "string") {
        return rpcError(id, -32602, "prompts/get requires a string 'name'");
      }
      return rpcResult(id, handlePromptGet(promptName, params?.arguments));
    }
    if (isNotification) return null;
    return rpcError(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    if (isNotification) return null;
    const code = typeof err?.code === "number" ? err.code : -32603;
    const message = err instanceof Error ? err.message : String(err);
    return rpcError(id, code, message);
  }
}

function startStdioServer() {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const write = (obj) => {
    process.stdout.write(`${JSON.stringify(obj)}\n`);
  };
  let chain = Promise.resolve();
  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    chain = chain.then(async () => {
      let msg;
      try {
        msg = JSON.parse(trimmed);
      } catch {
        write(rpcError(null, -32700, "Parse error: invalid JSON"));
        return;
      }
      if (Array.isArray(msg)) {
        const responses = (await Promise.all(msg.map(dispatchJsonRpc))).filter(Boolean);
        if (responses.length) write(responses);
      } else {
        const response = await dispatchJsonRpc(msg);
        if (response) write(response);
      }
    });
  });
  rl.on("close", () => {
    chain.finally(() => process.exit(0));
  });
}

function readHttpBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_HTTP_BODY_BYTES) {
        reject(Object.assign(new Error("Request body too large"), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function startHttpServer(host, port) {
  const sessions = new Set();

  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const url = new URL(req.url || "/", `http://${host}:${port || 80}`);

    if (req.method === "GET" && url.pathname === "/health") {
      const body = JSON.stringify({
        ok: true,
        server: SERVER_INFO.name,
        version: SERVER_INFO.version,
        transport: "streamable-http",
        tools: TOOLS.map((t) => t.name),
      });
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": Buffer.byteLength(body),
      });
      res.end(body);
      return;
    }

    if (url.pathname !== "/mcp") {
      res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "Not found. Use POST /mcp or GET /health." }));
      return;
    }

    if (req.method === "DELETE") {
      const sid = req.headers["mcp-session-id"];
      if (typeof sid === "string") sessions.delete(sid);
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method !== "POST") {
      res.writeHead(405, {
        Allow: "POST, DELETE",
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify({ error: "Method not allowed" }));
      return;
    }

    let raw;
    try {
      raw = await readHttpBody(req);
    } catch (err) {
      res.writeHead(err.statusCode || 400, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: err.message }));
      return;
    }

    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      const body = JSON.stringify(rpcError(null, -32700, "Parse error: invalid JSON"));
      res.writeHead(400, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": Buffer.byteLength(body),
      });
      res.end(body);
      return;
    }

    const isInit = !Array.isArray(payload) && payload?.method === "initialize";
    let sessionId = typeof req.headers["mcp-session-id"] === "string" ? req.headers["mcp-session-id"] : null;
    if (isInit && !sessionId) {
      sessionId = randomUUID();
      sessions.add(sessionId);
    }

    const response = Array.isArray(payload)
      ? (await Promise.all(payload.map(dispatchJsonRpc))).filter(Boolean)
      : await dispatchJsonRpc(payload);

    if (!response || (Array.isArray(response) && !response.length)) {
      const headers = sessionId ? { "MCP-Session-Id": sessionId } : {};
      res.writeHead(202, headers);
      res.end();
      return;
    }

    const body = JSON.stringify(response);
    const headers = {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(body),
    };
    if (sessionId) headers["MCP-Session-Id"] = sessionId;
    res.writeHead(200, headers);
    res.end(body);
  });

  server.listen(port, host, () => {
    const addr = server.address();
    const actualPort = typeof addr === "object" && addr ? addr.port : port;
    process.stderr.write(
      `PAI MCP Streamable HTTP listening on http://${host}:${actualPort}/mcp (health: /health)\n`
    );
  });
}

function parseArgs(argv) {
  const opts = { http: false, host: "127.0.0.1", port: 3100 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--http") opts.http = true;
    else if (arg === "--host" && i + 1 < argv.length) opts.host = argv[++i];
    else if (arg === "--port" && i + 1 < argv.length) opts.port = Number(argv[++i]);
    else if (arg === "-h" || arg === "--help") {
      process.stderr.write(
        "Usage:\n" +
          "  node mcp/server.mjs                              # stdio MCP server\n" +
          "  node mcp/server.mjs --http --host 127.0.0.1 --port 3100\n"
      );
      process.exit(0);
    }
  }
  return opts;
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
  } catch {
    return process.argv[1].endsWith("server.mjs");
  }
}

if (isMainModule()) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.http) {
    startHttpServer(opts.host, opts.port);
  } else {
    startStdioServer();
  }
}
