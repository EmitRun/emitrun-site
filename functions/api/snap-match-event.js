// POST /api/snap-match-event: anonymous option choice. Fails soft if the table is not migrated.
import { R2_LIMITS, reserveUpload, rollbackUpload } from "../_shared/r2-quota.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

function clean(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Bad origin." }, 403);
  let body = {};
  let crop = null;
  const type = request.headers.get("content-type") || "";
  try {
    if (type.includes("multipart/form-data")) {
      const form = await request.formData();
      body = JSON.parse(String(form.get("event") || "{}"));
      const file = form.get("crop");
      if (file && typeof file === "object" && file.size > 0 && file.size < 400000) crop = new Uint8Array(await file.arrayBuffer());
    } else body = await request.json();
  } catch (e) {
    return json({ ok: false, error: "Send a match event." }, 400);
  }
  const snapId = clean(body.snap_id, 40);
  if (!/^[a-z0-9-]{4,40}$/i.test(snapId)) return json({ ok: false, error: "Bad snap id." }, 400);
  if (!env.DB) return json({ ok: true, stored: false, reason: "no_db" });
  const now = new Date().toISOString();
  const chosen = body.chosen === "none" ? "none" : clean(body.chosen, 80);
  const options = Array.isArray(body.options) ? body.options.slice(0, 4).map((o) => ({ id: clean(o && o.id, 80), rank: Number(o && o.rank) || 0 })) : [];
  let cropKey = null;
  const help = body.help_improve === true;
  if (help && crop && env.FILES) {
    cropKey = "snap-train/" + snapId + ".jpg";
    try {
      if (crop.byteLength < R2_LIMITS.fileBytes) {
        const reserved = await reserveUpload(env, request, cropKey, crop.byteLength);
        if (!reserved || reserved.ok !== true) cropKey = null;
        else {
          try { await env.FILES.put(cropKey, crop, { httpMetadata: { contentType: "image/jpeg", cacheControl: "private, no-store" } }); }
          catch (e) { await rollbackUpload(env, cropKey); cropKey = null; }
        }
      } else cropKey = null;
    } catch (e) { cropKey = null; }
  }
  try {
    await env.DB.prepare(
      `INSERT INTO snap_match_events (snap_id, identified_type, confidence, options_json, chosen, dwell_ms, outcome, help_improve, crop_key, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)
       ON CONFLICT(snap_id) DO UPDATE SET
         chosen = COALESCE(?5, chosen),
         dwell_ms = COALESCE(?6, dwell_ms),
         outcome = COALESCE(?7, outcome),
         help_improve = CASE WHEN ?8 = 1 THEN 1 ELSE help_improve END,
         crop_key = COALESCE(?9, crop_key),
         updated_at = ?10`
    ).bind(
      snapId,
      clean(body.identified_type, 80),
      Number(body.confidence) || 0,
      JSON.stringify(options),
      chosen || null,
      Number.isFinite(Number(body.dwell_ms)) ? Math.max(0, Math.min(600000, Number(body.dwell_ms))) : null,
      clean(body.outcome, 40) || null,
      help ? 1 : 0,
      cropKey,
      now
    ).run();
    return json({ ok: true, stored: true });
  } catch (e) {
    return json({ ok: true, stored: false, reason: "not_migrated" });
  }
}
