// Photo-to-3D draft. Off in production unless AI_DESIGN=on. Preview uses the mock provider.
import { aiDesignEnabled, checkGenerated, designId, loadDesign, loadDesignStl, runProvider, saveDesign } from "../_shared/ai-design.js";
import { checkStatusToken } from "../_shared/status-link.js";
import { verifyToken } from "../_shared/jobs.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
});

async function photoFrom(request) {
  const type = request.headers.get("content-type") || "";
  if (type.includes("multipart/form-data")) {
    const form = await request.formData();
    const photo = form.get("photo");
    if (!photo || typeof photo.arrayBuffer !== "function") return null;
    const bytes = new Uint8Array(await photo.arrayBuffer());
    return bytes.byteLength > 32 && bytes.byteLength <= 3 * 1024 * 1024 ? bytes : null;
  }
  const bytes = new Uint8Array(await request.arrayBuffer());
  return bytes.byteLength > 32 && bytes.byteLength <= 3 * 1024 * 1024 ? bytes : null;
}

export async function onRequest(context) {
  try {
    return await handle(context);
  } catch (e) {
    return json({ ok: false, error: "Could not design this part from the photo." }, 502);
  }
}

async function handle(context) {
  const { request, env } = context;
  if (!aiDesignEnabled(env, request)) return json({ ok: false, error: "AI design is off." }, 404);
  const url = new URL(request.url);

  if (request.method === "GET") {
    const id = url.searchParams.get("id") || "";
    const design = await loadDesign(env, id);
    if (!design) return json({ ok: false, error: "Design not found." }, 404);
    if (url.searchParams.get("file") === "stl" || url.searchParams.get("file") === "glb" || url.searchParams.get("file") === "3mf") {
      if (design.status !== "ready") return json({ ok: false, error: "Design is not ready." }, 409);
      const stl = await loadDesignStl(env, id);
      if (!stl) return json({ ok: false, error: "Design file is missing." }, 404);
      const { parseStl, encodeGlb, encode3mf } = await import("../_shared/mesh-preview.js");
      if (url.searchParams.get("file") === "glb") {
        const glb = encodeGlb(parseStl(stl));
        return new Response(glb.bytes, { status: 200, headers: { "Content-Type": "model/gltf-binary", "Cache-Control": "private, no-store" } });
      }
      if (url.searchParams.get("file") === "3mf") {
        return new Response(encode3mf(parseStl(stl)), { status: 200, headers: { "Content-Type": "model/3mf", "Content-Disposition": "attachment; filename=\"emitrun-ai-draft.3mf\"", "Cache-Control": "private, no-store" } });
      }
      return new Response(stl, { status: 200, headers: { "Content-Type": "model/stl", "Content-Disposition": "attachment; filename=\"emitrun-ai-draft.stl\"", "Cache-Control": "private, no-store" } });
    }
    return json({ ok: true, id, status: design.status, label: "AI design (draft)", progress: design.progress || 0, dfm: design.dfm || null, mesh_url: design.status === "ready" ? "/api/ai-design?id=" + id + "&file=glb" : null, print_url: design.status === "ready" ? "/api/ai-design?id=" + id + "&file=3mf" : null });
  }

  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  const action = url.searchParams.get("action") || "start";

  if (action === "attach") {
    let body;
    try { body = await request.json(); } catch (e) { return json({ ok: false, error: "Invalid JSON." }, 400); }
    const design = await loadDesign(env, body && body.design_id);
    if (!design || design.status !== "ready") return json({ ok: false, error: "Design is not ready." }, 409);
    const requestId = String(body.request_id || "").toUpperCase();
    const token = String(body.status_token || "");
    const claim = String(body.claim_token || "");
    let allowed = false;
    if (token && await checkStatusToken(env, requestId, token)) allowed = true;
    if (!allowed && claim) {
      const v = await verifyToken(env.JOB_LINK_SECRET, claim, "claim");
      allowed = Boolean(v && v.requestId === requestId);
    }
    if (!allowed || !env.DB) return json({ ok: false, error: "Not allowed." }, 403);
    const row = await env.DB.prepare("SELECT payload_json FROM submissions WHERE id = ?1 AND role = 'buyer'").bind(requestId).first();
    if (!row) return json({ ok: false, error: "Request not found." }, 404);
    let payload = {};
    try { payload = JSON.parse(row.payload_json || "{}"); } catch (e) {}
    payload.ai_design = { id: design.id, status: "ready", provider: design.provider };
    await env.DB.prepare("UPDATE submissions SET payload_json = ?1 WHERE id = ?2").bind(JSON.stringify(payload), requestId).run();
    try {
      const { notifyPrintFileReady } = await import("../_shared/jobs.js");
      const sub = await env.DB.prepare("SELECT region FROM submissions WHERE id = ?1").bind(requestId).first();
      await notifyPrintFileReady(env, { id: requestId, payload, area: (sub && sub.region) || "" });
    } catch (e) {}
    return json({ ok: true, id: design.id, status: "ready" });
  }

  const photo = await photoFrom(request);
  if (!photo && action !== "retry-claim") return json({ ok: false, error: "Add the buyer photo." }, 400);
  let bytes = photo;
  if (!bytes && action === "retry-claim") {
    const claim = url.searchParams.get("t") || "";
    const v = await verifyToken(env.JOB_LINK_SECRET, claim, "claim");
    if (!v || !env.DB) return json({ ok: false, error: "Not allowed." }, 403);
    const row = await env.DB.prepare("SELECT payload_json FROM submissions WHERE id = ?1").bind(v.requestId).first();
    let payload = {};
    try { payload = JSON.parse((row && row.payload_json) || "{}"); } catch (e) {}
    const key = payload.file && payload.file.storage_ref;
    if (!key || !env.FILES) return json({ ok: false, error: "Buyer photo is not stored." }, 404);
    const { readJobFile } = await import("../_shared/job-file-store.js");
    const obj = await readJobFile(env, key, "photo|" + v.requestId);
    if (!obj) return json({ ok: false, error: "Buyer photo is not stored." }, 404);
    bytes = new Uint8Array(await obj.arrayBuffer());
  }
  const id = designId();
  await saveDesign(env, request, id, { id, status: "running", progress: 20, provider: "pending" });
  try {
    const made = await runProvider(env, request, bytes);
    const dfm = checkGenerated(made.tris);
    if (!dfm.ok) {
      await saveDesign(env, request, id, { id, status: "failed", progress: 100, provider: made.provider, dfm });
      return json({ ok: false, id, status: "failed", error: dfm.reason, dfm }, 422);
    }
    if (!(await saveDesign(env, request, id, { id, status: "ready", progress: 100, provider: made.provider, dfm }, made.stl))) {
      return json({ ok: false, id, status: "failed", error: "Could not store the draft." }, 503);
    }
    return json({ ok: true, id, status: "ready", label: "AI design (draft)", progress: 100, dfm, mesh_url: "/api/ai-design?id=" + id + "&file=glb", print_url: "/api/ai-design?id=" + id + "&file=3mf" });
  } catch (e) {
    await saveDesign(env, request, id, { id, status: "failed", progress: 100, error: "Generation failed." });
    return json({ ok: false, id, status: "failed", error: "Could not design this part from the photo." }, 502);
  }
}
