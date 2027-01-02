// Photo-to-3D drafts. Provider-agnostic. Production stays off unless AI_DESIGN=on.
// Preview hosts may use the mock provider. No paid API keys are read here.
import { isPreviewHost } from "./printer-fleet.js";
import { bounds, dfmCheck, draftMesh, encodeStl, parseStl } from "./mesh-preview.js";
import { readJobFile, writeJobFile } from "./job-file-store.js";

export const AI_DESIGN_PROVIDERS = Object.freeze({
  mock: { id: "mock", label: "Preview mock" },
  trellis: { id: "trellis", label: "Self-hosted TRELLIS" },
  meshy: { id: "meshy", label: "Meshy" },
  tripo: { id: "tripo", label: "Tripo" }
});

export function aiDesignEnabled(env, request) {
  const flag = String((env && env.AI_DESIGN) || "").toLowerCase();
  if (flag === "off" || flag === "0" || flag === "false") return false;
  if (flag === "on" || flag === "1" || flag === "true") return providerId(env, request) !== "";
  return Boolean(request && isPreviewHost(request));
}

export function providerId(env, request) {
  const named = String((env && env.AI_DESIGN_PROVIDER) || "").toLowerCase();
  if (named && AI_DESIGN_PROVIDERS[named]) {
    if (named !== "mock" && !(env && env.AI_DESIGN_ENDPOINT)) return "";
    return named;
  }
  if (request && isPreviewHost(request)) return "mock";
  return "";
}

function figurineMesh() {
  const body = draftMesh("block").rawTris.map((t) => t.map((p) => [p[0] * 0.7, p[1] * 0.7, p[2] * 1.4]));
  const head = draftMesh("knob").rawTris.map((t) => t.map((p) => [p[0] * 0.55, p[1] * 0.55, p[2] * 0.7 + 22]));
  return body.concat(head);
}

export async function runProvider(env, request, photoBytes) {
  const id = providerId(env, request);
  if (id === "mock") {
    const tris = figurineMesh();
    return { provider: "mock", tris, stl: encodeStl(tris) };
  }
  if (!id || !env.AI_DESIGN_ENDPOINT) throw new Error("AI design provider is not configured.");
  const res = await fetch(env.AI_DESIGN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", "X-EmitRun-Provider": id },
    body: photoBytes,
    signal: AbortSignal.timeout(25000)
  });
  if (!res.ok) throw new Error("AI design provider failed.");
  const buf = new Uint8Array(await res.arrayBuffer());
  const tris = parseStl(buf);
  return { provider: id, tris, stl: buf };
}

export function designId() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return "AI" + s;
}

export async function saveDesign(env, request, id, record, stl) {
  const meta = new TextEncoder().encode(JSON.stringify(record));
  if (!(await writeJobFile(env, request, "ai-design/" + id + "/meta.json", meta, { httpMetadata: { contentType: "application/json", cacheControl: "private, no-store" } }))) return false;
  if (stl && !(await writeJobFile(env, request, "ai-design/" + id + "/model.stl", stl, { httpMetadata: { contentType: "model/stl", cacheControl: "private, no-store" } }))) return false;
  return true;
}

export async function loadDesign(env, id) {
  if (!/^AI[A-Z0-9]{10}$/.test(id || "")) return null;
  const meta = await readJobFile(env, "ai-design/" + id + "/meta.json", "design|" + id);
  if (!meta) return null;
  try { return JSON.parse(await meta.text()); } catch (e) { return null; }
}

export async function loadDesignStl(env, id) {
  if (!/^AI[A-Z0-9]{10}$/.test(id || "")) return null;
  const obj = await readJobFile(env, "ai-design/" + id + "/model.stl", "stl|" + id);
  if (!obj) return null;
  return new Uint8Array(await obj.arrayBuffer());
}

export function checkGenerated(tris) {
  const dfm = dfmCheck(tris);
  const box = bounds(tris);
  return { ...dfm, triangles: tris.length, size: box.dims.map((n) => Math.round(n)) };
}
