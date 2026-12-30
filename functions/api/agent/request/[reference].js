import { handleRequestStatusGet, jsonResponse, preflight } from "../../../_shared/agent.js";

export async function onRequest(context) {
  const method = context.request.method;
  if (method === "OPTIONS") return preflight();
  if (method !== "GET" && method !== "HEAD") return jsonResponse({ ok: false, error: "Use GET." }, 405, { Allow: "GET, HEAD, OPTIONS" });
  const ref = context.params && context.params.reference;
  return handleRequestStatusGet(context, Array.isArray(ref) ? ref[0] : ref);
}
