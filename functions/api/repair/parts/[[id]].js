import { jsonResponse, preflight } from "../../../_shared/agent.js";
import { getRepairPart } from "../../../_shared/repair-index.js";

export async function onRequest(context) {
  const { request, params } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse({ ok: false, error: "Use GET." }, 405, { Allow: "GET, HEAD, OPTIONS" });
  }
  const raw = Array.isArray(params.id) ? params.id.join("/") : String(params.id || "");
  const part = getRepairPart(raw);
  if (!part) return jsonResponse({ ok: false, error: "No repair-index part with that id." }, 404);
  return jsonResponse({ ok: true, part });
}
