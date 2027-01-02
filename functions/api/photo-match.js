// POST /api/photo-match: a visitor's photo of a broken part is described by free Cloudflare Workers AI,
// matched against the parts catalog, and the matches are returned. Photos are processed in memory and never stored.
import { checkPhotoSafety, stripUnsafeWord } from "../_shared/safety.js";
import { PARTS, searchParts, printYourself, findHomePrintOnly, homePrintOnlyResponse } from "../_shared/parts-catalog.js";
import { embedPhoto, rankByPictureDetailed, partCard, candidateSlugs } from "../_shared/picture-match.js";
import { logPhotoMissLater } from "../_shared/wanted.js";
import { notAPart } from "../_shared/match-quality.js";
import { logOutcomeLater } from "../_shared/match-outcomes.js";
import { encodeInt16, loadLearnedVectors } from "../_shared/learned.js";
import { turnstileConfig } from "../_shared/turnstile.js";
import { isEmail, MAIL_LIMITS } from "../_shared/notify.js";
import { IDENTIFY_PROMPT, IDENTIFY_MAX_TOKENS, parseIdentifyResult, keywordsFromIdentify, routeParts, publicIdentify, kitFromParts, PILOT_NOTE, SWARM_NOTE } from "../_shared/identify-parts.js";
import { identifySnapObject, rankSnapMatches, listedSizeMm } from "../_shared/snap-object.js";
import { priceEstimate } from "../_shared/estimate.js";
import { buildSnapOptions } from "../_shared/snap-options.js";
import { aiDesignEnabled } from "../_shared/ai-design.js";
import { bestPartTerm, tieBreakByTerms } from "../_shared/part-terms.js";
import { logPhraseTermMatchLater } from "../_shared/part-term-log.js";

export const PHOTO_LIMITS = Object.freeze({ visitorDaily: 10, aiDaily: 300, maxBytes: 3 * 1024 * 1024 });
export const VISION_MODEL = "@cf/mistralai/mistral-small-3.1-24b-instruct";
const PROMPT = IDENTIFY_PROMPT;
const FALLBACK = { ok: false, fallback: true, search_url: "/parts/search", message: "Photo matching is not available right now. Type what's broken instead." };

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

async function visitorHash(db, request, day) {
  const salt = day + ":emitrun-photo-match";
  const ip = request.headers.get("CF-Connecting-IP") || "missing-client-address";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ":" + ip));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Reserve one AI call: per visitor per day and a global daily cap. Fails closed.
// One photo uses up to two AI calls (keyword description + picture embedding); both count toward the daily cap.
export async function reservePhotoCall(db, visitor, day, aiCalls = 2) {
  try {
    const v = await db.prepare(
      "INSERT INTO photo_match_visitor (day, visitor_hash, calls) VALUES (?1, ?2, 1) " +
      "ON CONFLICT(day, visitor_hash) DO UPDATE SET calls = calls + 1 WHERE calls < ?3 RETURNING calls"
    ).bind(day, visitor, PHOTO_LIMITS.visitorDaily).first();
    if (!v) return { ok: false, reason: "visitor_limit" };
    const g = await db.prepare(
      "INSERT INTO photo_match_daily (day, calls) VALUES (?1, ?3) " +
      "ON CONFLICT(day) DO UPDATE SET calls = calls + ?3 WHERE calls + ?3 <= ?2 RETURNING calls"
    ).bind(day, PHOTO_LIMITS.aiDaily, aiCalls).first();
    if (!g) return { ok: false, reason: "daily_limit" };
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: "unavailable" };
  }
}

export function cleanKeywords(text) {
  return String(text || "").replace(/```/g, " ").replace(/[\r\n]+/g, ", ").replace(/\s+/g, " ").trim().slice(0, 200);
}

export function matchKeywords(keywords, limit = 3) {
  try {
    return searchParts(keywords).slice(0, limit).map(({ part }) => {
      const m = (part.models || [])[0];
      return {
        slug: part.slug, title: part.title, url: "https://emitrun.com/parts/" + part.slug,
        // Best listed model (free-to-use first). stl is null: model files are not fetched or hosted, so the page shows a tilt preview.
        model: m ? { title: m.title, designer: m.designer, license: m.license, url: m.url, commercial_ok: !!m.commercial_ok } : null,
        stl: null,
        ...(printYourself(part) || {})
      };
    });
  } catch (e) {
    return [];
  }
}

export function requestUrl(keywords) {
  return "https://emitrun.com/?part=" + encodeURIComponent(keywords.slice(0, 150)) + "#intake-buyer";
}

function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function describePhoto(ai, bytes, mime) {
  const result = await ai.run(VISION_MODEL, {
    messages: [{ role: "user", content: [
      { type: "text", text: PROMPT },
      { type: "image_url", image_url: { url: "data:" + mime + ";base64," + toBase64(bytes) } }
    ] }],
    max_tokens: IDENTIFY_MAX_TOKENS
  });
  const text = result && result.choices && result.choices[0] && result.choices[0].message && result.choices[0].message.content;
  const identify = parseIdentifyResult(typeof text === "string" ? text : "");
  return {
    keywords: cleanKeywords(identify.keywords || keywordsFromIdentify(identify) || (typeof text === "string" ? text : "")),
    identify
  };
}

async function reserveMail(db) {
  const day = new Date().toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  try {
    const row = await db.prepare(
      "INSERT INTO mail_daily (day, month, attempts) " +
      "SELECT ?1, ?2, 1 WHERE COALESCE((SELECT attempts FROM mail_monthly WHERE month = ?2), 0) < ?4 " +
      "ON CONFLICT(day) DO UPDATE SET attempts = attempts + 1 " +
      "WHERE attempts < ?3 AND COALESCE((SELECT attempts FROM mail_monthly WHERE month = ?2), 0) < ?4 RETURNING attempts"
    ).bind(day, month, MAIL_LIMITS.confirmationDaily, MAIL_LIMITS.monthly).first();
    return Boolean(row);
  } catch (e) {
    return false;
  }
}

async function emailMatches(env, to, keywords, matches) {
  if (!env.RESEND_API_KEY || !env.DB) return false;
  if (!(await reserveMail(env.DB))) return false;
  const lines = ["Hi,", "", "Here are the closest matches for your photo (" + keywords + "):", ""];
  if (matches.length) for (const m of matches) {
    lines.push("- " + m.title + ": " + m.url);
    if (m.print_yourself) lines.push("  " + m.message + " Print it yourself: " + m.print_yourself_url);
  }
  else lines.push("No close match in our parts list yet. See all parts: https://emitrun.com/parts/");
  lines.push("", "To request this part: " + requestUrl(keywords), "",
    "EmitRun is an Early access pilot. Nothing is ordered and nothing is charged.", "", "EmitRun");
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env.MAIL_FROM || "EmitRun <hello@emitrun.com>",
        reply_to: env.MAIL_REPLY_TO || "hello@emitrun.com",
        to: [to],
        subject: "Your EmitRun photo matches",
        text: lines.join("\n")
      }),
      signal: AbortSignal.timeout(5000)
    });
    return res.ok;
  } catch (e) {
    return false;
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === "GET") {
    const cfg = turnstileConfig(env);
    return json({ siteKey: cfg.required ? cfg.siteKey : null });
  }
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Bad origin." }, 403);
  let form;
  try { form = await request.formData(); } catch (e) { return json({ ok: false, error: "Send the photo as form data." }, 400); }
  const photo = form.get("photo");
  if (!photo || typeof photo === "string") return json({ ok: false, error: "No photo." }, 400);
  if (photo.size > PHOTO_LIMITS.maxBytes) return json({ ok: false, error: "Photo too large." }, 413);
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
  const slot = await reservePhotoCall(env.DB, await visitorHash(env.DB, request, day), day);
  if (!slot.ok) {
    if (slot.reason === "visitor_limit") return json({ ...FALLBACK, message: "You reached today's photo limit. Type what's broken instead." }, 429);
    return json(FALLBACK, 503);
  }
  let keywords = "";
  let photoVec = null;
  let identify = null;
  const [kw, vec] = await Promise.all([
    describePhoto(env.AI, bytes, mime).catch(() => ({ keywords: "", identify: null })),
    embedPhoto(env.AI, bytes, mime)
  ]);
  keywords = kw && typeof kw === "object" ? kw.keywords : kw;
  identify = kw && typeof kw === "object" ? kw.identify : null;
  photoVec = vec;
  if (!keywords && !photoVec) return json(FALLBACK, 503);
  keywords = stripUnsafeWord(keywords);
  const unsafe = checkPhotoSafety(keywords);
  if (unsafe) {
    const description = keywords;
    logOutcomeLater(context, "unsafe", "photo", unsafe.category || "unsafe");
    return json({ ok: true, description: description || "a part we could not describe", matches: [], unsafe, emailed: false });
  }
  const notPart = notAPart(keywords);
  if (notPart) {
    logOutcomeLater(context, "not_a_part", "photo", keywords);
    return json({ ok: true, not_a_part: notPart, description: keywords, matches: [], closest: [], emailed: false });
  }
  const restricted = findHomePrintOnly(keywords, form.get("description"), form.get("chosen_part"));
  if (restricted) return json({ ...homePrintOnlyResponse(restricted), ok: true, description: keywords, matches: [], closest: [], request_url: restricted.official_url, emailed: false });
  // Picture ranking when the embedding worked; otherwise the earlier keyword-only matching.
  const pictureRanked = Boolean(photoVec);
  let matches = [];
  let closest = [];
  if (pictureRanked) {
    const ranked = rankByPictureDetailed(photoVec, keywords);
    matches = ranked.matches;
    closest = ranked.closest;
    // Learn from earlier confirmed photos: compare with fingerprints stored for the best candidate parts.
    if (env.DB) {
      const learned = await loadLearnedVectors(env.DB, candidateSlugs(photoVec, keywords));
      if (learned.length) {
        const ranked = rankByPictureDetailed(photoVec, keywords, 3, undefined, learned);
        matches = ranked.matches;
        closest = ranked.closest;
      }
    }
  } else {
    matches = matchKeywords(keywords);
    closest = matches;
  }
  // Every photo without a match is counted on the public Wanted parts board (short label only, no photo).
  if (matches.length === 0 && keywords) {
    logPhotoMissLater(context, keywords);
    logOutcomeLater(context, "miss", "photo", keywords);
  }
  const object = identifySnapObject(keywords, identify);
  const termHit = bestPartTerm([keywords, object.label, identify && identify.parts && identify.parts.map((p) => p.label).join(" ")].filter(Boolean).join(" "));
  if (termHit && termHit.confidence >= 0.7) {
    const ranked = tieBreakByTerms([object.label, termHit.canonical, keywords], keywords);
    if (ranked[0] && ranked[0].term && ranked[0].term.id === termHit.id) object.type = object.type || termHit.canonical;
  }
  logPhraseTermMatchLater(context, { phrase: keywords, source: "snap" });
  const rankedCards = rankSnapMatches(matches.length ? matches : closest, object, keywords);
  matches = rankedCards.filter((card) => card.exact);
  closest = rankedCards;
  function decorate(card) {
    const part = PARTS.find((p) => p.slug === card.slug);
    const size = part ? listedSizeMm(part) : (object.type === "vacuum extension tube" ? [object.diameter_mm || 32, object.diameter_mm || 32, 450] : [40, 30, 20]);
    const priced = priceEstimate({ slug: card.slug, size });
    const nc = card.licence === "home-print-only" || (card.model && card.model.commercial_ok === false);
    return {
      ...card,
      size_mm: size,
      estimate: nc ? null : {
        low: priced.low, high: priced.high, grams: priced.grams,
        hours: priced.breakdown && priced.breakdown.machine_time && priced.breakdown.machine_time.hours,
        minimumApplied: !!priced.minimumApplied,
        text: priced.minimumApplied ? "$" + priced.low + " minimum job price" : priced.text,
        label: "Estimate, not a quote"
      },
      price_label: nc ? "Free to print yourself" : null
    };
  }
  matches = matches.map(decorate);
  closest = closest.map(decorate);
  const confidence = identify && identify.product && typeof identify.product.confidence === "number" ? identify.product.confidence : (object.confidence || 0);
  const options = buildSnapOptions(closest.length ? closest : matches, object, keywords, confidence);
  let note = "";
  if (/\b(cable|cord|wire|charger|lightning|usb|usb-c)\b/i.test(keywords)) {
    note = "The cable itself cannot be 3D printed, but a local maker can print a snap-on cable protector or strain relief sleeve.";
    if (!matches.some((m) => m.slug === "usb-lightning-cable-protector") && !closest.some((m) => m.slug === "usb-lightning-cable-protector")) {
      const protector = PARTS.find((p) => p.slug === "usb-lightning-cable-protector");
      if (protector) closest = [partCard(protector), ...closest].slice(0, 3);
    }
  }
  let emailed = false;
  const email = form.get("email");
  if (typeof email === "string" && email.trim() && isEmail(email)) {
    emailed = await emailMatches(env, email.trim(), keywords, matches.length ? matches : closest);
  }
  const looks = object.label + (object.diameter_mm ? ", about " + object.diameter_mm + " mm diameter" : "");
  const snapId = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const noExact = !options.some((card) => card.exact);
  const body = { ok: true, snap_id: snapId, confidence, description: looks || keywords || "a part we could not describe", object, options, matches: options, closest: [], no_match: noExact, request_url: requestUrl(keywords || "Photo request"), emailed, ai_design: { available: aiDesignEnabled(env, context.request), auto: noExact } };
  if (identify && identify.from_json && identify.parts && identify.parts.length) {
    try {
      const parts = await routeParts(identify);
      body.identify = publicIdentify(identify, parts);
      body.parts = parts;
      body.part_options = {};
      for (const part of parts) {
        const partObject = identifySnapObject(part.label, { product: { name: part.label, confidence: confidence }, parts: [part] });
        const cards = (part.matches || []).filter((m) => m && m.slug).map((m) => ({ slug: m.slug, title: m.title, url: m.url || ("https://emitrun.com/parts/" + m.slug), model: m.url ? { title: m.title, designer: m.designer, license: m.license, url: m.url, commercial_ok: !!m.commercial_ok } : null, score: 0.8 }));
        const ranked = rankSnapMatches(cards.length ? cards : closest, partObject, part.label);
        body.part_options[part.id] = buildSnapOptions(ranked, partObject, part.label, confidence);
      }
      body.kit = kitFromParts(parts, parts.filter((p) => p.printable && (p.broken || p.missing)).map((p) => p.id));
      body.split_allowed = true;
      body.swarm_note = SWARM_NOTE;
      body.pilot = PILOT_NOTE;
    } catch (e) {}
  }
  if (note) body.note = note;
  // Buyers are not asked "Which is closest". The best match is chosen automatically.
  // The photo's fingerprint goes back to the browser so a confirmed "Make this part" request can teach the matcher.
  if (photoVec && photoVec.length === 768) {
    try { body.learn_vec = encodeInt16(Array.from(photoVec, Number)); } catch (e) {}
  }
  return json(body);
}
