// GET /api/part-mesh: a light GLB preview. Catalog meshes are fetched only when the licence allows display.
import { PARTS } from "../_shared/parts-catalog.js";
import { draftMesh, encodeGlb, licensePolicy, modelId, parseStl, PREVIEW_MAX_BYTES } from "../_shared/mesh-preview.js";
import { R2_LIMITS } from "../_shared/r2-quota.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

function findModel(id) {
  for (const part of PARTS) {
    for (const model of part.models || []) {
      if (modelId(model.url) === String(id)) return { part, model };
    }
  }
  return null;
}

async function cacheGet(env, key) {
  if (!env.FILES || !env.DB) return null;
  try {
    const known = await env.DB.prepare("SELECT object_key FROM intake_r2_objects WHERE object_key = ?1 AND counted = 1").bind(key).first();
    if (!known) return null;
    const obj = await env.FILES.get(key);
    if (!obj) return null;
    return new Uint8Array(await obj.arrayBuffer());
  } catch (e) { return null; }
}

async function cachePut(env, key, bytes) {
  if (!env.FILES || !env.DB || bytes.byteLength > PREVIEW_MAX_BYTES) return false;
  const now = Date.now();
  const month = new Date(now).toISOString().slice(0, 7);
  const day = new Date(now).toISOString().slice(0, 10);
  try {
    const live = await env.DB.prepare("SELECT stored_bytes FROM intake_r2_live WHERE id = 1").first();
    const monthly = await env.DB.prepare("SELECT uploads FROM intake_r2_monthly WHERE month = ?1").bind(month).first();
    if (!live || live.stored_bytes + bytes.byteLength > R2_LIMITS.storageBytes) return false;
    if (monthly && monthly.uploads >= R2_LIMITS.monthlyUploads) return false;
    const reserved = await env.DB.prepare(
      `INSERT INTO intake_r2_objects (object_key, size_bytes, uploaded_at, month, day, ip_hash, counted)
       SELECT ?1, ?2, ?3, ?4, ?5, NULL, 1 FROM intake_r2_live l
       WHERE l.id = 1 AND l.stored_bytes + ?2 <= ?6
       RETURNING object_key`
    ).bind(key, bytes.byteLength, now, month, day, R2_LIMITS.storageBytes).first();
    if (!reserved) return false;
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: "model/gltf-binary" } });
    return true;
  } catch (e) {
    return false;
  }
}

async function fetchPrintablesStl(id) {
  const headers = { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "EmitRunPreview/1.0 (https://emitrun.com)" };
  const query = { query: "query($id:ID!){ print(id:$id){ id stls { id name fileSize } } }", variables: { id: String(id) } };
  const meta = await fetch("https://api.printables.com/graphql/", { method: "POST", headers, body: JSON.stringify(query), signal: AbortSignal.timeout(8000) });
  if (!meta.ok) return null;
  const body = await meta.json();
  const stl = body && body.data && body.data.print && body.data.print.stls && body.data.print.stls[0];
  if (!stl || !stl.id) return null;
  const linkQuery = { query: "mutation($id:ID!){ getDownloadLink(printId:$id, source:model_detail, fileType:stl){ ok files { link } } }", variables: { id: String(id) } };
  const linkRes = await fetch("https://api.printables.com/graphql/", { method: "POST", headers, body: JSON.stringify(linkQuery), signal: AbortSignal.timeout(8000) });
  if (!linkRes.ok) return null;
  const linkBody = await linkRes.json();
  const link = linkBody && linkBody.data && linkBody.data.getDownloadLink && linkBody.data.getDownloadLink.files && linkBody.data.getDownloadLink.files[0] && linkBody.data.getDownloadLink.files[0].link;
  if (!link || !/^https:\/\//.test(link)) return null;
  const file = await fetch(link, { signal: AbortSignal.timeout(12000) });
  if (!file.ok) return null;
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf.byteLength < 84 || buf.byteLength > 12 * 1024 * 1024) return null;
  return buf;
}

function glbResponse(bytes) {
  return new Response(bytes, {
    status: 200,
    headers: { "Content-Type": "model/gltf-binary", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" }
  });
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== "GET") return json({ ok: false, error: "Use GET." }, 405);
  const url = new URL(request.url);
  const draft = url.searchParams.get("draft");
  if (draft) {
    const kind = ["tube", "adapter", "sleeve", "knob", "clip"].includes(draft) ? draft : "tube";
    const diameter = url.searchParams.get("d") === "35" ? 35 : 32;
    const mesh = draftMesh(kind, { diameter, length: kind === "tube" ? 180 : undefined });
    const glb = encodeGlb(mesh.rawTris);
    return glbResponse(glb.bytes);
  }
  const id = url.searchParams.get("model") || "";
  if (!/^\d{2,8}$/.test(id)) return json({ ok: false, error: "Unknown model." }, 400);
  const found = findModel(id);
  if (!found) return json({ ok: false, error: "Unknown model." }, 404);
  const policy = licensePolicy(found.model.license, { homeOnly: found.part.licence === "home-print-only" });
  if (!policy.display) return json({ ok: false, error: policy.reason, preview: "thumb" }, 403);
  const key = "preview-mesh/" + id + ".glb";
  const cached = await cacheGet(env, key);
  if (cached && cached.byteLength > 100 && cached.byteLength <= PREVIEW_MAX_BYTES) return glbResponse(cached);
  let stl = null;
  try { stl = await fetchPrintablesStl(id); } catch (e) { stl = null; }
  if (!stl) return json({ ok: false, error: "Preview mesh is not available.", preview: "thumb" }, 404);
  let tris;
  try { tris = parseStl(stl); } catch (e) { return json({ ok: false, error: "Preview mesh is not available.", preview: "thumb" }, 404); }
  if (!tris.length) return json({ ok: false, error: "Preview mesh is not available.", preview: "thumb" }, 404);
  const glb = encodeGlb(tris);
  if (glb.bytes.byteLength > PREVIEW_MAX_BYTES) return json({ ok: false, error: "Preview mesh is too large.", preview: "thumb" }, 413);
  await cachePut(env, key, glb.bytes);
  return glbResponse(glb.bytes);
}
