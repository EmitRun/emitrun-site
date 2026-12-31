// POST /api/printer-identify: a maker's printer photo is described by Workers AI and matched
// against the printer database. The photo is processed in memory and never stored.
import { turnstileConfig } from "../_shared/turnstile.js";
import { identifyPrinter, PRINTERS, printerCard } from "../_shared/printers.js";
import { PHOTO_LIMITS, VISION_MODEL } from "./photo-match.js";

export const PRINTER_PHOTO_LIMITS = Object.freeze({ visitorDaily: 10, maxBytes: PHOTO_LIMITS.maxBytes });

const PROMPT = "Look at this photo. First read any visible brand name, logo and model label on the 3D printer, including small text on its frame, screen, print head or base. Identify the brand first, then the model from that brand. Common brands are Bambu Lab, Prusa, Creality, Elegoo, Anycubic, Sovol, Qidi, Flashforge, Formlabs and Ultimaker. If no brand or label is readable, identify the printer by its shape. Reply only with the brand and model, then a comma and confidence high or low. Example: Bambu Lab P1S, confidence high. If you cannot identify the exact model, give the brand with confidence low. If it is not a 3D printer, reply exactly: not a printer.";
const FALLBACK = { ok: false, fallback: true, message: "Printer photo check is not available right now. Pick your printer from the list instead." };

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
});

async function verifyTurnstile(env, request, token) {
  const cfg = turnstileConfig(env);
  if (!cfg.required) return true;
  if (!cfg.siteKey || !cfg.secret) return false;
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const form = new URLSearchParams();
    form.set("secret", cfg.secret);
    form.set("response", token);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return false;
    const result = await res.json();
    return Boolean(result && result.success === true && result.action === "photo_match" &&
      result.hostname === new URL(request.url).hostname);
  } catch (e) {
    return false;
  }
}

async function visitorHash(request, day) {
  const ip = request.headers.get("CF-Connecting-IP") || "missing-client-address";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(day + ":emitrun-printer-photo:" + ip));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function reserveVisitor(db, visitor, day) {
  const v = await db.prepare(
    "INSERT INTO photo_match_visitor (day, visitor_hash, calls) VALUES (?1, ?2, 1) " +
    "ON CONFLICT(day, visitor_hash) DO UPDATE SET calls = calls + 1 WHERE calls < ?3 RETURNING calls"
  ).bind(day, visitor, PRINTER_PHOTO_LIMITS.visitorDaily).first();
  return Boolean(v);
}

function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function describe(ai, bytes, mime) {
  const result = await ai.run(VISION_MODEL, {
    messages: [{ role: "user", content: [
      { type: "text", text: PROMPT },
      { type: "image_url", image_url: { url: "data:" + mime + ";base64," + toBase64(bytes) } }
    ] }],
    max_tokens: 60
  });
  const content = result && result.choices && result.choices[0] && result.choices[0].message && result.choices[0].message.content;
  const text = typeof content === "string" ? content : Array.isArray(content)
    ? content.map((c) => typeof c === "string" ? c : (c && c.text) || "").join(" ")
    : result && typeof result.response === "string" ? result.response : "";
  return String(typeof text === "string" ? text : "").replace(/\s+/g, " ").trim().slice(0, 200);
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === "GET") {
    const cfg = turnstileConfig(env);
    return json({ siteKey: cfg.required ? cfg.siteKey : null, printers: PRINTERS.map(printerCard) });
  }
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Bad origin." }, 403);
  let form;
  try { form = await request.formData(); } catch (e) { return json({ ok: false, error: "Send the photo as form data." }, 400); }
  const photo = form.get("photo");
  if (!photo || typeof photo === "string") return json({ ok: false, error: "No photo." }, 400);
  if (photo.size > PRINTER_PHOTO_LIMITS.maxBytes) return json({ ok: false, error: "Photo too large." }, 413);
  const bytes = new Uint8Array(await photo.arrayBuffer());
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45;
  if (!isJpeg && !isPng && !isWebp) return json({ ok: false, error: "Please send a photo (JPEG, PNG or WebP)." }, 415);
  const mime = isJpeg ? "image/jpeg" : isPng ? "image/png" : "image/webp";
  if (!(await verifyTurnstile(env, request, form.get("cf-turnstile-response")))) {
    return json({ ok: false, error: "Verification failed. Please try again." }, 403);
  }
  if (!env.DB || !env.AI) return json(FALLBACK, 503);
  const day = new Date().toISOString().slice(0, 10);
  try {
    if (!(await reserveVisitor(env.DB, await visitorHash(request, day), day))) {
      return json({ ...FALLBACK, message: "You reached today's printer photo limit. Pick your printer from the list instead." }, 429);
    }
    const g = await env.DB.prepare(
      "INSERT INTO photo_match_daily (day, calls) VALUES (?1, 1) " +
      "ON CONFLICT(day) DO UPDATE SET calls = calls + 1 WHERE calls + 1 <= ?2 RETURNING calls"
    ).bind(day, PHOTO_LIMITS.aiDaily).first();
    if (!g) return json({ ...FALLBACK, message: "Today's photo checks are used up. Pick your printer from the list instead." }, 429);
  } catch (e) {
    return json(FALLBACK, 503);
  }
  let seen = "";
  let timer;
  try {
    seen = await Promise.race([
      describe(env.AI, bytes, mime),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), 20000); })
    ]);
  } catch (e) { return json(FALLBACK, 503); }
  finally { clearTimeout(timer); bytes.fill(0); }
  if (!seen) return json(FALLBACK, 503);
  const found = identifyPrinter(seen);
  return json({ ok: true, status: found.status, description: found.seen, match: found.match || null, choices: found.choices || [] });
}
