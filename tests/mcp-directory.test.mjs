import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { onRequest as mcp } from "../functions/mcp.js";
import { onRequest as card } from "../functions/mcp/server-card.js";
const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
async function rpc(method, params = {}) {
  const r = await mcp({ request: new Request("https://emitrun.com/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), env: {} });
  return (await r.json()).result;
}
const search = (name, args) => rpc("tools/call", { name, arguments: args });

test("MCP searches default to 10 compact results and enforce a maximum of 25", async () => {
  for (const [name, q] of [["search_parts", "dishwasher clip"], ["search_printers", ""]]) {
    const d = (await search(name, { q })).structuredContent;
    assert.equal(d.count, 10);
    assert.ok(d.total > 25);
    const max = (await search(name, { q, limit: 25 })).structuredContent;
    assert.equal(max.count, 25);
    for (const limit of [0, 26, -1, 1.5, "5", null]) assert.equal((await search(name, { q, limit })).isError, true);
  }
  const p = (await search("search_parts", { q: "dishwasher clip", limit: 1 })).structuredContent;
  assert.ok(p.matches[0].models[0].license);
  assert.ok(p.matches[0].models[0].designer);
});

test("MCP discovery files and descriptions agree with the invite-only worldwide pilot", async () => {
  const init = await rpc("initialize", { protocolVersion: "2025-11-25" });
  assert.equal(init.protocolVersion, "2025-11-25");
  assert.ok(init.serverInfo.title && init.serverInfo.description && init.serverInfo.websiteUrl);
  assert.equal(init.serverInfo.icons.length, 2);
  const tools = (await rpc("tools/list")).tools;
  const discovery = JSON.parse(read(".well-known/mcp.json"));
  assert.deepEqual([...discovery.tools].sort(), tools.map(t => t.name).sort());
  const texts = [init.instructions, tools.find(t => t.name === "request_part").description, read("llms.txt"), read("README.md"), read(".well-known/mcp.json")];
  for (const t of texts) {
    assert.ok(/Early access pilot/.test(t));
    assert.ok(/nearby makers are alerted automatically/i.test(t));
    assert.ok(!/US pilot/i.test(t));
    assert.ok(!/pay the maker directly/i.test(t));
  }
  const server = JSON.parse(read("server.json"));
  assert.equal(server.name, "com.emitrun/emitrun");
  assert.equal(server.remotes[0].url, "https://emitrun.com/mcp");
  assert.ok(server.description.length <= 100);
  assert.deepEqual(JSON.parse(read("glama.json")).maintainers, ["EmitRun"]);
  const catalog = JSON.parse(read(".well-known/ai-catalog.json"));
  assert.equal(catalog.entries[0].url, "https://emitrun.com/mcp/server-card");
  const r = await card({ request: new Request(catalog.entries[0].url) });
  assert.match(r.headers.get("content-type"), /application\/mcp-server-card\+json/);
  assert.equal((await r.json()).name, server.name);
  assert.match(read(".well-known/mcp-registry-auth"), /^v=MCPv1; k=ed25519; p=[A-Za-z0-9+/]{43}=\n?$/);
});
