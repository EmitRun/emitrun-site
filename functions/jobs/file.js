// Printable file for the maker who holds the claim link.
import { verifyToken } from "../_shared/jobs.js";
import { jobFile } from "../_shared/job-file.js";
import { draftMesh, encode3mf } from "../_shared/mesh-preview.js";
import { loadDesign3mf, loadDesignStl } from "../_shared/ai-design.js";
import { readJobFile } from "../_shared/job-file-store.js";

const missing = () => new Response("File not available.", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

export async function onRequestGet(context) {
  const env = context.env || {};
  const t = new URL(context.request.url).searchParams.get("t") || "";
  const v = env.DB ? await verifyToken(env.JOB_LINK_SECRET, t, "claim") : null;
  if (!v) return missing();
  try {
    const row = await env.DB.prepare("SELECT payload_json FROM submissions WHERE id = ?1 AND role IN ('buyer', 'agent')").bind(v.requestId).first();
    if (!row) return missing();
    let payload = {};
    try { payload = JSON.parse(row.payload_json || "{}"); } catch (e) {}
    if (payload.ai_design && payload.ai_design.id) {
      const stored = await loadDesign3mf(env, payload.ai_design.id);
      if (stored) {
        return new Response(stored, { status: 200, headers: { "Content-Type": "model/3mf", "Content-Disposition": "attachment; filename=\"emitrun-ai-draft.3mf\"", "Cache-Control": "private, no-store" } });
      }
      const stl = await loadDesignStl(env, payload.ai_design.id);
      if (stl) {
        const { parseStl } = await import("../_shared/mesh-preview.js");
        const { encodeBambu3mf } = await import("../_shared/ai-design-export.js");
        return new Response(encodeBambu3mf(parseStl(stl)), { status: 200, headers: { "Content-Type": "model/3mf", "Content-Disposition": "attachment; filename=\"emitrun-ai-draft.3mf\"", "Cache-Control": "private, no-store" } });
      }
    }
    const key = payload.file && payload.file.storage_ref;
    if (key && String(key).startsWith("intake/" + v.requestId + "/") && /^(STL|3MF)$/i.test(payload.file.format || "") && env.FILES) {
      const obj = await readJobFile(env, key, "file|" + v.requestId);
      if (obj) return new Response(obj.body, { status: 200, headers: { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment", "Cache-Control": "private, no-store" } });
    }
    const file = jobFile(payload, { claimToken: t });
    if (file.kind === "exact" && file.printables) {
      return Response.redirect(file.printables, 302);
    }
    if (file.pending || !file.download) return missing();
    const kind = payload.draft_kind || "";
    if (!/^(tube|adapter|sleeve|knob|clip)$/.test(kind)) return missing();
    const mesh = draftMesh(kind);
    return new Response(encode3mf(mesh.rawTris), { status: 200, headers: { "Content-Type": "model/3mf", "Content-Disposition": "attachment; filename=\"emitrun-draft.3mf\"", "Cache-Control": "private, no-store" } });
  } catch (e) {
    return missing();
  }
}
