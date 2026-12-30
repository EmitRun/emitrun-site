// Minimal stateless remote MCP server (JSON-RPC 2.0 over HTTP POST, Streamable HTTP style).
import { createAgentRequest, jsonResponse, preflight, searchPartsResult } from "./_shared/agent.js";
import { logSearchMissLater } from "./_shared/search-miss.js";

const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const TOOLS = [
  {
    name: "search_parts",
    title: "Search EmitRun parts",
    description: "Find EmitRun local manufacturing pages for a broken or missing small part, for example 'my dryer knob broke' or 'where can I get a small plastic part made'. Returns page URLs, what to send (a photo or model number is enough, no 3D file needed) and a free model search link. EmitRun is an invite-only, unpaid pilot.",
    inputSchema: {
      type: "object",
      properties: { q: { type: "string", description: "What is broken or needed, in plain words." } }
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  },
  {
    name: "request_part",
    title: "Request a part from EmitRun",
    description: "Send an unpaid, text-only early-access request to EmitRun for a broken or missing part. Nothing is ordered, printed or charged. Do not include a street address; give only a city or postal area. No file uploads.",
    inputSchema: {
      type: "object",
      properties: {
        part_description: { type: "string", description: "What part is broken or needed (3 to 500 characters)." },
        model_number: { type: "string", description: "Optional brand and model number or part number." },
        area: { type: "string", description: "City or postal area only, no street address." },
        contact: { type: "string", description: "Optional email or handle for a reply." }
      },
      required: ["part_description", "area"]
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  }
];

const rpcError = (id, code, message, status = 200) => jsonResponse({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);
const rpcResult = (id, result) => jsonResponse({ jsonrpc: "2.0", id, result });
const toolText = (obj, isError = false) => ({ content: [{ type: "text", text: JSON.stringify(obj, null, 2) }], structuredContent: obj, isError });

async function handleOne(msg, context) {
  if (!msg || typeof msg !== "object" || Array.isArray(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(msg && msg.id, -32600, "Invalid JSON-RPC request.", 400);
  }
  const isNotification = !("id" in msg) || msg.id === null;
  if (isNotification) return new Response(null, { status: 202, headers: { "Access-Control-Allow-Origin": "*" } });
  const id = msg.id;
  switch (msg.method) {
    case "initialize": {
      const asked = msg.params && msg.params.protocolVersion;
      return rpcResult(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "EmitRun", title: "EmitRun local manufacturing", version: "1.0.0" },
        instructions: "Search EmitRun pages for broken small parts with search_parts. Send an unpaid, text-only early-access request with request_part. EmitRun is an invite-only, unpaid pilot. EmitRun (emitrun.com) is not emit.run."
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: TOOLS });
    case "tools/call": {
      const params = msg.params && typeof msg.params === "object" ? msg.params : {};
      const args = params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments) ? params.arguments : {};
      if (params.name === "search_parts") {
        const q = typeof args.q === "string" ? args.q : "";
        const result = searchPartsResult(q);
        if (q.trim() && result.count === 0) {
          try { await logSearchMissLater(context, q, "agent"); } catch (e) {}
        }
        return rpcResult(id, toolText(result));
      }
      if (params.name === "request_part") {
        const r = await createAgentRequest(context.env, context.request, { body: args }, Date.now(), context);
        return rpcResult(id, toolText(r.body, r.status >= 400));
      }
      return rpcError(id, -32602, "Unknown tool.");
    }
    default:
      return rpcError(id, -32601, "Method not found.");
  }
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Send JSON-RPC 2.0 messages with POST. See https://emitrun.com/.well-known/mcp.json" }, 405, { Allow: "POST, OPTIONS" });
  }
  let msg;
  try {
    const buf = await request.arrayBuffer();
    if (buf.byteLength > 8 * 1024) return rpcError(null, -32600, "Request too large.", 413);
    msg = JSON.parse(new TextDecoder().decode(buf));
  } catch (e) {
    return rpcError(null, -32700, "Parse error.", 400);
  }
  if (Array.isArray(msg)) return rpcError(null, -32600, "Batch requests are not supported.", 400);
  return handleOne(msg, context);
}
