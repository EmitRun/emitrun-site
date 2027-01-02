// Buyer photo for the maker who holds the claim link. Not a public URL.
import { verifyToken } from "../_shared/jobs.js";
import { readJobFile } from "../_shared/job-file-store.js";

const missing = () => new Response("Photo not available.", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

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
    const key = payload.file && typeof payload.file.storage_ref === "string" ? payload.file.storage_ref : "";
    if (!key.startsWith("intake/" + v.requestId + "/") || !env.FILES) return missing();
    const obj = await readJobFile(env, key, "photo|" + v.requestId);
    if (!obj) return missing();
    const format = String((payload.file && payload.file.format) || "JPEG").toUpperCase();
    const type = format === "PNG" ? "image/png" : format === "WEBP" ? "image/webp" : "image/jpeg";
    return new Response(obj.body, { status: 200, headers: { "Content-Type": type, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
  } catch (e) {
    return missing();
  }
}
