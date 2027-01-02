// POST /api/transcribe: speech becomes text with Cloudflare Workers AI.
// Audio exists only in request memory and is never stored or logged.
import { checkSafety, safetyResponse } from "../_shared/safety.js";
import { turnstileConfig } from "../_shared/turnstile.js";
import { matchKeywords, requestUrl, PHOTO_LIMITS } from "./photo-match.js";
import { searchParts, findHomePrintOnly, homePrintOnlyResponse } from "../_shared/parts-catalog.js";
import { notAPart, clarifyingQuestion } from "../_shared/match-quality.js";
import { logOutcomeLater } from "../_shared/match-outcomes.js";
import { logPhraseTermMatchLater } from "../_shared/part-term-log.js";
import { identifySnapObject } from "../_shared/snap-object.js";
import { decorateOption } from "../_shared/snap-options.js";

export const VOICE_LIMITS = Object.freeze({ visitorDaily: 10, maxSeconds: 30, maxBytes: 44 + 16000 * 2 * 30 });
export const WHISPER_MODEL = "@cf/openai/whisper-large-v3-turbo";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
});
const unavailable = () => json({ ok: false, error: "Voice description is not available right now. Please type what's broken instead." }, 503);

function resultFor(text, context) {
  const transcript = String(text || "").replace(/\s+/g, " ").trim();
  const unsafe = checkSafety(transcript);
  if (unsafe) {
    logOutcomeLater(context, "unsafe", "voice", unsafe.category || "unsafe");
    return json(safetyResponse(unsafe), 422);
  }
  if (!transcript) return json({ ok: false, error: "We couldn't hear a description. Please try again or type what's broken." }, 422);
  const restricted = findHomePrintOnly(transcript);
  if (restricted) return json({ ...homePrintOnlyResponse(restricted), ok: true, voice: true, transcript, description: transcript.slice(0, 150), matches: [], closest: [], request_url: restricted.official_url });
  // Spoken descriptions contain filler words; keep the full transcript for display and editing.
  const shown = transcript.slice(0, 600);
  const searchable = shown.replace(/\b(i|have|need|want|looking|for|the|this|that|there|here|lost|lost|just|please|can|you|help|make|made|get|got|some|something|thing|really|very|about|with|and|its|it's)\b/gi, " ");
  const notPart = notAPart(shown);
  if (notPart) {
    logOutcomeLater(context, "not_a_part", "voice", shown);
    return json({ ok: true, voice: true, transcript: shown, description: shown.slice(0, 150), not_a_part: notPart, matches: [], closest: [], request_url: requestUrl(shown) });
  }
  const scored = searchParts(searchable).slice(0, 6);
  const matches = matchKeywords(searchable, 6).filter(Boolean).map((m) => {
    const hit = scored.find((x) => x.part.slug === m.slug);
    return { ...m, score: hit ? hit.score : 0 };
  });
  logPhraseTermMatchLater(context, { phrase: shown, source: "describe" });
  if (!matches.length) logOutcomeLater(context, "miss", "voice", shown);
  const clarify = clarifyingQuestion(matches, { lowConfidence: matches.length > 1 && matches[0].score <= 2 });
  if (clarify) logOutcomeLater(context, "clarify_asked", "voice", shown);
  const object = identifySnapObject(searchable || shown, null);
  const options = matches.map((card) => decorateOption(card, object)).filter((card) => card.thumbnail || (card.mesh_url && !/[?&]draft=block(?:&|$)/.test(card.mesh_url)));
  const body = { ok: true, voice: true, transcript: shown, description: shown.slice(0, 150), object, options, matches: options.length ? options : matches, closest: [], request_url: requestUrl(shown) };
  if (clarify) body.clarify = clarify;
  return json(body);
}

async function readForm(request) {
  const max = VOICE_LIMITS.maxBytes + 16384;
  if (Number(request.headers.get("content-length") || 0) > max) return { error: 413 };
  if (!request.body) return { error: 400 };
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        value.fill(0);
        await reader.cancel().catch(() => {});
        return { error: 413 };
      }
      chunks.push(value);
    }
    const joined = new Uint8Array(size);
    let offset = 0;
    for (const c of chunks) { joined.set(c, offset); offset += c.byteLength; }
    try {
      const form = await new Response(joined, { headers: { "Content-Type": request.headers.get("content-type") || "" } }).formData();
      return { form };
    } finally {
      joined.fill(0);
    }
  } catch (e) {
    return { error: 400 };
  } finally {
    for (const c of chunks) c.fill(0);
  }
}

function validWav(bytes) {
  if (bytes.length < 46) return false;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  return tag(0) === "RIFF" && tag(8) === "WAVE" && tag(12) === "fmt " && tag(36) === "data" &&
    v.getUint32(4, true) === bytes.length - 8 && v.getUint32(16, true) === 16 &&
    v.getUint16(20, true) === 1 && v.getUint16(22, true) === 1 &&
    v.getUint32(24, true) === 16000 && v.getUint32(28, true) === 32000 &&
    v.getUint16(32, true) === 2 && v.getUint16(34, true) === 16 &&
    v.getUint32(40, true) === bytes.length - 44 && (bytes.length - 44) % 2 === 0;
}

async function verify(env, request, token) {
  const cfg = turnstileConfig(env);
  if (!cfg.required) return true;
  if (!cfg.siteKey || !cfg.secret || typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const form = new URLSearchParams();
    form.set("secret", cfg.secret);
    form.set("response", token);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return false;
    const r = await res.json();
    return Boolean(r && r.success === true && r.action === "photo_match" && r.hostname === new URL(request.url).hostname);
  } catch (e) { return false; }
}

async function reserve(db, request) {
  try {
    const day = new Date().toISOString().slice(0, 10);
    const ip = request.headers.get("CF-Connecting-IP") || "missing-client-address";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(day + ":emitrun-voice:" + ip));
    const visitor = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const v = await db.prepare(
      "INSERT INTO photo_match_visitor (day, visitor_hash, calls) VALUES (?1, ?2, 1) " +
      "ON CONFLICT(day, visitor_hash) DO UPDATE SET calls = calls + 1 WHERE calls < ?3 RETURNING calls"
    ).bind(day, visitor, VOICE_LIMITS.visitorDaily).first();
    if (!v) return "visitor";
    // Shared with photo matching: one transcription counts as one call toward the same daily AI cap.
    const g = await db.prepare(
      "INSERT INTO photo_match_daily (day, calls) VALUES (?1, 1) " +
      "ON CONFLICT(day) DO UPDATE SET calls = calls + 1 WHERE calls + 1 <= ?2 RETURNING calls"
    ).bind(day, PHOTO_LIMITS.aiDaily).first();
    return g ? "ok" : "global";
  } catch (e) { return "unavailable"; }
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Bad origin." }, 403);

  const { form, error } = await readForm(request);
  if (error) return json({ ok: false, error: error === 413 ? "Recording is too long. Please record up to 30 seconds." : "Send a recording as form data." }, error);

  // Editing the transcript only repeats the catalog search; it does not call AI or store text.
  const edited = form.get("text");
  if (typeof edited === "string") {
    if (edited.length > 600) return json({ ok: false, error: "Please shorten the description to 600 characters." }, 400);
    return resultFor(edited, context);
  }

  const audio = form.get("audio");
  if (!audio || typeof audio === "string") return json({ ok: false, error: "No recording." }, 400);
  if (audio.size > VOICE_LIMITS.maxBytes) return json({ ok: false, error: "Recording is too long. Please record up to 30 seconds." }, 413);
  if (!(await verify(env, request, form.get("cf-turnstile-response")))) {
    return json({ ok: false, error: "Verification failed. Please try again." }, 403);
  }
  if (!env.DB || !env.AI) return unavailable();

  let bytes = null;
  try {
    bytes = new Uint8Array(await audio.arrayBuffer());
    if (!validWav(bytes)) return json({ ok: false, error: "Please send a recording of up to 30 seconds." }, 415);
    const slot = await reserve(env.DB, request);
    if (slot === "visitor") return json({ ok: false, error: "You reached today's limit of 10 voice descriptions. Please type what's broken instead." }, 429);
    if (slot === "global") return json({ ok: false, error: "Today's voice and photo limit has been reached. Please type what's broken instead." }, 429);
    if (slot !== "ok") return unavailable();

    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    const input = { audio: btoa(binary), task: "transcribe", vad_filter: true, condition_on_previous_text: false };
    binary = "";
    let result;
    try {
      result = await env.AI.run(WHISPER_MODEL, input);
    } finally {
      input.audio = "";
    }
    return resultFor(result && result.text, context);
  } catch (e) {
    return unavailable();
  } finally {
    if (bytes) bytes.fill(0);
    form.delete("audio");
  }
}
