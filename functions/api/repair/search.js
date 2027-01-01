import { jsonResponse, preflight } from "../../_shared/agent.js";
import { searchRepairIndex } from "../../_shared/repair-index.js";

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse({ ok: false, error: "Use GET." }, 405, { Allow: "GET, HEAD, OPTIONS" });
  }
  const url = new URL(request.url);
  const commercial = url.searchParams.get("commercial_ok");
  const result = searchRepairIndex({
    q: url.searchParams.get("q") || "",
    brand: url.searchParams.get("brand") || "",
    model: url.searchParams.get("model") || "",
    category: url.searchParams.get("category") || "",
    route: url.searchParams.get("route") || "",
    safety: url.searchParams.get("safety") || "",
    commercial_ok: commercial,
    limit: url.searchParams.get("limit") || 25
  });
  return jsonResponse(result);
}
