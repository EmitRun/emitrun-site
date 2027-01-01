import { canonicalJson, sha256Hex } from "./hash.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export function readIdempotencyKey(request, args) {
  const header = request && request.headers ? (request.headers.get("Idempotency-Key") || request.headers.get("idempotency-key") || "") : "";
  const fromArgs = args && typeof args.idempotency_key === "string" ? args.idempotency_key : "";
  const key = String(header || fromArgs || "").trim();
  if (!key) return "";
  if (key.length > 200) return null;
  return key;
}

export function isDryRun(args, request) {
  if (args && (args.dry_run === true || args.dry_run === "true" || args.sandbox === true || args.sandbox === "true")) return true;
  if (request && request.headers) {
    const h = (request.headers.get("X-EmitRun-Dry-Run") || request.headers.get("X-Sandbox") || "").toLowerCase();
    if (h === "1" || h === "true" || h === "yes") return true;
  }
  return false;
}

export async function payloadHash(payload) {
  return sha256Hex(canonicalJson(payload == null ? {} : payload));
}

export async function lookupIdempotency(db, scope, key, hash, now = Date.now()) {
  if (!db || !key) return null;
  try {
    await db.prepare("DELETE FROM idempotency_keys WHERE created_at < ?1").bind(new Date(now - DAY_MS).toISOString()).run();
    const row = await db.prepare(
      "SELECT payload_hash, status, response_json, created_at FROM idempotency_keys WHERE scope = ?1 AND idem_key = ?2"
    ).bind(scope, key).first();
    if (!row) return null;
    if (Date.parse(row.created_at) < now - DAY_MS) return null;
    if (row.payload_hash !== hash) return { conflict: true };
    let body = {};
    try { body = JSON.parse(row.response_json); } catch (e) { body = { ok: false, error: "Stored response unreadable." }; }
    return { replay: true, status: Number(row.status) || 200, body };
  } catch (e) {
    return { unavailable: true };
  }
}

export async function storeIdempotency(db, scope, key, hash, status, body, now = Date.now()) {
  if (!db || !key) return;
  try {
    await db.prepare(
      "INSERT OR IGNORE INTO idempotency_keys (scope, idem_key, payload_hash, status, response_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
    ).bind(scope, key, hash, status, JSON.stringify(body), new Date(now).toISOString()).run();
  } catch (e) {}
}
