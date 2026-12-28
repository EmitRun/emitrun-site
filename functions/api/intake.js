// EmitRun early-access intake endpoint (Cloudflare Pages Function + D1).
// Stores no IP address and writes no personal data to logs.

const MAX_BYTES = 8 * 1024;
const PILOT_TERMS_VERSION = "pilot-v0.2";

const MAKER_CATEGORIES = [
  "Home 3D Printer (FDM/SLA/SLS)",
  "Small CNC Mill (3-Axis/5-Axis)",
  "Laser / Sheet Metal"
];
const BUYER_PROCESSES = ["3D Print", "CNC Machining", "Hybrid 3D + CNC Swarm"];

function json(body, status, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "Content-Security-Policy": "default-src 'none'",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
    }, extra || {})
  });
}

function clean(v, max) {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
}

function refId(role) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return (role === "maker" ? "ER-MKR-" : "ER-BUY-") + s;
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed. Use POST." }, 405, { Allow: "POST" });
  }

  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_BYTES) return json({ ok: false, error: "Payload too large." }, 400);

  let text;
  try {
    const buf = await request.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return json({ ok: false, error: "Payload too large." }, 400);
    text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch (e) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  let body;
  try { body = JSON.parse(text); } catch (e) {
    return json({ ok: false, error: "Invalid JSON." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Invalid request." }, 400);
  }

  // Honeypot: bots that fill the hidden field get a silent success and nothing is stored.
  if (typeof body.website_url === "string" && body.website_url.trim() !== "") {
    return json({ ok: true }, 200);
  }

  const role = body.role;
  if (role !== "maker" && role !== "buyer") {
    return json({ ok: false, error: "role must be \"maker\" or \"buyer\"." }, 400);
  }

  const data = body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data : {};
  const contact = clean(body.contact, 160);
  if (contact.length < 3) return json({ ok: false, error: "A contact (email, X handle, or GitHub handle) is required." }, 400);

  const termsAccepted = body.pilot_terms_accepted === true || data.pilot_terms_accepted === true;
  if (!termsAccepted) {
    return json({ ok: false, error: "The early-access pilot acceptance box must be ticked." }, 400);
  }

  const region = clean(data.region, 120);
  if (!region) return json({ ok: false, error: role === "maker" ? "City & country is required." : "Target delivery region is required." }, 400);

  const payload = { pilot_terms_accepted: true, pilot_terms_version: PILOT_TERMS_VERSION };

  if (role === "maker") {
    const cats = Array.isArray(data.categories) ? data.categories.filter((c) => MAKER_CATEGORIES.includes(c)) : [];
    const unique = Array.from(new Set(cats));
    if (!unique.length) return json({ ok: false, error: "Pick at least one machine category." }, 400);
    const models = clean(data.models, 200);
    if (!models) return json({ ok: false, error: "Machine model(s) are required." }, 400);
    payload.categories = unique;
    payload.models = models;
    payload.materials = clean(data.materials, 200);
    payload.region = region;
    payload.hourly_rate = clean(data.hourly_rate, 40);
  } else {
    const project = clean(data.project, 160);
    if (!project) return json({ ok: false, error: "Part / project name is required." }, 400);
    const qty = Number(data.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000) return json({ ok: false, error: "Quantity must be a whole number of at least 1." }, 400);
    if (!BUYER_PROCESSES.includes(data.process)) return json({ ok: false, error: "Choose a valid process." }, 400);
    payload.project = project;
    payload.quantity = qty;
    payload.process = data.process;
    payload.region = region;
    payload.timeline = clean(data.timeline, 80);
    payload.file_details = clean(data.file_details, 1000);
  }

  if (!env.DB) return json({ ok: false, error: "Intake storage unavailable." }, 503);

  const createdAt = new Date().toISOString();
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = refId(role);
    try {
      await env.DB.prepare(
        "INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
      ).bind(id, role, JSON.stringify(payload), contact, region, createdAt).run();
      return json({ ok: true, id }, 201);
    } catch (e) {
      if (!/UNIQUE|PRIMARY KEY/i.test(String(e && e.message))) break;
    }
  }
  return json({ ok: false, error: "Could not save your submission. Please try again." }, 500);
}
