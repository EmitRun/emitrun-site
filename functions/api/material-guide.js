// POST /api/material-guide: optional material change for one part. No vision call. Never required.
import { jsonResponse, estimateForPart } from "../_shared/identify-parts.js";
import { applyMaterialAdvice, MATERIALS, makerRequirementsFor, GUIDANCE_NOTE, PILOT_ESTIMATE_NOTE } from "../_shared/materials.js";

export async function onRequest(context) {
  const { request } = context;
  if (request.method !== "POST") return jsonResponse({ ok: false, error: "Use POST." }, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return jsonResponse({ ok: false, error: "Bad origin." }, 403);
  let body;
  try { body = await request.json(); } catch (e) { return jsonResponse({ ok: false, error: "Send JSON." }, 400); }
  const label = typeof body.label === "string" ? body.label.slice(0, 80) : "";
  if (label.trim().length < 2) return jsonResponse({ ok: false, error: "Name the part." }, 400);
  const part = {
    label,
    spec: typeof body.spec === "string" ? body.spec.slice(0, 60) : "",
    material_hint: typeof body.material_hint === "string" ? body.material_hint.slice(0, 40) : "",
    route: typeof body.route === "string" ? body.route : "",
    route_reason: typeof body.route_reason === "string" ? body.route_reason.slice(0, 240) : "",
    printable: body.printable !== false,
    approx_size: body.approx_size && typeof body.approx_size === "object" ? body.approx_size : undefined
  };
  const product = body.product && typeof body.product === "object" ? body.product : {};
  const advice = applyMaterialAdvice(part, product);
  const chosen = typeof body.material === "string" && MATERIALS[body.material] ? body.material : advice.material;
  if (chosen && part.printable && advice.risk.level !== "red") {
    advice.material = chosen;
    advice.maker_requirements = makerRequirementsFor(chosen);
    advice.enclosed = advice.maker_requirements.enclosure;
    advice.hardened_nozzle = advice.maker_requirements.hardened_nozzle;
  }
  const estimate = advice.material && advice.risk.level !== "red"
    ? estimateForPart({ ...part, material: advice.material }, typeof body.slug === "string" ? body.slug : undefined)
    : null;
  return jsonResponse({
    ok: true,
    stored: false,
    ...advice,
    estimate,
    pilot: PILOT_ESTIMATE_NOTE,
    guidance: GUIDANCE_NOTE
  });
}
