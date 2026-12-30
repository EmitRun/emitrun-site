import { jsonResponse, preflight, searchPartsResult } from "../../_shared/agent.js";

export async function onRequest({ request }) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse({ ok: false, error: "Use GET." }, 405, { Allow: "GET, HEAD, OPTIONS" });
  }
  const q = new URL(request.url).searchParams.get("q") || "";
  return jsonResponse(searchPartsResult(q));
}
