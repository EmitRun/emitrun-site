// EmitRun keyless agent interface: parts search, unpaid text-only requests, AI referral counting.
// No file uploads, no R2 writes, no raw IP addresses, no cookies.
import { PARTS, findModel, publicPart, searchParts, findHomePrintOnly, homePrintOnlyResponse, homePrintOnlyPayload, printYourself } from "./parts-catalog.js";
import { checkSafety, safetyResponse } from "./safety.js";
import { sanitizeKitParts } from "./identify-parts.js";
import { notifyLater } from "./notify.js";
import { captureLocation, dispatchJobsLater } from "./jobs.js";

export const AGENT_LIMITS = Object.freeze({ perVisitorPerDay: 5, globalPerDay: 500, maxBodyBytes: 8 * 1024 });

export const PILOT_TERMS = Object.freeze({
  status: "Early access pilot",
  paid: false,
  order_placed: false,
  note: "Early access pilot. Nearby makers are alerted automatically when a request is sent, and the EmitRun team confirms the match. A request is not a confirmed order. You see the full price upfront. EmitRun takes a platform fee and the rest goes to the independent maker. Card via Stripe, Apple Pay, Google Pay and PayPal open at launch. During the pilot nothing is charged yet.",
  terms_url: "https://emitrun.com/terms"
});

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Idempotency-Key, X-EmitRun-Dry-Run, X-Sandbox",
  "Access-Control-Max-Age": "86400"
};

export function jsonResponse(body, status = 200, extra = {}) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: Object.assign({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "Content-Security-Policy": "default-src 'none'",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
    }, CORS, extra)
  });
}

export function preflight() {
  return new Response(null, { status: 204, headers: Object.assign({ "Strict-Transport-Security": "max-age=31536000; includeSubDomains" }, CORS) });
}

function clean(v, max) {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max + 1);
}

// Street-address heuristic, matching the form's "city or postal area, no street address" rule.
const STREET_WORDS = "street|st|avenue|ave|road|rd|lane|ln|drive|boulevard|blvd|way|court|place|square|straat|laan|weg|plein|gasse|strasse|rue|calle";
const STREET_SUFFIX = "straat|laan|gracht|strasse";
const STREET_RE = new RegExp(
  "\\b\\d{1,5}\\s*[a-z]?\\s+(?:[a-z.'-]+\\s+){0,3}(?:" + STREET_WORDS + ")\\b" +
  "|\\b(?:" + STREET_WORDS + ")\\s+\\d{1,5}[a-z]?\\b" +
  "|\\b[a-z]+(?:" + STREET_SUFFIX + ")\\s+\\d{1,5}[a-z]?\\b" +
  "|\\b\\d{1,5}\\s*[a-z]?\\s+[a-z]+(?:" + STREET_SUFFIX + ")\\b" +
  "|\\b(?:street address|house number|apartment|apt\\.?\\s*\\d)\\b",
  "i"
);

export function looksLikeStreetAddress(v) {
  return typeof v === "string" && STREET_RE.test(v);
}

export function searchPartsResult(query) {
  const q = typeof query === "string" ? query.slice(0, 200) : "";
  const matches = searchParts(q).map(({ part }) => publicPart(part));
  const restricted = printYourself(findHomePrintOnly(q));
  return {
    ok: true,
    query: q,
    ...(restricted || {}),
    count: matches.length,
    matches,
    all_parts_url: "https://emitrun.com/parts/",
    hint: restricted
      ? restricted.message + " Print it yourself: " + restricted.print_yourself_url
      : matches.length
      ? "Open a page_url for details, or send a text-only request with POST https://emitrun.com/api/agent/request."
      : "No catalog match. Other small parts can still be requested: describe the part in POST https://emitrun.com/api/agent/request or at https://emitrun.com/#intake-buyer.",
    pilot: PILOT_TERMS
  };
}

export function validateAgentRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Send a JSON object." };
  for (const key of ["file", "files", "upload", "photo", "attachment"]) {
    if (body[key] != null) return { error: "Agent requests are text only. Use the form at https://emitrun.com/#intake-buyer to attach a file." };
  }
  const limits = { part_description: 500, model_number: 120, area: 120, contact: 160 };
  const out = {};
  for (const [key, max] of Object.entries(limits)) {
    if (body[key] != null && typeof body[key] !== "string") return { error: key + " must be text." };
    const v = clean(body[key], max);
    if (v.length > max) return { error: key + " is too long (maximum " + max + " characters)." };
    out[key] = v;
  }
  if (out.part_description.length < 3) return { error: "part_description is required (at least 3 characters)." };
  if (out.area.length < 2) return { error: "area (city or postal area) is required." };
  for (const key of Object.keys(out)) {
    if (looksLikeStreetAddress(out[key])) return { error: "Please share only a city or postal area, no street address." };
  }
  if (out.contact && out.contact.length < 3) return { error: "contact is too short." };
  const extra = { measurements_mm: 120, photo_description: 500, needed_by: 60 };
  for (const [key, max] of Object.entries(extra)) {
    if (body[key] == null || body[key] === "") continue;
    if (typeof body[key] !== "string") return { error: key + " must be text." };
    const v = clean(body[key], max);
    if (v.length > max) return { error: key + " is too long (maximum " + max + " characters)." };
    if (looksLikeStreetAddress(v)) return { error: "Please share only a city or postal area, no street address." };
    out[key] = v;
  }
  if (body.model_url != null && body.model_url !== "") {
    if (typeof body.model_url !== "string") return { error: "model_url must be text." };
    const u = body.model_url.trim();
    if (u.length > 300 || !isAllowedModelUrl(u)) return { error: "model_url must be an https link to a public model page on printables.com/model/... or thingiverse.com/thing:..." };
    out.model_url = u;
  }
  if (body.quantity != null && body.quantity !== "") {
    const q = typeof body.quantity === "string" && /^\d{1,2}$/.test(body.quantity.trim()) ? Number(body.quantity.trim()) : body.quantity;
    if (!Number.isInteger(q) || q < 1 || q > 10) return { error: "quantity must be a whole number from 1 to 10." };
    out.quantity = q;
  }
  if (Array.isArray(body.parts) && body.parts.length) {
    out.parts = sanitizeKitParts(body.parts);
    out.split_allowed = body.split_allowed !== false;
    const firstMat = out.parts.find((part) => part.material);
    if (firstMat) out.material = firstMat.material;
    out.maker_requirements = {
      enclosure: out.parts.some((part) => part.maker_requirements && part.maker_requirements.enclosure),
      hardened_nozzle: out.parts.some((part) => part.maker_requirements && part.maker_requirements.hardened_nozzle)
    };
    out.enclosed = out.maker_requirements.enclosure;
    out.hardened_nozzle = out.maker_requirements.hardened_nozzle;
  }
  return { value: out };
}

export function isAllowedModelUrl(u) {
  if (typeof u !== "string") return false;
  return /^https:\/\/(www\.)?printables\.com\/model\/[A-Za-z0-9][A-Za-z0-9._-]*\/?$/.test(u) ||
    /^https:\/\/(www\.)?thingiverse\.com\/thing:\d+\/?$/.test(u);
}

export const NEXT_STEPS = Object.freeze([
  "Nearby makers are alerted automatically; the first maker to confirm an offer claims the job.",
  "The maker confirms the final price and contacts the buyer.",
  "Nothing is charged online during the pilot."
]);

export const LICENSE_NOTE = "This file is personal-use only (or its license is unknown to EmitRun); we'll look for a free-to-use alternative or ask the designer.";

function refId() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return "ER-AGT-" + s;
}

const dayOf = (now) => new Date(now).toISOString().slice(0, 10);
const UNAVAILABLE = { status: 503, body: { ok: false, error: "Agent requests are not available right now. Please use the form at https://emitrun.com/#intake-buyer." } };

async function visitorHash(db, request, day) {
  const random = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  await db.prepare("INSERT OR IGNORE INTO agent_salts (day, salt) VALUES (?1, ?2)").bind(day, random).run();
  const row = await db.prepare("SELECT salt FROM agent_salts WHERE day = ?1").bind(day).first();
  if (!row || typeof row.salt !== "string" || row.salt.length < 32) throw new Error("salt unavailable");
  const ip = request.headers.get("CF-Connecting-IP") || "missing-client-address";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(row.salt), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("agent:" + ip));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function readBody(request) {
  const type = request.headers.get("content-type") || "";
  if (/^multipart\//i.test(type)) return { error: "Agent requests are text only. File uploads are not accepted here." };
  const buf = await request.arrayBuffer();
  if (buf.byteLength > AGENT_LIMITS.maxBodyBytes) return { error: "Request too large." };
  const text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
  if (/^application\/x-www-form-urlencoded\b/i.test(type)) return { body: Object.fromEntries(new URLSearchParams(text)) };
  try { return { body: JSON.parse(text) }; } catch (e) { return { error: "Invalid JSON." }; }
}

// Core used by POST /api/agent/request and the MCP request_part tool.
// `parsed` is { body } or { error }. Returns { status, body }.
export async function createAgentRequest(env, request, parsed, now = Date.now(), context = null) {
  if (parsed.error) return { status: 400, body: { ok: false, error: parsed.error } };
  const input = parsed.body;
  const { readIdempotencyKey, isDryRun, payloadHash, lookupIdempotency, storeIdempotency } = await import("./idempotency.js");
  const dry = isDryRun(input, request);
  const idemKey = readIdempotencyKey(request, input);
  if (idemKey === null) return { status: 400, body: { ok: false, error: "idempotency_key is too long." } };
  const idemHash = await payloadHash(input && typeof input === "object" ? { ...input, idempotency_key: undefined, dry_run: undefined, sandbox: undefined } : {});
  if (idemKey && env && env.DB && !dry) {
    const hit = await lookupIdempotency(env.DB, "agent_request", idemKey, idemHash, now);
    if (hit && hit.conflict) return { status: 409, body: { ok: false, error: "This Idempotency-Key was already used with a different payload." } };
    if (hit && hit.replay) return { status: hit.status, body: hit.body };
  }
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const restricted = homePrintOnlyPayload(input);
    if (restricted) return { status: 422, body: homePrintOnlyResponse(restricted) };
    const unsafe = checkSafety(input.part_description, input.photo_description, input.model_number, input.measurements_mm, input.model_url);
    if (unsafe) return { status: 400, body: safetyResponse(unsafe) };
  }
  const checked = validateAgentRequest(parsed.body);
  if (checked.error) return { status: 400, body: { ok: false, error: checked.error } };
  if (dry) {
    return {
      status: 200,
      body: {
        ok: true,
        dry_run: true,
        would_create: true,
        part_description: checked.value.part_description,
        area: checked.value.area,
        makers_alerted: false,
        note: "Dry run: nothing was written and no makers were alerted. During the pilot nothing is charged yet."
      }
    };
  }
  const db = env && env.DB;
  if (!db) return UNAVAILABLE;
  const day = dayOf(now);
  let hash;
  try {
    hash = await visitorHash(db, request, day);
    const g = await db.prepare(
      "INSERT INTO agent_request_daily (day, requests) VALUES (?1, 1) ON CONFLICT(day) DO UPDATE SET requests = requests + 1 WHERE requests < ?2"
    ).bind(day, AGENT_LIMITS.globalPerDay).run();
    if (!g || !g.meta || Number(g.meta.changes) < 1) {
      return { status: 429, body: { ok: false, error: "The daily limit for agent requests has been reached. Please try again tomorrow or use https://emitrun.com/#intake-buyer." } };
    }
    const v = await db.prepare(
      "INSERT INTO agent_request_visitors (day, visitor_hash, requests) VALUES (?1, ?2, 1) ON CONFLICT(day, visitor_hash) DO UPDATE SET requests = requests + 1 WHERE requests < ?3"
    ).bind(day, hash, AGENT_LIMITS.perVisitorPerDay).run();
    if (!v || !v.meta || Number(v.meta.changes) < 1) {
      await db.prepare("UPDATE agent_request_daily SET requests = requests - 1 WHERE day = ?1 AND requests > 0").bind(day).run();
      return { status: 429, body: { ok: false, error: "Too many agent requests today. Please try again tomorrow or use https://emitrun.com/#intake-buyer." } };
    }
    await db.prepare("DELETE FROM agent_request_visitors WHERE day < ?1").bind(day).run();
    await db.prepare("DELETE FROM agent_salts WHERE day < ?1").bind(day).run();
  } catch (e) {
    return UNAVAILABLE;
  }
  const d = checked.value;
  const payload = {
    source: "agent",
    project: d.part_description,
    part_description: d.part_description,
    region: d.area,
    pilot_terms_version: "pilot-v0.3",
    unpaid: true
  };
  if (d.model_number) payload.model_number = d.model_number;
  if (parsed.body && parsed.body.channel === "print_link") payload.channel = "print_link";
  for (const key of ["model_url", "measurements_mm", "photo_description", "quantity", "needed_by"]) {
    if (d[key] !== undefined) payload[key] = d[key];
  }
  if (d.parts && d.parts.length) {
    payload.parts = d.parts;
    payload.split_allowed = d.split_allowed !== false;
  }
  captureLocation(payload, request, input && input.country);
  const model = d.model_url ? findModel(d.model_url) : null;
  if (d.model_url) {
    payload.model_license = model ? model.license : "unknown";
    payload.model_commercial_ok = !!(model && model.commercial_ok);
  }
  const createdAt = new Date(now).toISOString();
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = refId();
    try {
      await db.prepare(
        "INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
      ).bind(id, "agent", JSON.stringify(payload), d.contact || "", d.area, createdAt).run();
      if (context) notifyLater(context, { id, role: "agent", createdAt, payload, area: d.area, contact: d.contact });
      if (context) dispatchJobsLater(context, { id, payload, area: d.area, contact: d.contact, photo: null });
      try {
        const { recordRequestedJob } = await import("./fulfilment.js");
        await recordRequestedJob(env, { requestId: id, payload, contact: d.contact, region: d.area, createdAt });
      } catch (e) {}
      const body = {
          ok: true,
          reference: id,
          message: "Request received. Keep the reference. " + PILOT_TERMS.note,
          status: "received",
          status_url: "https://emitrun.com/api/agent/request/" + id,
          next_steps: NEXT_STEPS,
          ...(d.model_url && !payload.model_commercial_ok ? { model_license_note: LICENSE_NOTE } : {}),
          pilot: PILOT_TERMS
        };
      if (idemKey) await storeIdempotency(db, "agent_request", idemKey, idemHash, 201, body, now);
      return { status: 201, body };
    } catch (e) {
      if (!/UNIQUE|PRIMARY KEY/i.test(String(e && e.message))) break;
    }
  }
  return { status: 503, body: { ok: false, error: "Could not save the request right now. Please try again later or use https://emitrun.com/#intake-buyer." } };
}

export async function handleAgentRequestPost(context) {
  const { request, env } = context;
  let parsed;
  try { parsed = await readBody(request); } catch (e) { parsed = { error: "Invalid request body." }; }
  const r = await createAgentRequest(env, request, parsed, Date.now(), context);
  return jsonResponse(r.body, r.status);
}

// ---- AI assistant referral counting (aggregate only) ----
const AI_HOSTS = [
  ["chatgpt.com", "chatgpt"],
  ["chat.openai.com", "chatgpt"],
  ["perplexity.ai", "perplexity"],
  ["gemini.google.com", "gemini"],
  ["copilot.microsoft.com", "copilot"],
  ["claude.ai", "claude"],
  ["grok.com", "grok"]
];
const UTM = { chatgpt: "chatgpt", "chatgpt.com": "chatgpt", openai: "chatgpt", perplexity: "perplexity", "perplexity.ai": "perplexity", gemini: "gemini", copilot: "copilot", claude: "claude", grok: "grok" };

function hostMatches(host, base) {
  return host === base || host.endsWith("." + base);
}

export function aiReferralSource(url, referer) {
  try {
    const utm = (new URL(url).searchParams.get("utm_source") || "").toLowerCase().trim();
    if (utm && UTM[utm]) return UTM[utm];
  } catch (e) {}
  if (!referer) return null;
  try {
    const r = new URL(referer);
    const host = r.hostname.toLowerCase();
    if (hostMatches(host, "x.com") || hostMatches(host, "twitter.com")) return r.pathname.startsWith("/i/grok") ? "grok" : null;
    for (const [base, name] of AI_HOSTS) if (hostMatches(host, base)) return name;
  } catch (e) {}
  return null;
}

export async function countAiReferral(env, source, now = Date.now()) {
  try {
    if (!env || !env.DB || !source) return;
    await env.DB.prepare(
      "INSERT INTO ai_referral_daily (day, source, visits) VALUES (?1, ?2, 1) ON CONFLICT(day, source) DO UPDATE SET visits = visits + 1"
    ).bind(dayOf(now), source).run();
  } catch (e) {
    // Table missing or D1 unavailable: counting is best effort and never affects the page.
  }
}

export { PARTS };

// ---- Request status (reference only; never returns contact details or the request contents) ----
export const REQUEST_STATUSES = Object.freeze(["received", "reviewing", "maker_matched", "claimed", "quoted", "closed"]);
const STATUS_NEXT = {
  received: NEXT_STEPS,
  reviewing: ["EmitRun is looking for a nearby maker.", "A quote arrives by email from hello@emitrun.com.", "Nothing is charged online during the pilot."],
  maker_matched: ["A local maker has been matched.", "A quote arrives by email from hello@emitrun.com.", "Nothing is charged online during the pilot."],
  claimed: ["A nearby maker accepted this request and will contact you by email to arrange Pickup or Delivery.", "Nothing is charged online during the pilot."],
  quoted: ["A quote was sent by email from hello@emitrun.com. Check the inbox and spam folder of the contact email, or email hello@emitrun.com with the reference.", "Nothing is charged online during the pilot."],
  closed: ["This request is closed. Questions: email hello@emitrun.com with the reference."]
};

export function normalizeReference(ref) {
  const r = typeof ref === "string" ? ref.trim().toUpperCase() : "";
  return /^ER-(AGT|BUY)-[A-Z0-9]{8}$/.test(r) ? r : null;
}

// Returns { status, body }. Works before migration 0007 (missing table => "received").
export async function getRequestStatus(env, reference) {
  const ref = normalizeReference(reference);
  if (!ref) return { status: 400, body: { ok: false, error: "Give a reference like ER-AGT-XXXXXXXX." } };
  const db = env && env.DB;
  if (!db) return { status: 503, body: { ok: false, error: "Status is not available right now. Email hello@emitrun.com with the reference." } };
  let row;
  try {
    row = await db.prepare("SELECT id, created_at FROM submissions WHERE id = ?1").bind(ref).first();
  } catch (e) {
    return { status: 503, body: { ok: false, error: "Status is not available right now. Email hello@emitrun.com with the reference." } };
  }
  if (!row) return { status: 404, body: { ok: false, error: "No request with this reference." } };
  let status = "received";
  let updated = row.created_at || null;
  try {
    const s = await db.prepare("SELECT status, updated_at FROM request_status WHERE reference = ?1").bind(ref).first();
    if (s && REQUEST_STATUSES.includes(s.status)) { status = s.status; updated = s.updated_at || updated; }
  } catch (e) {
    // Table not created yet: default to "received".
  }
  let payment = null;
  let pickup = null;
  if (status === "claimed" || status === "maker_matched") {
    const pay = await loadPayment(db, ref);
    if (pay) payment = { price: formatPrice(pay.price_cents, pay.currency), methods: methodLabels(pay.methods) };
    try {
      const c = await db.prepare("SELECT maker_id FROM job_claims WHERE request_id = ?1").bind(ref).first();
      if (c) {
        const m = await db.prepare("SELECT payload_json FROM submissions WHERE id = ?1 AND role = 'maker'").bind(c.maker_id).first();
        let mp = {};
        try { mp = JSON.parse((m && m.payload_json) || "{}"); } catch (e) {}
        if (mp.business_name && mp.walk_in_pickup === true) pickup = "Pickup at " + String(mp.business_name).slice(0, 80);
      }
    } catch (e) {}
  }
  return { status: 200, body: { ok: true, reference: ref, status, updated_at: updated, next_steps: STATUS_NEXT[status], payment, pickup, handover: status === "claimed" ? "The maker contacts the buyer to arrange Pickup or Delivery. Payment is made to the maker at handover." : null, pilot: PILOT_TERMS } };
}

// Light per-isolate limit for status reads (best effort; never blocks on error).
const statusHits = new Map();
export function statusRateLimited(request, now = Date.now()) {
  try {
    const ip = (request && request.headers.get("CF-Connecting-IP")) || "unknown";
    const minute = Math.floor(now / 60000);
    if (statusHits.size > 5000) statusHits.clear();
    const key = minute + ":" + ip;
    const n = (statusHits.get(key) || 0) + 1;
    statusHits.set(key, n);
    for (const k of statusHits.keys()) if (!k.startsWith(minute + ":")) statusHits.delete(k);
    return n > 60;
  } catch (e) { return false; }
}

export async function handleRequestStatusGet(context, reference) {
  if (statusRateLimited(context.request)) return jsonResponse({ ok: false, error: "Too many status checks. Please try again in a minute." }, 429);
  const r = await getRequestStatus(context.env, reference);
  return jsonResponse(r.body, r.status);
}

import { priceEstimate } from "./estimate.js";
import { fitSpec, inferFitClass, madeForYouDraft } from "./fit-model.js";
import { parseSize, parseMaterial } from "./printers.js";
import { loadPayment, formatPrice, methodLabels } from "./payments.js";

export function estimateForAgent(args = {}) {
  const restricted = args && typeof args === "object" ? homePrintOnlyPayload(args) : null;
  if (restricted) {
    return { ok: true, part: typeof args.part === "string" ? args.part.slice(0, 200) : restricted.name, estimate: null, ...printYourself(restricted) };
  }
  const part = typeof args.part === "string" ? args.part.slice(0, 200) : "";
  const material = typeof args.material === "string" ? args.material.slice(0, 80) : "";
  const sizeText = typeof args.size === "string" ? args.size : "";
  const size = parseSize(sizeText);
  const qty = Number(args.quantity);
  const est = priceEstimate({
    slug: part,
    size,
    material: parseMaterial(material) || material,
    quantity: Number.isInteger(qty) && qty >= 1 && qty <= 100 ? qty : 1
  });
  return {
    ok: true,
    part: part || null,
    size_mm: size ? { x: size[0], y: size[1], z: size[2], axes_note: "Parsed size is sorted smallest to largest, so x/y/z here are not the original file axes." } : null,
    area: typeof args.area === "string" ? args.area.slice(0, 120) : (typeof args.postal === "string" ? args.postal.slice(0, 120) : null),
    country: typeof args.country === "string" ? args.country.slice(0, 40) : null,
    protocol: "emitrun.dispatch.v0.1-draft",
    accepts: ["emitrun.dispatch.v0-draft", "emitrun.dispatch.v0.1-draft"],
    estimate_method: "heuristic",
    material: {
      material: parseMaterial(material) || material || "PLA",
      layer_height_mm: 0.2,
      infill_pct: 15,
      color_constraint: "any",
      color: null
    },
    print_profile: {
      layer_height_mm: 0.2,
      layer_height_reason: "Quoted layer height. The gram heuristic uses wall thickness and infill, not layer height.",
      walls: 2,
      wall_thickness_mm: 0.8,
      infill_pct: 15,
      infill_pattern: "gyroid",
      infill_pattern_reason: "Quoted infill pattern. The gram heuristic uses the 15% infill share, not the pattern shape.",
      nozzle_mm: 0.4,
      density_g_cm3: 1.24
    },
    estimated_grams: Math.round(est.grams),
    estimate: { low: est.low, high: est.high, text: est.text, currency: "USD", label: "Illustrative estimate. You see the full price upfront. EmitRun takes a platform fee and the rest goes to the maker. Early access pilot. Nothing is charged yet." },
    estimated_unit_cost_usd: [est.low, est.high],
    minimum_applied: !!est.minimumApplied,
    estimated_price_text: est.minimumApplied && est.low === est.high ? est.text : null,
    platform_fee_pct: null,
    platform_fee_status: "not_set",
    shipping_estimate_usd: null,
    shipping_status: "not_quoted",
    estimated_maker_payout_usd: [est.low, est.high],
    estimated_maker_payout_note: "Equal to the estimated unit cost because the platform fee is not set.",
    note: "Postal area and country do not change the estimate. They are used later to match a nearby maker.",
    maker_match: {
      size_mm: size,
      material: parseMaterial(material) || material || "PLA",
      grams: Math.round(est.grams),
      grams_needed: Math.round(est.grams * 1.15 * 10) / 10,
      enclosure: /^(ASA|ABS|Nylon|PC)$/i.test(parseMaterial(material) || material || ""),
      hardened_nozzle: /PA-?CF|carbon/i.test(parseMaterial(material) || material || ""),
      fit: fitSpec(inferFitClass(part, args.object, args.description))
    },
    fit: fitSpec(inferFitClass(part, args.object, args.description)),
    made_for_you: madeForYouDraft({ label: part, objectType: args.object || part, diameter_mm: args.diameter_mm })
  };
}

export function compareOptions(args = {}) {
  const part = typeof args.part === "string" ? args.part.slice(0, 200) : "";
  const size = parseSize(typeof args.size === "string" ? args.size : "");
  const qty = Number(args.quantity);
  const quantity = Number.isInteger(qty) && qty >= 1 && qty <= 100 ? qty : 1;
  const materials = ["PLA", "PETG", "TPU", "ASA"];
  const options = materials.map((material) => {
    const est = priceEstimate({ slug: part, size, material, quantity });
    const hours = Math.max(1, Math.round((est.grams / 30) * 10) / 10);
    return {
      material,
      process: material === "TPU" ? "fdm" : "fdm",
      estimate_usd: { low: est.low, high: est.high, text: est.text },
      typical_time: hours + " h print time, plus maker lead time",
      grams: Math.round(est.grams),
      grams_needed: Math.round(est.grams * 1.15 * 10) / 10,
      enclosure: material === "ASA" || material === "ABS",
      hardened_nozzle: false,
      fit: fitSpec(inferFitClass(part, args.object, args.description)),
      note: "Illustrative estimate. During the pilot nothing is charged yet."
    };
  });
  return { ok: true, part: part || null, size_mm: size, quantity, currency: "USD", options, fit: fitSpec(inferFitClass(part, args.object, args.description)), live: true };
}

export async function createApprovalRequest(env, request, args, now = Date.now()) {
  const { isDryRun, readIdempotencyKey, payloadHash, lookupIdempotency, storeIdempotency } = await import("./idempotency.js");
  const { randomToken, sha256Hex } = await import("./hash.js");
  const dry = isDryRun(args, request);
  const checked = validateAgentRequest(args || {});
  if (checked.error) return { status: 400, body: { ok: false, error: checked.error } };
  const unsafe = checkSafety(checked.value.part_description, checked.value.photo_description, checked.value.model_number, checked.value.measurements_mm, checked.value.model_url);
  if (unsafe) return { status: 400, body: safetyResponse(unsafe) };
  if (dry) {
    return { status: 200, body: { ok: true, dry_run: true, would_create_approval: true, makers_alerted: false, payload: checked.value } };
  }
  if (!env || !env.DB) return UNAVAILABLE;
  const idemKey = readIdempotencyKey(request, args);
  const hash = await payloadHash(checked.value);
  if (idemKey) {
    const hit = await lookupIdempotency(env.DB, "create_request", idemKey, hash, now);
    if (hit && hit.conflict) return { status: 409, body: { ok: false, error: "This Idempotency-Key was already used with a different payload." } };
    if (hit && hit.replay) return { status: hit.status, body: hit.body };
  }
  const approvalId = "ER-APPR-" + randomToken(6).replace(/[^A-Za-z0-9]/g, "").slice(0, 8).toUpperCase();
  const token = randomToken(24);
  const origin = request ? new URL(request.url).origin : "https://emitrun.com";
  try {
    await env.DB.prepare(
      "INSERT INTO request_approvals (approval_id, token_hash, payload_json, payload_hash, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
    ).bind(approvalId, await sha256Hex(token), JSON.stringify(checked.value), hash, new Date(now).toISOString(), new Date(now + 24 * 3600000).toISOString()).run();
  } catch (e) {
    return { status: 503, body: { ok: false, error: "Approval is not available until the fulfilment migration is applied." } };
  }
  const body = {
    ok: true,
    approval_required: true,
    approval_url: origin + "/approve?id=" + encodeURIComponent(approvalId) + "&t=" + encodeURIComponent(token),
    makers_alerted: false,
    message: "A person must open the approval link before this request is sent to makers. During the pilot nothing is charged yet.",
    pilot: PILOT_TERMS
  };
  if (idemKey) await storeIdempotency(env.DB, "create_request", idemKey, hash, 200, body, now);
  return { status: 200, body };
}

export async function cancelAgentRequest(env, reference) {
  const ref = normalizeReference(reference);
  if (!ref) return { status: 400, body: { ok: false, error: "Give a reference like ER-AGT-XXXXXXXX." } };
  const db = env && env.DB;
  if (!db) return { status: 503, body: { ok: false, error: "Cancel is not available right now." } };
  const row = await db.prepare("SELECT id FROM submissions WHERE id = ?1 AND role IN ('buyer', 'agent')").bind(ref).first();
  if (!row) return { status: 404, body: { ok: false, error: "No request with this reference." } };
  const nowIso = new Date().toISOString();
  await db.prepare("INSERT INTO request_status (reference, status, updated_at) VALUES (?1, 'closed', ?2) ON CONFLICT(reference) DO UPDATE SET status = 'closed', updated_at = ?2").bind(ref, nowIso).run();
  try {
    await db.prepare("UPDATE job_searches SET cancelled_at = ?2, stage = 4, next_step_at = NULL WHERE request_id = ?1").bind(ref, nowIso).run();
  } catch (e) {}
  return { status: 200, body: { ok: true, reference: ref, status: "closed", message: "This request is cancelled. Nearby makers will not be asked to take it." } };
}
