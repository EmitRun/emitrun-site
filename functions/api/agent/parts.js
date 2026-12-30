import { jsonResponse, preflight, searchPartsResult } from "../../_shared/agent.js";
import { logSearchMissLater } from "../../_shared/search-miss.js";

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse({ ok: false, error: "Use GET." }, 405, { Allow: "GET, HEAD, OPTIONS" });
  }
  const q = new URL(request.url).searchParams.get("q") || "";
  const result = searchPartsResult(q);
  if (q.trim() && result.count === 0) {
    try { await logSearchMissLater(context, q, "agent"); } catch (e) {}
  }
  return jsonResponse(result);
}
