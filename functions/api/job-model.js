// The buyer's own uploaded model, available only with their signed status link.
import { checkStatusToken } from "../_shared/status-link.js";
import { modelInfo } from "../_shared/print-progress.js";

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
const missing = (status = 404) => new Response("Model not available.", { status, headers });

async function reserveRead(db, id) {
  await db.prepare("CREATE TABLE IF NOT EXISTS print_model_reads (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL)").bind().run();
  const date = new Date().toISOString();
  const month = date.slice(0, 7), day = date.slice(0, 10);
  async function take(bucket, limit) {
    const r = await db.prepare(
      "INSERT INTO print_model_reads (bucket, attempts) VALUES (?1, 1) " +
      "ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1 WHERE attempts < ?2 RETURNING attempts"
    ).bind(bucket, limit).first();
    return Boolean(r);
  }
  if (!(await take("day|" + day + "|" + id, 20))) return false;
  if (!(await take("month|" + month, 50000))) return false;
  await db.prepare("DELETE FROM print_model_reads WHERE (bucket LIKE 'day|%' AND substr(bucket, 5, 10) < ?1) OR (bucket LIKE 'month|%' AND substr(bucket, 7, 7) < ?2)")
    .bind(day, month).run();
  return true;
}

export async function onRequestGet(context) {
  const env = context.env || {};
  const url = new URL(context.request.url);
  const id = (url.searchParams.get("r") || "").trim().toUpperCase();
  const t = url.searchParams.get("t") || "";
  if (!env.DB || !(await checkStatusToken(env, id, t))) return missing();
  try {
    const row = await env.DB.prepare("SELECT payload_json, created_at FROM submissions WHERE id = ?1 AND role IN ('buyer', 'agent')").bind(id).first();
    if (!row) return missing();
    const state = await env.DB.prepare("SELECT status FROM request_status WHERE reference = ?1").bind(id).first().catch(() => null);
    const search = await env.DB.prepare("SELECT cancelled_at FROM job_searches WHERE request_id = ?1").bind(id).first().catch(() => null);
    if ((state && state.status === "closed") || (search && search.cancelled_at)) return missing();
    const info = await modelInfo(env, id, JSON.parse(row.payload_json || "{}"), row.created_at);
    if (!info) return missing();
    // Fail closed: reserve reads before touching R2.
    if (!(await reserveRead(env.DB, id))) return missing(429);
    const obj = await env.FILES.get(info.key);
    if (!obj) return missing();
    return new Response(obj.body, { status: 200, headers: { ...headers, "Content-Type": "application/octet-stream", "Content-Disposition": "attachment" } });
  } catch (e) {
    return missing(503);
  }
}
