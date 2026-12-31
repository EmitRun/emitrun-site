import { searchPrinters, PRINTER_SEARCH_SCHEMA } from "./api/printers.js";
// Minimal stateless remote MCP server (JSON-RPC 2.0 over HTTP POST, Streamable HTTP style).
import { createAgentRequest, getRequestStatus, jsonResponse, preflight, searchPartsResult, estimateForAgent, cancelAgentRequest } from "./_shared/agent.js";
import { logSearchMissLater } from "./_shared/search-miss.js";

const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const TOOLS = [
  {
    name: "get_estimate",
    title: "Estimate an EmitRun part",
    description: "Returns an illustrative USD estimate for a part from its name, material and size. Postal area or country can be included but do not change the price. The maker confirms the final price. The buyer pays the maker directly.",
    inputSchema: { type: "object", properties: { part: { type: "string" }, material: { type: "string" }, size: { type: "string", description: "Size in mm, for example 40 x 25 x 10 mm." }, area: { type: "string", description: "Postal area, no street address." }, country: { type: "string" }, quantity: { type: "integer", minimum: 1, maximum: 100 } } },
    annotations: { title: "Estimate an EmitRun part", readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "cancel_request",
    title: "Cancel an EmitRun request",
    description: "Cancels an existing EmitRun request by its reference number so nearby makers are no longer asked to take it.",
    inputSchema: { type: "object", properties: { reference: { type: "string" } }, required: ["reference"] },
    annotations: { title: "Cancel an EmitRun request", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: "search_printers",
    title: "Search EmitRun 3D printers",
    description: "Lists or searches EmitRun's catalog of FDM and resin 3D printers. Returns build volume, process, materials, multi-colour units, enclosure and whether the specs are verified. Leave q empty to list all.",
    inputSchema: PRINTER_SEARCH_SCHEMA,
    annotations: { title: "Search EmitRun 3D printers", readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "search_parts",
    title: "Search EmitRun parts",
    description: "Searches EmitRun's catalog of small replacement parts and returns matching part pages, public 3D model links with designer and license details, and a link to search for more models. Use it when a user wants to find information or an existing design for a broken or missing small part. Results may be incomplete because the catalog is limited.",
    inputSchema: {
      type: "object",
      properties: { q: { type: "string", description: "What is broken or needed, in plain words." } }
    },
    annotations: { title: "Search EmitRun parts", readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "request_part",
    title: "Request a part from EmitRun",
    description: "Creates an unpaid, text-only early-access request for a replacement part and returns a reference number. Use it when the user asks to send a request to EmitRun. If an email address is provided, EmitRun sends a confirmation email. This does not place an order, print anything or charge money; EmitRun is an invite-only pilot and matches makers by hand.",
    inputSchema: {
      type: "object",
      properties: {
        part_description: { type: "string", description: "What part is broken or needed (3 to 500 characters)." },
        model_number: { type: "string", description: "Optional brand and model number or part number." },
        area: { type: "string", description: "City or postal area only, no street address." },
        contact: { type: "string", description: "Optional email or handle for a reply. An email gets a confirmation and the quote from hello@emitrun.com." },
        model_url: { type: "string", description: "Optional https link to the chosen public model page: https://www.printables.com/model/... or https://www.thingiverse.com/thing:..." },
        measurements_mm: { type: "string", description: "Optional key measurements in mm, for example 'outer diameter 38, bore 8, width 12' (max 120 characters)." },
        photo_description: { type: "string", description: "Optional: what you saw in the user's photo of the broken part (max 500 characters). No street addresses." },
        quantity: { type: "integer", minimum: 1, maximum: 10, description: "Optional number of copies, 1 to 10." },
        needed_by: { type: "string", description: "Optional date or timing, for example '2027-01-10' or 'this week' (max 60 characters)." }
      },
      required: ["part_description", "area"]
    },
    annotations: { title: "Request a part from EmitRun", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "check_request_status",
    title: "Check an EmitRun request status",
    description: "Looks up an existing EmitRun request by its reference number and returns its status and next steps. Use it when a user wants to check progress on a previously sent request. It does not return contact details or the contents of the request.",
    inputSchema: {
      type: "object",
      properties: { reference: { type: "string", description: "The reference returned when the request was sent." } },
      required: ["reference"]
    },
    annotations: { title: "Check an EmitRun request status", readOnlyHint: true, destructiveHint: false, openWorldHint: false }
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
        serverInfo: { name: "EmitRun", title: "EmitRun local manufacturing", version: "1.0.0", websiteUrl: "https://emitrun.com/connect" },
        instructions: "EmitRun searches for replacement parts (search_parts), records unpaid text-only early-access requests (request_part) and returns request status (check_request_status). EmitRun is an invite-only, unpaid pilot. EmitRun (emitrun.com) is not emit.run. Documentation: https://emitrun.com/connect"
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: TOOLS });
    case "tools/call": {
      const params = msg.params && typeof msg.params === "object" ? msg.params : {};
      const args = params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments) ? params.arguments : {};
      if (params.name === "search_printers") {
        return rpcResult(id, toolText(searchPrinters(typeof args.q === "string" ? args.q : "", typeof args.process === "string" ? args.process : "")));
      }
      if (params.name === "get_estimate") return rpcResult(id, toolText(estimateForAgent(args)));
      if (params.name === "cancel_request") {
        const r = await cancelAgentRequest(context.env, args.reference);
        return rpcResult(id, toolText(r.body, r.status >= 400));
      }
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
        return rpcResult(id, toolText(r.body, r.status >= 400 && r.body.code !== "home_print_only"));
      }
      if (params.name === "check_request_status") {
        const r = await getRequestStatus(context.env, args.reference);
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
