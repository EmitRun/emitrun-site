// Photo-to-3D draft. Off in production unless AI_DESIGN=on. Preview uses recorded Grok CSG when no key is set.
import { aiDesignEnabled, checkGenerated, designHintsFrom, designId, loadDesign, loadDesign3mf, loadDesignStl, runProvider, saveDesign } from "../_shared/ai-design.js";
import { checkStatusToken } from "../_shared/status-link.js";
import { verifyToken } from "../_shared/jobs.js";
import { isPreviewHost } from "../_shared/printer-fleet.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
});

async function photoAndHints(request) {
  const type = request.headers.get("content-type") || "";
  const hints = {};
  if (type.includes("multipart/form-data")) {
    const form = await request.formData();
    const photo = form.get("photo");
    for (const key of ["label", "kind", "fit_class", "synonyms", "scale_hint", "description"]) {
      const v = form.get(key);
      if (typeof v === "string" && v.trim()) hints[key] = v.trim();
    }
    if (!photo || typeof photo.arrayBuffer !== "function") return { bytes: null, hints };
    const bytes = new Uint8Array(await photo.arrayBuffer());
    return { bytes: bytes.byteLength > 32 && bytes.byteLength <= 3 * 1024 * 1024 ? bytes : null, hints };
  }
  const bytes = new Uint8Array(await request.arrayBuffer());
  return { bytes: bytes.byteLength > 32 && bytes.byteLength <= 3 * 1024 * 1024 ? bytes : null, hints };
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
        const stored = await loadDesign3mf(env, id);
        const body = stored || encode3mf(parseStl(stl));
        return new Response(body, { status: 200, headers: { "Content-Type": "model/3mf", "Content-Disposition": "attachment; filename=\"emitrun-ai-draft.3mf\"", "Cache-Control": "private, no-store" } });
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

  const packed = await photoAndHints(request);
  let bytes = packed.bytes;
  const hints = designHintsFrom(packed.hints);
  if (!bytes && action !== "retry-claim") return json({ ok: false, error: "Add the buyer photo." }, 400);
  if (!bytes && action === "retry-claim") {
    const claim = url.searchParams.get("t") || "";
    const v = await verifyToken(env.JOB_LINK_SECRET, claim, "claim");
    if (!v || !env.DB) return json({ ok: false, error: "Not allowed." }, 403);
    const row = await env.DB.prepare("SELECT payload_json FROM submissions WHERE id = ?1").bind(v.requestId).first();
    let payload = {};
    try { payload = JSON.parse((row && row.payload_json) || "{}"); } catch (e) {}
    hints.label = hints.label || payload.project || payload.photo_description || payload.part_description || "";
    hints.fit_class = hints.fit_class || payload.fit_class || "";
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
    const made = await runProvider(env, request, bytes, hints);
    if (made.pending) {
      await saveDesign(env, request, id, { id, status: "pending", progress: 100, provider: made.provider, reason: made.reason });
      return json({ ok: false, pending: true, id, status: "pending", error: "Print file coming" }, 422);
    }
    const dfm = made.dfm || checkGenerated(made.tris);
    if (!dfm.ok) {
      await saveDesign(env, request, id, { id, status: "failed", progress: 100, provider: made.provider, dfm });
      return json({ ok: false, pending: true, id, status: "failed", error: "Print file coming", dfm }, 422);
    }
    const stored = await saveDesign(env, request, id, { id, status: "ready", progress: 100, provider: made.provider, dfm, usd: made.usd || 0, rounds: made.rounds || 1, model: made.model || null, spec: made.spec || null }, made.stl, made.threemf);
    if (!stored) {
      if (isPreviewHost(request)) {
        const meshKind = /clip/i.test(hints.label || "") ? "clip" : "knob";
        return json({ ok: true, id, status: "ready", label: "AI design (draft)", progress: 100, dfm, mesh_url: "/jobs/preview?mesh=" + meshKind + "&file=glb", print_url: "/jobs/preview?mesh=" + meshKind + "&file=3mf" });
      }
      return json({ ok: false, id, status: "failed", error: "Could not store the draft." }, 503);
    }
    return json({ ok: true, id, status: "ready", label: "AI design (draft)", progress: 100, dfm, mesh_url: "/api/ai-design?id=" + id + "&file=glb", print_url: "/api/ai-design?id=" + id + "&file=3mf" });
  } catch (e) {
    await saveDesign(env, request, id, { id, status: "failed", progress: 100, error: "Generation failed." });
    return json({ ok: false, pending: true, id, status: "failed", error: "Print file coming" }, 502);
  }
}
