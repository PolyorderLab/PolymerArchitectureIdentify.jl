#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { PAI_EXAMPLES, decodeCT1 } from "./pai-core.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVER_PATH = join(__dirname, "server.mjs");

async function testDecodeUnit() {
  const cases = [
    ["AB", 2, 0, false, true],
    ["BA", 2, 0, false, false], // valid but non-canonical (canonical is AB)
    ["XX", 2, 0, true, true],
    ["(2A.B)", 3, 1, false, true],
    ["(3X)", 3, 1, true, true],
    ["(2A)A(B(2A))B(A.B)", 9, 4, false, true],
    ["(2X)X(X(2X))X(2X)", 9, 4, true, true],
  ];
  for (const [code, blocks, junctions, isSkel, isCanon] of cases) {
    const out = decodeCT1(code);
    assert.equal(out.block_count, blocks, code);
    assert.equal(out.junction_count, junctions, code);
    assert.equal(out.is_skeleton, isSkel, code);
    assert.equal(out.is_canonical_input, isCanon, code);
    assert.equal(out.nodes.length, blocks + 1, code);
    assert.equal(out.edges.length, blocks, code);
  }
  assert.throws(() => decodeCT1("CT1-AB"), /unsupported characters/);
  assert.throws(() => decodeCT1(""), /empty/);
  assert.throws(() => decodeCT1("AX"), /mix/);
  assert.throws(() => decodeCT1("(999A)"), /maximum|1\.\.128/);
  assert.throws(() => decodeCT1("(2A"), /Invalid CT1/);
  console.log("PASS: decodeCT1 unit & round-trip checks");
}

function createStdioClient(env = {}) {
  const child = spawn(process.execPath, [SERVER_PATH], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, ...env },
  });
  const rl = createInterface({ input: child.stdout });
  const pending = new Map();
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf8");
  });
  rl.on("line", (line) => {
    const msg = JSON.parse(line);
    if (msg.id !== undefined && pending.has(msg.id)) {
      const resolve = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg);
    }
  });
  let seq = 1;
  return {
    request(method, params) {
      const id = seq++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`Timeout waiting for ${method}. stderr=${stderr}`)),
          8000
        );
        pending.set(id, (msg) => {
          clearTimeout(timer);
          resolve(msg);
        });
        child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
      });
    },
    notify(method, params) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
    },
    async close() {
      child.stdin.end();
      await new Promise((resolve) => child.once("exit", resolve));
    },
  };
}

async function testStdioProtocol() {
  const client = createStdioClient();
  try {
    const init = await client.request("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "pai-test", version: "1.0.0" },
    });
    assert.equal(init.result.serverInfo.name, "pai-mcp");
    assert.equal(init.result.protocolVersion, "2025-03-26");
    client.notify("notifications/initialized", {});

    const ping = await client.request("ping", {});
    assert.deepEqual(ping.result, {});

    const tools = await client.request("tools/list", {});
    assert.deepEqual(
      tools.result.tools.map((t) => t.name),
      ["pai_identify", "pai_compare", "pai_decode", "pai_batch_identify"]
    );

    // 1. Identify from YAML example (run 5922)
    const yamlEx = PAI_EXAMPLES.find((e) => e.id === "legacy-run-5922-yaml");
    const idResp = await client.request("tools/call", {
      name: "pai_identify",
      arguments: { input: yamlEx.input, id: "run-5922" },
    });
    assert.equal(idResp.result.isError, false);
    assert.equal(idResp.result.structuredContent.topology_code, "(2A)B(A.B)");
    assert.equal(idResp.result.structuredContent.skeleton_code, "(2X)X(2X)");
    assert.equal(idResp.result.structuredContent.fractions.A, 0.25);
    assert.equal(idResp.result.structuredContent.fractions.B, 0.75);

    // 2. Compare A/B swapped equivalent structures
    const cmpResp = await client.request("tools/call", {
      name: "pai_compare",
      arguments: {
        left: "1,2,A\n1,3,A\n1,4,B",
        right: "a,b,B\na,c,B\na,d,A",
      },
    });
    assert.equal(cmpResp.result.isError, false);
    assert.equal(cmpResp.result.structuredContent.same_topology, true);
    assert.equal(cmpResp.result.structuredContent.same_skeleton, true);
    assert.equal(cmpResp.result.structuredContent.right.ab_swapped_for_canonical, true);

    // 3. Decode 9-block recursive tree
    const decResp = await client.request("tools/call", {
      name: "pai_decode",
      arguments: { code: "(2A)A(B(2A))B(A.B)" },
    });
    assert.equal(decResp.result.isError, false);
    assert.equal(decResp.result.structuredContent.block_count, 9);
    assert.equal(decResp.result.structuredContent.is_canonical_input, true);

    // 4. Batch identify (valid + invalid mix)
    const batchResp = await client.request("tools/call", {
      name: "pai_batch_identify",
      arguments: {
        items: [
          { id: "ex1", input: "1,2,A\n2,3,B" },
          { id: "ex2", input: "10,20,B\n20,30,A" },
          { id: "bad", input: "1,2,C" },
        ],
      },
    });
    assert.equal(batchResp.result.isError, false);
    const batch = batchResp.result.structuredContent;
    assert.equal(batch.summary.total, 3);
    assert.equal(batch.summary.succeeded, 2);
    assert.equal(batch.summary.failed, 1);
    assert.equal(batch.summary.unique_topologies, 1);
    assert.equal(batch.summary.topology_counts[0].code, "AB");
    assert.equal(batch.summary.topology_counts[0].count, 2);

    // 5. Error handling returns isError=true without crashing server
    const errResp = await client.request("tools/call", {
      name: "pai_identify",
      arguments: { input: "1,2,A,0.3\n2,3,B,0.5" },
    });
    assert.equal(errResp.result.isError, true);

    if (!process.env.POLYORDER_API_BASE) {
      const noBaseResp = await client.request("tools/call", {
        name: "pai_identify",
        arguments: { run_id: 5922 },
      });
      assert.equal(noBaseResp.result.isError, true);
      assert.match(noBaseResp.result.content[0].text, /POLYORDER_API_BASE/);
    }

    // 6. Resources & Prompts
    const resList = await client.request("resources/list", {});
    assert.equal(resList.result.resources.length, 2);
    const specRead = await client.request("resources/read", { uri: "pai://ct1-spec" });
    assert.match(specRead.result.contents[0].text, /CT1/);

    const promptList = await client.request("prompts/list", {});
    assert.equal(promptList.result.prompts[0].name, "identify-polymer-architecture");
    const promptGet = await client.request("prompts/get", {
      name: "identify-polymer-architecture",
      arguments: { architecture: "1,2,A\n2,3,B" },
    });
    assert.match(promptGet.result.messages[0].content.text, /pai_identify/);

    // Optional live DB lookup test
    if (process.argv.includes("--live-db")) {
      const dbResp = await client.request("tools/call", {
        name: "pai_identify",
        arguments: { run_id: 5922 },
      });
      assert.equal(dbResp.result.isError, false, dbResp.result.content[0].text);
      assert.equal(dbResp.result.structuredContent.topology_code, "(2A)B(A.B)");
      console.log("PASS: live database run_id=5922 lookup via stdio MCP");
    }
  } finally {
    await client.close();
  }
  console.log("PASS: stdio MCP end-to-end protocol checks");
}

async function testHttpProtocol() {
  const child = spawn(
    process.execPath,
    [SERVER_PATH, "--http", "--host", "127.0.0.1", "--port", "0"],
    { stdio: ["ignore", "pipe", "pipe"] }
  );
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("HTTP MCP server startup timeout")), 6000);
    let buf = "";
    child.stderr.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      const m = buf.match(/http:\/\/127\.0\.0\.1:(\d+)\/mcp/);
      if (m) {
        clearTimeout(timer);
        resolve(`http://127.0.0.1:${m[1]}`);
      }
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`HTTP server exited early with code ${code}: ${buf}`));
    });
  });

  try {
    const health = await fetch(`${url}/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.server, "pai-mcp");

    const initResp = await fetch(`${url}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "http-test", version: "1" } },
      }),
    });
    assert.equal(initResp.status, 200);
    const sid = initResp.headers.get("mcp-session-id");
    assert.ok(sid);
    const initJson = await initResp.json();
    assert.equal(initJson.result.serverInfo.name, "pai-mcp");

    const callResp = await fetch(`${url}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "MCP-Session-Id": sid },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "pai_identify", arguments: { input: PAI_EXAMPLES[2].input } },
      }),
    });
    assert.equal(callResp.status, 200);
    const callJson = await callResp.json();
    assert.equal(callJson.result.structuredContent.topology_code, "(2A)A(B(2A))B(A.B)");

    const delResp = await fetch(`${url}/mcp`, {
      method: "DELETE",
      headers: { "MCP-Session-Id": sid },
    });
    assert.equal(delResp.status, 204);
  } finally {
    child.kill();
    await new Promise((resolve) => child.once("exit", resolve));
  }
  console.log("PASS: Streamable HTTP MCP end-to-end checks");
}

await testDecodeUnit();
await testStdioProtocol();
await testHttpProtocol();
console.log("ALL PAI MCP TESTS PASSED");
