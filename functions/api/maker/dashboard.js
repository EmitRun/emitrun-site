import { makerFromSession, originOk } from "../../_shared/maker-auth.js";
import { verifyMakerToken } from "../../_shared/jobs.js";
import { buildCapabilities, saveMakerProfile } from "../../_shared/capabilities.js";
import { loadJobByRequest, declineJob, markAccepted, transitionJob, offerJobToMaker } from "../../_shared/fulfilment.js";
import { cleanPhoto } from "../intake.js";
import { reserveUpload, rollbackUpload } from "../../_shared/r2-quota.js";
import { hmacHex } from "../../_shared/hash.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

async function authMaker(env, request, body) {
  const session = await makerFromSession(env, request);
  if (session) return session;
  const t = (body && body.t) || new URL(request.url).searchParams.get("t") || "";
  if (t && env.JOB_LINK_SECRET) {
    const v = await verifyMakerToken(env.JOB_LINK_SECRET, t);
    if (v) return v;
  }
  return null;
}

async function sha256Hex(buf) {
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function onRequest(context) {
  const env = context.env || {};
  const request = context.request;
  if (!env.DB) return json({ ok: false, error: "Not available." }, 503);

  if (request.method === "GET") {
    const maker = await authMaker(env, request, null);
    if (!maker) return json({ ok: false, error: "Sign in required." }, 401);
    const profile = await env.DB.prepare("SELECT * FROM maker_profiles WHERE maker_id = ?1").bind(maker.makerId).first().catch(() => null);
    const offers = (await env.DB.prepare(
      "SELECT o.request_id, o.offered_at, o.decision, o.maker_estimate_usd, j.state, j.job_id, j.material, j.system_estimate_usd, s.payload_json, s.region " +
      "FROM job_offers_dash o LEFT JOIN fulfilment_jobs j ON j.request_id = o.request_id " +
      "LEFT JOIN submissions s ON s.id = o.request_id WHERE o.maker_id = ?1 ORDER BY o.offered_at DESC LIMIT 50"
    ).bind(maker.makerId).all().catch(() => ({ results: [] }))).results || [];
    const jobs = (await env.DB.prepare(
      "SELECT job_id, request_id, state, material, colour, system_estimate_usd, maker_estimate_usd, final_price_usd, accepted_at, production_started_at, finished_at, delivered_at, passport_id, fit_critical FROM fulfilment_jobs WHERE maker_id = ?1 ORDER BY updated_at DESC LIMIT 50"
    ).bind(maker.makerId).all().catch(() => ({ results: [] }))).results || [];
    return json({ ok: true, maker_id: maker.makerId, profile, offers, jobs });
  }

  if (request.method !== "POST") return json({ ok: false, error: "Use GET or POST." }, 405);
  if (!originOk(request) && request.headers.get("Origin")) return json({ ok: false, error: "Invalid origin." }, 403);

  const type = request.headers.get("content-type") || "";
  if (/multipart\/form-data/i.test(type)) {
    const maker = await authMaker(env, request, null);
    if (!maker) return json({ ok: false, error: "Sign in required." }, 401);
    const form = await request.formData();
    const jobId = String(form.get("job_id") || "");
    const kind = String(form.get("kind") || "finished");
    if (!["finished", "caliper"].includes(kind)) return json({ ok: false, error: "Choose a finished-part photo or a caliper photo." }, 400);
    const job = await env.DB.prepare("SELECT * FROM fulfilment_jobs WHERE job_id = ?1 AND maker_id = ?2").bind(jobId, maker.makerId).first();
    if (!job) return json({ ok: false, error: "Job not found." }, 404);
    const file = form.get("photo");
    if (!file || typeof file.arrayBuffer !== "function") return json({ ok: false, error: "Choose a photo." }, 400);
    const raw = new Uint8Array(await file.arrayBuffer());
    if (raw.length > 8 * 1024 * 1024) return json({ ok: false, error: "Photo is too large." }, 400);
    const cleaned = cleanPhoto(raw);
    if (!cleaned) return json({ ok: false, error: "Use a JPEG, PNG or WebP photo." }, 400);
    if (!env.FILES) return json({ ok: false, error: "Photo storage is not available." }, 503);
    const digest = await sha256Hex(cleaned.bytes);
    const key = "passport/" + job.job_id + "/" + digest + "." + cleaned.ext;
    try {
      const reserved = await reserveUpload(env, request, key, cleaned.bytes.length);
      if (!reserved || reserved.ok !== true) return json({ ok: false, error: "Uploads are paused right now." }, 503);
      const written = await env.FILES.put(key, cleaned.bytes, {
        httpMetadata: { contentType: cleaned.format === "PNG" ? "image/png" : cleaned.format === "WebP" ? "image/webp" : "image/jpeg", cacheControl: "private, no-store" }
      });
      if (written === null) throw new Error("store failed");
    } catch (e) {
      await rollbackUpload(env, key);
      return json({ ok: false, error: "Could not store the photo." }, 503);
    }
    const id = "ev_" + digest.slice(0, 16);
    await env.DB.prepare(
      "INSERT OR IGNORE INTO job_evidence (id, job_id, kind, object_key, sha256, content_type, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"
    ).bind(id, job.job_id, kind, key, digest, cleaned.format === "PNG" ? "image/png" : cleaned.format === "WebP" ? "image/webp" : "image/jpeg", new Date().toISOString()).run();
    return json({ ok: true, evidence_id: id });
  }

  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: "Invalid JSON." }, 400); }
  const maker = await authMaker(env, request, body);
  if (!maker) return json({ ok: false, error: "Sign in required." }, 401);

  if (body.action === "capabilities") {
    const sub = await env.DB.prepare("SELECT region, payload_json, contact FROM submissions WHERE id = ?1 AND role = 'maker'").bind(maker.makerId).first();
    if (!sub) return json({ ok: false, error: "Maker not found." }, 404);
    let prev = {};
    try { prev = JSON.parse(sub.payload_json || "{}"); } catch (e) {}
    const built = buildCapabilities(maker.makerId, { ...prev, ...body }, body.coarse_region || sub.region, {});
    if (!built.ok) return json({ ok: false, error: built.error }, 400);
    const emailHash = sub.contact && sub.contact.includes("@") ? await hmacHex(env.JOB_LINK_SECRET || "x", "email|" + sub.contact.trim().toLowerCase()) : null;
    try {
      await saveMakerProfile(env.DB, maker.makerId, built.value, emailHash);
    } catch (e) {
      return json({ ok: false, error: "Could not save capabilities. The fulfilment migration may be missing." }, 503);
    }
    return json({ ok: true, capabilities: built.value });
  }

  if (body.action === "accepting") {
    try {
      await env.DB.prepare("UPDATE maker_profiles SET accepting_jobs = ?2, updated_at = ?3 WHERE maker_id = ?1")
        .bind(maker.makerId, body.accepting_jobs ? 1 : 0, new Date().toISOString()).run();
    } catch (e) { return json({ ok: false, error: "Could not update." }, 503); }
    return json({ ok: true, accepting_jobs: Boolean(body.accepting_jobs) });
  }

  if (body.action === "decline") {
    const ok = await declineJob(env.DB, String(body.request_id || ""), maker.makerId);
    return json({ ok }, ok ? 200 : 503);
  }

  if (body.action === "accept") {
    const requestId = String(body.request_id || "");
    const offer = await env.DB.prepare("SELECT 1 FROM job_offers_dash WHERE request_id = ?1 AND maker_id = ?2").bind(requestId, maker.makerId).first().catch(() => null);
    if (!offer) return json({ ok: false, error: "This request was not routed to you." }, 404);
    const est = body.maker_estimate_usd == null || body.maker_estimate_usd === "" ? null : Number(body.maker_estimate_usd);
    if (est != null && (!Number.isFinite(est) || est < 0 || est > 100000)) return json({ ok: false, error: "Enter a valid price estimate." }, 400);
    const { claimJob } = await import("../../_shared/jobs.js");
    const claimed = await claimJob(env, requestId, maker.makerId);
    if (!["won", "mine", "reserved"].includes(claimed.state)) return json({ ok: false, error: "This job is no longer available.", state: claimed.state }, 409);
    await markAccepted(env, requestId, maker.makerId, est);
    return json({ ok: true, state: "accepted" });
  }

  if (body.action === "stage") {
    const job = await env.DB.prepare("SELECT * FROM fulfilment_jobs WHERE job_id = ?1").bind(String(body.job_id || "")).first();
    const price = body.final_price_usd == null || body.final_price_usd === "" ? null : Number(body.final_price_usd);
    const result = await transitionJob(env, { job, makerId: maker.makerId, next: body.next, finalPrice: price, measurements: body.measurements });
    return json(result, result.ok ? 200 : 400);
  }

  return json({ ok: false, error: "Unknown action." }, 400);
}

export { offerJobToMaker };
