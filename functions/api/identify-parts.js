// POST /api/identify-parts: same vision model as homepage snap. Photo is processed in memory and never stored.
import { PHOTO_LIMITS, reservePhotoCall } from "./photo-match.js";
import { turnstileConfig } from "../_shared/turnstile.js";
import {
  identifyPhoto, dryRunIdentify, sniffImage, jsonResponse, suggestedMatches,
  readIdempotent, writeIdempotent, kitFromParts
} from "../_shared/identify-parts.js";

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
    return Boolean(result && result.success === true && result.hostname === new URL(request.url).hostname);
  } catch (e) {
    return false;
  }
}

async function visitorHash(db, request, day) {
  const salt = day + ":emitrun-photo-match";
  const ip = request.headers.get("CF-Connecting-IP") || "missing-client-address";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ":" + ip));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function decodeBase64(text) {
  const raw = String(text || "").replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "");
  const bin = atob(raw);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function readImage(request) {
  const type = request.headers.get("content-type") || "";
  if (type.includes("application/json")) {
    const body = await request.json();
    if (body && body.dry_run) return { dry_run: true, body };
    if (body && typeof body.image_base64 === "string") {
      const bytes = decodeBase64(body.image_base64);
      return { bytes, body, token: body.turnstile || "" };
    }
    if (body && typeof body.image_url === "string" && /^https:\/\//i.test(body.image_url)) {
      const res = await fetch(body.image_url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return { error: "Could not read that image URL.", status: 400, body };
      const buf = new Uint8Array(await res.arrayBuffer());
      return { bytes: buf, body, token: body.turnstile || "" };
    }
    return { error: "Send image_base64 or image_url.", status: 400, body };
  }
  const form = await request.formData();
  const photo = form.get("photo");
  if (!photo || typeof photo === "string") return { error: "No photo.", status: 400 };
  return { bytes: new Uint8Array(await photo.arrayBuffer()), token: form.get("cf-turnstile-response") || "", body: { idempotency_key: form.get("idempotency_key"), part_query: form.get("part_query") } };
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === "GET") {
    const cfg = turnstileConfig(env);
    return jsonResponse({ siteKey: cfg.required ? cfg.siteKey : null });
  }
  if (request.method !== "POST") return jsonResponse({ ok: false, error: "Use POST." }, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return jsonResponse({ ok: false, error: "Bad origin." }, 403);

  let input;
  try { input = await readImage(request); } catch (e) { return jsonResponse({ ok: false, error: "Send a photo." }, 400); }
  if (input.dry_run) return jsonResponse(dryRunIdentify());
  if (input.error) return jsonResponse({ ok: false, error: input.error }, input.status || 400);
  const bytes = input.bytes;
  if (!bytes || bytes.length > PHOTO_LIMITS.maxBytes) return jsonResponse({ ok: false, error: "Photo too large." }, 413);
  const mime = sniffImage(bytes);
  if (!mime) return jsonResponse({ ok: false, error: "Please send a photo (JPEG, PNG or WebP)." }, 415);

  const key = input.body && typeof input.body.idempotency_key === "string" ? input.body.idempotency_key.slice(0, 80) : "";
  if (key) {
    const cached = await readIdempotent(key);
    if (cached) return jsonResponse({ ...cached, idempotent: true });
  }

  if (!(await verifyTurnstile(env, request, input.token))) {
    return jsonResponse({ ok: false, error: "Verification failed. Please try again." }, 403);
  }
  if (!env.DB || !env.AI) return jsonResponse({ ok: false, fallback: true, message: "Photo matching is not available right now. Type what's broken instead." }, 503);
  const day = new Date().toISOString().slice(0, 10);
  const slot = await reservePhotoCall(env.DB, await visitorHash(env.DB, request, day), day, 1);
  if (!slot.ok) {
    if (slot.reason === "visitor_limit") return jsonResponse({ ok: false, message: "You reached today's photo limit. Type what's broken instead." }, 429);
    return jsonResponse({ ok: false, fallback: true, message: "Photo matching is not available right now. Type what's broken instead." }, 503);
  }

  try {
    const result = await identifyPhoto(env, bytes, mime, { part_query: input.body && input.body.part_query });
    if (input.body && Array.isArray(input.body.selected_ids)) {
      result.kit = kitFromParts(result.parts, input.body.selected_ids);
    }
    if (key) await writeIdempotent(key, result);
    return jsonResponse(result);
  } catch (e) {
    return jsonResponse({ ok: false, fallback: true, message: "Photo matching is not available right now. Type what's broken instead." }, 503);
  }
}

export async function searchPartFiles(query, brand) {
  return suggestedMatches(query, brand);
}
