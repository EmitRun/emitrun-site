import { handleAgentRequestPost, jsonResponse, preflight } from "../../_shared/agent.js";

export async function onRequest(context) {
  const method = context.request.method;
  if (method === "OPTIONS") return preflight();
  if (method !== "POST") return jsonResponse({ ok: false, error: "Use POST with a JSON body." }, 405, { Allow: "POST, OPTIONS" });
  return handleAgentRequestPost(context);
}
