import { searchPrinters, PRINTER_SEARCH_SCHEMA } from "./api/printers.js";
// Minimal stateless remote MCP server (JSON-RPC 2.0 over HTTP POST, Streamable HTTP style).
import { createAgentRequest, getRequestStatus, jsonResponse, preflight, searchPartsResult, estimateForAgent, cancelAgentRequest, compareOptions, createApprovalRequest } from "./_shared/agent.js";
import { discoverMakers } from "./_shared/capabilities.js";
import { parseSize, parseMaterial } from "./_shared/printers.js";
import { loadProgress } from "./_shared/print-progress.js";
import { logSearchMissLater } from "./_shared/search-miss.js";
import { identifyPhoto, dryRunIdentify, sniffImage, readIdempotent, writeIdempotent, kitFromParts } from "./_shared/identify-parts.js";
import { PHOTO_LIMITS, reservePhotoCall } from "./api/photo-match.js";
import { searchRepairIndex } from "./_shared/repair-index.js";

const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05", "2025-11-25"];
const LIMIT_SCHEMA = { type: "integer", minimum: 1, maximum: 25, default: 10, description: "Maximum number of results. Default 10, maximum 25." };

const TOOLS = [
  {
    name: "get_estimate",
    title: "Estimate an EmitRun part",
    description: "Returns an illustrative USD estimate for a part from its name, material and size, using emitrun.dispatch.v0.1-draft fields. Unknown platform fee and shipping are null, not zero. Postal area or country can be included but do not change the price. The buyer sees the full price upfront. At launch, payment goes through EmitRun; EmitRun takes a platform fee and the rest goes to the maker. Early access pilot. Nothing is charged yet.",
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
    description: "Lists or searches EmitRun's catalog of FDM and resin 3D printers. Returns build volume in mm, process, materials, multi-colour units, enclosure and whether the specs are verified. Leave q empty to list printers. Returns 10 results by default (limit: up to 25).",
    inputSchema: { ...PRINTER_SEARCH_SCHEMA, properties: { ...PRINTER_SEARCH_SCHEMA.properties, q: { type: "string", description: "Brand, model, material or multi-colour unit. Leave empty to list printers." }, limit: LIMIT_SCHEMA } },
    annotations: { title: "Search EmitRun 3D printers", readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "search_parts",
    title: "Search EmitRun parts",
    description: "Searches EmitRun's catalog of small replacement parts and returns matching part pages, public 3D model links with designer and license details, and a link to search for more models. Use it when a user wants to find information or an existing design for a broken or missing small part. Returns the best 10 results by default (limit: up to 25). Results may be incomplete because the catalog is limited.",
    inputSchema: {
      type: "object",
      properties: { q: { type: "string", description: "What is broken or needed, in plain words." }, limit: LIMIT_SCHEMA }
    },
    annotations: { title: "Search EmitRun parts", readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "request_part",
    title: "Request a part from EmitRun",
    description: "Creates a text-only request for a replacement part. Nearby makers are alerted automatically, and a reference number is returned. Only use it after the user approves. If an email address is provided, EmitRun sends a confirmation email. Early access pilot. The EmitRun team confirms the match. A request is not a confirmed order. The buyer sees the full price upfront. During the pilot nothing is charged yet.",
    inputSchema: {
      type: "object",
      properties: {
        part_description: { type: "string", description: "What part is broken or needed (3 to 500 characters)." },
        model_number: { type: "string", description: "Optional brand and model number or part number." },
        area: { type: "string", description: "City or postal area only, no street address." },
        contact: { type: "string", description: "Optional email or handle for a reply. An email gets a confirmation and the confirmation from hello@emitrun.com." },
        model_url: { type: "string", description: "Optional https link to the chosen public model page: https://www.printables.com/model/... or https://www.thingiverse.com/thing:..." },
        measurements_mm: { type: "string", description: "Optional key measurements in mm, for example 'outer diameter 38, bore 8, width 12' (max 120 characters)." },
        photo_description: { type: "string", description: "Optional: what you saw in the user's photo of the broken part (max 500 characters). No street addresses." },
        quantity: { type: "integer", minimum: 1, maximum: 10, description: "Optional number of copies, 1 to 10." },
        needed_by: { type: "string", description: "Optional date or timing, for example '2027-01-10' or 'this week' (max 60 characters)." },
        parts: { type: "array", description: "Optional parts kit from identify_parts. Each item: route, file_ref, material, estimate." },
        split_allowed: { type: "boolean", description: "If true, the kit may be printed by several nearby makers." }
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
  },
  {
    name: "identify_parts",
    title: "Identify parts in a photo",
    description: "Looks at one photo and returns the product, visible parts with routes, suggested printable files, and confidence. Each part has one route plus an inferred material_recommendation, risk badge and maker_requirements. Use is inferred from the product and part; the buyer is not asked questions. Photos are checked in memory and not stored. Use dry_run to preview the JSON shape without a vision call. Repeat the same idempotency_key to get the same result. Early access pilot. Estimate, not a quote. Guidance, not a guarantee.",
    inputSchema: {
      type: "object",
      properties: {
        image_base64: { type: "string", description: "Photo as base64 or a data URL. JPEG, PNG or WebP, max 3 MB." },
        image_url: { type: "string", description: "HTTPS URL of a photo. Used only if image_base64 is omitted." },
        dry_run: { type: "boolean", description: "If true, return a sample JSON result and do not call vision." },
        idempotency_key: { type: "string", description: "Optional key so a retry returns the same JSON without a second vision call." },
        selected_ids: { type: "array", items: { type: "integer" }, description: "Optional part ids to include in the parts kit." }
      }
    },
    annotations: { title: "Identify parts in a photo", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: "search_repair_index",
    title: "Search the EmitRun Repair Index",
    description: "Searches the public Repair Index of Annex II products, spare parts, OEM part numbers, OEM listings and verified printable-file links. Part-number lookup: pass q=00611475, or open https://emitrun.com/repair/pn/00611475. Part-number search ignores leading zeros, spaces and dashes. Returns the four answers for each part: buy, print, maker proof and safety, plus the canonical page https://emitrun.com/repair/{part-slug}. Early access pilot. Estimate, not a quote. Information, not legal advice. Linked files keep their own licences. EmitRun metadata is CC BY 4.0.",
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string", description: "Brand, model, part name, OEM part number or category. Part numbers match exactly after ignoring leading zeros, spaces and dashes." },
        brand: { type: "string" },
        model: { type: "string" },
        category: { type: "string", description: "household_dishwasher, household_washing_machine, refrigerating_appliance, vacuum_cleaner, mobile_phone_or_tablet, household_tumble_dryer or electronic_display." },
        route: { type: "string", description: "printable_file_found, buy_off_the_shelf, needs_designer or not_printable." },
        safety: { type: "string", description: "printable, caution or not_printable." },
        commercial_ok: { type: "boolean", description: "If true, only parts with a commercially usable indexed file." },
        limit: LIMIT_SCHEMA
      }
    },
    annotations: { title: "Search the EmitRun Repair Index", readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "discover_makers",
    title: "Discover nearby EmitRun makers",
    description: "Live. Returns a coarse count and capability summary of approved makers near a city or postal area. When a maker has declared printers, a match needs a fitting build volume, loaded or can-load material, enough grams, and any required enclosure or hardened nozzle. Never returns emails, street addresses, grams or exact printer status. If none match, says so honestly.",
    inputSchema: { type: "object", properties: { area: { type: "string" }, material: { type: "string" }, size: { type: "string" }, country: { type: "string" }, grams: { type: "number" }, enclosure: { type: "boolean" }, hardened_nozzle: { type: "boolean" }, dry_run: { type: "boolean" } }, required: ["area"] },
    annotations: { title: "Discover nearby EmitRun makers", readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "compare_options",
    title: "Compare EmitRun material and price options",
    description: "Live. Returns illustrative USD material, process, price and time options from the estimator. During the pilot nothing is charged yet.",
    inputSchema: { type: "object", properties: { part: { type: "string" }, size: { type: "string" }, quantity: { type: "integer" }, dry_run: { type: "boolean" } } },
    annotations: { title: "Compare EmitRun material and price options", readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "create_request",
    title: "Prepare an EmitRun request for human approval",
    description: "Live. Validates a text-only request and returns an approval link. Nearby makers are not alerted until a person opens that link and approves. Supports dry_run and idempotency_key. During the pilot nothing is charged yet.",
    inputSchema: {
      type: "object",
      properties: {
        part_description: { type: "string" },
        area: { type: "string" },
        contact: { type: "string" },
        model_url: { type: "string" },
        measurements_mm: { type: "string" },
        quantity: { type: "integer" },
        dry_run: { type: "boolean" },
        idempotency_key: { type: "string" }
      },
      required: ["part_description", "area"]
    },
    annotations: { title: "Prepare an EmitRun request for human approval", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  }
];

const rpcError = (id, code, message, status = 200) => jsonResponse({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);
const rpcResult = (id, result) => jsonResponse({ jsonrpc: "2.0", id, result });
const toolText = (obj, isError = false) => ({ content: [{ type: "text", text: JSON.stringify(obj, null, 2) }], structuredContent: obj, isError });

const compactText = (obj) => ({ content: [{ type: "text", text: JSON.stringify(obj) }], structuredContent: obj, isError: false });
function compactPart(p) {
  const out = { slug: p.slug, name: p.name, summary: p.summary, page_url: p.page_url };
  if (p.models && p.models.length) {
    out.models = p.models.slice(0, 2).map((x) => ({ title: x.title, designer: x.designer, license: x.license, url: x.url, commercial_ok: x.commercial_ok }));
  } else if (p.model_search_url && !p.print_yourself) {
    out.model_search_url = p.model_search_url;
  }
  for (const k of ["official_url", "licence", "print_yourself", "message", "print_yourself_url"]) {
    if (p[k] !== undefined) out[k] = p[k];
  }
  return out;
}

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
        serverInfo: {
          name: "EmitRun",
          title: "EmitRun local manufacturing",
          version: "1.0.0",
          description: "Find broken household parts, get price estimates, and request 3D prints from nearby makers.",
          websiteUrl: "https://emitrun.com/connect",
          icons: [
            { src: "https://emitrun.com/assets/emitrun-icon.png", mimeType: "image/png", sizes: ["512x512"] },
            { src: "https://emitrun.com/assets/emitrun-icon.svg", mimeType: "image/svg+xml", sizes: ["any"] }
          ]
        },
        instructions: "Early access pilot. EmitRun tools: search_parts, search_repair_index, get_estimate, search_printers, identify_parts, request_part, create_request, check_request_status, cancel_request, discover_makers and compare_options. identify_parts takes a photo and returns product, parts, routes, inferred material and risk. get_estimate returns emitrun.dispatch.v0.1-draft fields. Nearby makers are alerted automatically when a request is sent, and the EmitRun team confirms the match. create_request returns an approval link; makers are alerted only after a person approves. discover_makers returns coarse approved-maker counts only. Ask the user before sending or cancelling a request. Estimate, not a quote. During the pilot nothing is charged yet. EmitRun (emitrun.com) is not emit.run. Documentation: https://emitrun.com/connect",
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: TOOLS });
    case "tools/call": {
      const params = msg.params && typeof msg.params === "object" ? msg.params : {};
      const args = params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments) ? params.arguments : {};
      const isSearch = params.name === "search_printers" || params.name === "search_parts" || params.name === "search_repair_index";
      const limit = args.limit === undefined ? 10 : args.limit;
      if (isSearch && (!Number.isInteger(limit) || limit < 1 || limit > 25)) {
        return rpcResult(id, toolText({ ok: false, error: "limit must be a whole number from 1 to 25." }, true));
      }
      if (params.name === "search_printers") {
        const r = searchPrinters(typeof args.q === "string" ? args.q : "", typeof args.process === "string" ? args.process : "");
        const printers = r.printers.slice(0, limit).map((p) => ({
          name: p.label, process: p.process, build_mm: p.build, materials: p.materials,
          ...(p.multicolor ? { multicolor: p.multicolor } : {}),
          enclosure: p.enclosure, verified: p.verified
        }));
        return rpcResult(id, compactText({ count: printers.length, total: r.count, printers, url: r.url }));
      }
      if (params.name === "get_estimate") return rpcResult(id, toolText(estimateForAgent(args)));
      if (params.name === "cancel_request") {
        const r = await cancelAgentRequest(context.env, args.reference);
        return rpcResult(id, toolText(r.body, r.status >= 400));
      }
      if (params.name === "search_repair_index") {
        const result = searchRepairIndex({
          q: typeof args.q === "string" ? args.q : "",
          brand: typeof args.brand === "string" ? args.brand : "",
          model: typeof args.model === "string" ? args.model : "",
          category: typeof args.category === "string" ? args.category : "",
          route: typeof args.route === "string" ? args.route : "",
          safety: typeof args.safety === "string" ? args.safety : "",
          commercial_ok: args.commercial_ok,
          limit
        });
        return rpcResult(id, compactText(result));
      }
      if (params.name === "search_parts") {
        const q = typeof args.q === "string" ? args.q : "";
        const result = searchPartsResult(q);
        if (q.trim() && result.count === 0) {
          try { await logSearchMissLater(context, q, "agent"); } catch (e) {}
        }
        return rpcResult(id, compactText({
          ...result,
          count: Math.min(result.matches.length, limit),
          total: result.count,
          matches: result.matches.slice(0, limit).map(compactPart)
        }));
      }
      if (params.name === "request_part") {
        const r = await createAgentRequest(context.env, context.request, { body: args }, Date.now(), context);
        return rpcResult(id, toolText(r.body, r.status >= 400 && r.body.code !== "home_print_only"));
      }
      if (params.name === "identify_parts") {
        if (args.dry_run === true) return rpcResult(id, toolText(dryRunIdentify()));
        const key = typeof args.idempotency_key === "string" ? args.idempotency_key.slice(0, 80) : "";
        if (key) {
          const cached = await readIdempotent(key);
          if (cached) return rpcResult(id, toolText({ ...cached, idempotent: true }));
        }
        let bytes = null;
        try {
          if (typeof args.image_base64 === "string" && args.image_base64) {
            const raw = args.image_base64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "");
            const bin = atob(raw);
            bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          } else if (typeof args.image_url === "string" && /^https:\/\//i.test(args.image_url)) {
            const res = await fetch(args.image_url, { signal: AbortSignal.timeout(8000) });
            if (!res.ok) return rpcResult(id, toolText({ ok: false, error: "Could not read that image URL." }, true));
            bytes = new Uint8Array(await res.arrayBuffer());
          }
        } catch (e) {
          return rpcResult(id, toolText({ ok: false, error: "Could not read the photo." }, true));
        }
        if (!bytes) return rpcResult(id, toolText({ ok: false, error: "Send image_base64 or image_url, or set dry_run." }, true));
        if (bytes.length > PHOTO_LIMITS.maxBytes) return rpcResult(id, toolText({ ok: false, error: "Photo too large." }, true));
        const mime = sniffImage(bytes);
        if (!mime) return rpcResult(id, toolText({ ok: false, error: "Please send a photo (JPEG, PNG or WebP)." }, true));
        if (!context.env.DB || !context.env.AI) return rpcResult(id, toolText({ ok: false, error: "Photo matching is not available right now." }, true));
        const day = new Date().toISOString().slice(0, 10);
        const ip = context.request.headers.get("CF-Connecting-IP") || "missing-client-address";
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(day + ":emitrun-photo-match:" + ip));
        const visitor = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
        const slot = await reservePhotoCall(context.env.DB, visitor, day, 1);
        if (!slot.ok) return rpcResult(id, toolText({ ok: false, error: slot.reason === "visitor_limit" ? "You reached today's photo limit." : "Photo matching is not available right now." }, true));
        try {
          const result = await identifyPhoto(context.env, bytes, mime);
          if (Array.isArray(args.selected_ids)) result.kit = kitFromParts(result.parts, args.selected_ids);
          if (key) await writeIdempotent(key, result);
          return rpcResult(id, toolText(result));
        } catch (e) {
          return rpcResult(id, toolText({ ok: false, error: "Photo matching is not available right now." }, true));
        }
      }
      if (params.name === "discover_makers") {
        const area = typeof args.area === "string" ? args.area.slice(0, 120) : "";
        const result = await discoverMakers(context.env && context.env.DB, {
          area,
          size: parseSize(typeof args.size === "string" ? args.size : ""),
          material: parseMaterial(typeof args.material === "string" ? args.material : "") || (typeof args.material === "string" ? args.material : null),
          country: typeof args.country === "string" ? args.country.slice(0, 2).toUpperCase() : null,
          grams: typeof args.grams === "number" ? args.grams : null,
          enclosure: args.enclosure === true,
          hardened_nozzle: args.hardened_nozzle === true
        });
        result.makers = (result.makers || []).map((m) => ({
          handle: m.handle, country: m.country, coarse_region: m.coarse_region, delivery_modes: m.delivery_modes,
          printers: m.printers, materials: m.materials, lead_time_days: m.lead_time_days,
          capability_summary: m.capability_summary, printer_count: m.printer_count,
          enclosed_printer_count: m.enclosed_printer_count, loaded_materials: m.loaded_materials
        }));
        return rpcResult(id, toolText(result, false));
      }
      if (params.name === "compare_options") return rpcResult(id, toolText(compareOptions(args)));
      if (params.name === "create_request") {
        const r = await createApprovalRequest(context.env, context.request, args);
        return rpcResult(id, toolText(r.body, r.status >= 400));
      }
      if (params.name === "check_request_status") {
        const r = await getRequestStatus(context.env, args.reference);
        if (r.status < 400 && r.body && r.body.ok) {
          let p;
          try { p = await loadProgress(context.env.DB, r.body.reference); } catch (e) { p = null; }
          const body = { ...r.body, print: {
            started_at: p ? p.started_at : null,
            percent: p ? p.percent : 0,
            done_at: p ? p.done_at : null
          } };
          return rpcResult(id, toolText(body, false));
        }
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
    if (buf.byteLength > 4.5 * 1024 * 1024) return rpcError(null, -32600, "Request too large.", 413);
    msg = JSON.parse(new TextDecoder().decode(buf));
  } catch (e) {
    return rpcError(null, -32700, "Parse error.", 400);
  }
  if (Array.isArray(msg)) return rpcError(null, -32600, "Batch requests are not supported.", 400);
  return handleOne(msg, context);
}
