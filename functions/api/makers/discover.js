import { discoverMakers } from "../../_shared/capabilities.js";
import { parseSize, parseMaterial } from "../../_shared/printers.js";
import { looksLikeStreetAddress } from "../../_shared/agent.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
});

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (request.method !== "GET" && request.method !== "POST") return json({ ok: false, error: "Use GET or POST." }, 405);
  let area = "";
  let size = null;
  let material = null;
  let country = null;
  if (request.method === "GET") {
    const url = new URL(request.url);
    area = (url.searchParams.get("area") || "").slice(0, 120);
    size = parseSize(url.searchParams.get("size") || "");
    material = parseMaterial(url.searchParams.get("material") || "") || (url.searchParams.get("material") || "").slice(0, 40) || null;
    country = (url.searchParams.get("country") || "").slice(0, 2).toUpperCase() || null;
  } else {
    let body = {};
    try { body = await request.json(); } catch (e) { return json({ ok: false, error: "Invalid JSON." }, 400); }
    area = typeof body.area === "string" ? body.area.slice(0, 120) : "";
    size = Array.isArray(body.size_mm) ? body.size_mm : parseSize(body.size || "");
    material = parseMaterial(body.material || "") || (typeof body.material === "string" ? body.material.slice(0, 40) : null);
    country = typeof body.country === "string" ? body.country.slice(0, 2).toUpperCase() : null;
  }
  if (!area) return json({ ok: false, error: "Give a city or postal area." }, 400);
  if (looksLikeStreetAddress(area)) return json({ ok: false, error: "Please share only a city or postal area, no street address." }, 400);
  const result = await discoverMakers(env && env.DB, { area, size, material, country });
  // Coarse public summary only: drop internal maker ids if present.
  result.makers = (result.makers || []).map((m) => ({
    handle: m.handle,
    country: m.country,
    coarse_region: m.coarse_region,
    delivery_modes: m.delivery_modes,
    printers: m.printers,
    materials: m.materials,
    lead_time_days: m.lead_time_days,
    accepting_jobs: m.accepting_jobs,
    capability_summary: m.capability_summary,
    printer_count: m.printer_count,
    enclosed_printer_count: m.enclosed_printer_count,
    loaded_materials: m.loaded_materials
  }));
  return json(result);
}
