// EmitRun keyless agent interface: parts search, unpaid text-only requests, AI referral counting.
// No file uploads, no R2 writes, no raw IP addresses, no cookies.
import { PARTS, PILOT_NOTE, publicPart, searchParts } from "./parts-catalog.js";
import { notifyLater } from "./notify.js";

export const AGENT_LIMITS = Object.freeze({ perVisitorPerDay: 5, globalPerDay: 500, maxBodyBytes: 4 * 1024 });

export const PILOT_TERMS = Object.freeze({
  status: "invite-only unpaid early-access pilot",
  paid: false,
  order_placed: false,
  note: PILOT_NOTE,
  terms_url: "https://emitrun.com/terms"
});

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id",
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
  return {
    ok: true,
    query: q,
    count: matches.length,
    matches,
    all_parts_url: "https://emitrun.com/parts/",
    hint: matches.length
      ? "Open a page_url for details, or send an unpaid text-only request with POST https://emitrun.com/api/agent/request."
      : "No catalog match. Other small parts can still be requested: describe the part in POST https://emitrun.com/api/agent/request or at https://emitrun.com/#intake?tab=buyer.",
    pilot: PILOT_TERMS
  };
}

export function validateAgentRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Send a JSON object." };
  for (const key of ["file", "files", "upload", "photo", "attachment"]) {
    if (body[key] != null) return { error: "Agent requests are text only. Use the form at https://emitrun.com/#intake?tab=buyer to attach a file." };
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
  return { value: out };
}

function refId() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return "ER-AGT-" + s;
}

const dayOf = (now) => new Date(now).toISOString().slice(0, 10);
const UNAVAILABLE = { status: 503, body: { ok: false, error: "Agent requests are not available right now. Please use the form at https://emitrun.com/#intake?tab=buyer." } };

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
  const checked = validateAgentRequest(parsed.body);
  if (checked.error) return { status: 400, body: { ok: false, error: checked.error } };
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
      return { status: 429, body: { ok: false, error: "The daily limit for agent requests has been reached. Please try again tomorrow or use https://emitrun.com/#intake?tab=buyer." } };
    }
    const v = await db.prepare(
      "INSERT INTO agent_request_visitors (day, visitor_hash, requests) VALUES (?1, ?2, 1) ON CONFLICT(day, visitor_hash) DO UPDATE SET requests = requests + 1 WHERE requests < ?3"
    ).bind(day, hash, AGENT_LIMITS.perVisitorPerDay).run();
    if (!v || !v.meta || Number(v.meta.changes) < 1) {
      await db.prepare("UPDATE agent_request_daily SET requests = requests - 1 WHERE day = ?1 AND requests > 0").bind(day).run();
      return { status: 429, body: { ok: false, error: "Too many agent requests today. Please try again tomorrow or use https://emitrun.com/#intake?tab=buyer." } };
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
  const createdAt = new Date(now).toISOString();
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = refId();
    try {
      await db.prepare(
        "INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
      ).bind(id, "agent", JSON.stringify(payload), d.contact || "", d.area, createdAt).run();
      if (context) notifyLater(context, { id, role: "agent", createdAt, payload, area: d.area, contact: d.contact });
      return {
        status: 201,
        body: {
          ok: true,
          reference: id,
          message: "Request saved as an unpaid expression of interest. Keep the reference. " + PILOT_NOTE,
          pilot: PILOT_TERMS
        }
      };
    } catch (e) {
      if (!/UNIQUE|PRIMARY KEY/i.test(String(e && e.message))) break;
    }
  }
  return { status: 503, body: { ok: false, error: "Could not save the request right now. Please try again later or use https://emitrun.com/#intake?tab=buyer." } };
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
