import { sha256Hex, safeEqual } from "./_shared/hash.js";
import { page, escapeHtml } from "./_shared/jobs.js";
import { createAgentRequest } from "./_shared/agent.js";
import { originOk } from "./_shared/maker-auth.js";

const e = escapeHtml;

async function loadApproval(db, id, token) {
  if (!db || !id || !token) return null;
  const row = await db.prepare("SELECT * FROM request_approvals WHERE approval_id = ?1").bind(id).first().catch(() => null);
  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) return null;
  if (!safeEqual(row.token_hash, await sha256Hex(token))) return null;
  return row;
}

export async function onRequest(context) {
  const env = context.env || {};
  const url = new URL(context.request.url);
  const id = url.searchParams.get("id") || "";
  const token = url.searchParams.get("t") || "";
  const row = env.DB ? await loadApproval(env.DB, id, token) : null;
  if (!row) return page("Approval link not valid", "<p>This approval link is not valid or has expired.</p>", 404);
  let payload = {};
  try { payload = JSON.parse(row.payload_json || "{}"); } catch (err) {}
  if (row.approved_at && row.request_id) {
    return page("Request already sent", "<p>This request was already approved. Reference: " + e(row.request_id) + "</p>");
  }
  if (context.request.method === "GET") {
    return page("Approve this request",
      "<p>An AI assistant prepared this unpaid pilot request. Nearby makers are alerted only after you approve it.</p>" +
      "<p><strong>Part:</strong> " + e(payload.part_description || "") +
      "<br><strong>Area:</strong> " + e(payload.area || "") + "</p>" +
      '<form method="post" action="/approve?id=' + e(id) + "&t=" + e(token) + '">' +
      '<button type="submit" class="btn-primary">Approve and send to makers</button></form>' +
      "<p>During the pilot nothing is charged.</p>");
  }
  if (context.request.method !== "POST") return page("Method not allowed", "<p>Use GET or POST.</p>", 405);
  if (!originOk(context.request) && context.request.headers.get("Origin")) {
    return page("Could not send", "<p>Invalid origin.</p>", 403);
  }
  const created = await createAgentRequest(env, context.request, { body: payload }, Date.now(), context);
  if (created.status >= 400) return page("Could not send", "<p>" + e(created.body.error || "Could not save the request.") + "</p>", created.status);
  await env.DB.prepare("UPDATE request_approvals SET approved_at = ?2, request_id = ?3 WHERE approval_id = ?1")
    .bind(id, new Date().toISOString(), created.body.reference).run();
  return page("Request sent", "<p>Your request was sent. Reference: " + e(created.body.reference) + "</p><p>Nearby makers are alerted automatically. During the pilot nothing is charged.</p>");
}
