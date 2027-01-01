// POST /api/part-files: search printable files and CAD for one chosen part. No vision call, photo not used.
import { suggestedMatches, jsonResponse, assignRoute, estimateForPart } from "../_shared/identify-parts.js";
import { applyMaterialAdvice } from "../_shared/materials.js";

export async function onRequest(context) {
  const { request } = context;
  if (request.method !== "POST") return jsonResponse({ ok: false, error: "Use POST." }, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return jsonResponse({ ok: false, error: "Bad origin." }, 403);
  let body;
  try { body = await request.json(); } catch (e) { return jsonResponse({ ok: false, error: "Send JSON." }, 400); }
  const query = typeof body.q === "string" ? body.q.slice(0, 120) : "";
  if (query.trim().length < 2) return jsonResponse({ ok: false, error: "Name the part." }, 400);
  const brand = typeof body.brand === "string" ? body.brand.slice(0, 60) : "";
  const matches = await suggestedMatches(query, brand);
  const part = { label: query, spec: body.spec || "", material_hint: body.material_hint || "" };
  const route = assignRoute(part, matches, { brand, name: query });
  const advice = applyMaterialAdvice({ ...part, ...route }, { brand, name: query });
  const out = { ok: true, query, matches, ...route, ...advice, stored: false };
  if (out.printable) out.estimate = estimateForPart({ ...part, material: out.material }, matches[0] && matches[0].slug);
  if (!matches.some((m) => !m.search_link) && route.route === "needs_designer") {
    out.message = "No file yet: a designer can model it";
  }
  return jsonResponse(out);
}
