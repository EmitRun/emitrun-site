// R2 zero-cost guard. These are fixed limits; see COST-GUARDS.md.
// Counters make each check independent of the number of stored objects.
export const R2_LIMITS = Object.freeze({
  storageBytes: 8_000_000_000,
  monthlyUploads: 500_000,
  fileBytes: 25 * 1024 * 1024,
  visitorDailyUploads: 10,
  retentionMs: 30 * 24 * 60 * 60 * 1000
});

export const UPLOADS_PAUSED = "Uploads are paused right now, please describe your part instead";
const DAY_MS = 24 * 60 * 60 * 1000;
const enc = new TextEncoder();

function q(db, sql, ...args) {
  return db.prepare(sql).bind(...args);
}

async function run(db, sql, ...args) {
  const r = await q(db, sql, ...args).run();
  if (!r || r.success === false) throw new Error("Quota database write failed");
  return r;
}

function monthOf(now) { return new Date(now).toISOString().slice(0, 7); }
function dayOf(now) { return new Date(now).toISOString().slice(0, 10); }

async function visitorHash(db, request, day) {
  const random = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  await run(db, "INSERT OR IGNORE INTO intake_r2_salts (day, salt) VALUES (?1, ?2)", day, random);
  const row = await q(db, "SELECT salt FROM intake_r2_salts WHERE day = ?1", day).first();
  if (!row || typeof row.salt !== "string" || row.salt.length < 32) throw new Error("Upload salt unavailable");
  // Only Cloudflare's own header is trusted. Requests without it share one limited bucket.
  const ip = request.headers.get("CF-Connecting-IP") || "missing-client-address";
  const key = await crypto.subtle.importKey("raw", enc.encode(row.salt), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, enc.encode(ip));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Lifecycle deletion can lag. Expired objects still count until they are actually deleted.
// R2 DeleteObject operations are free.
async function cleanExpired(env, now) {
  const db = env.DB;
  const cutoff = now - R2_LIMITS.retentionMs;
  const expired = await q(db,
    "SELECT object_key FROM intake_r2_objects WHERE counted = 1 AND uploaded_at <= ?1 AND object_key NOT LIKE 'passport/%' ORDER BY uploaded_at LIMIT 1000",
    cutoff
  ).all();
  if (!expired || expired.success === false || !Array.isArray(expired.results)) throw new Error("Quota lookup failed");
  const keys = expired.results.map((r) => r.object_key);
  if (keys.length) {
    if (typeof env.FILES.delete !== "function") throw new Error("File deletion unavailable");
    await env.FILES.delete(keys);
    await run(db,
      "UPDATE intake_r2_objects SET counted = 0 WHERE counted = 1 AND object_key IN (SELECT value FROM json_each(?1))",
      JSON.stringify(keys)
    );
  }

  const day = dayOf(now);
  await run(db, "UPDATE intake_r2_objects SET ip_hash = NULL WHERE ip_hash IS NOT NULL AND day < ?1", day);
  await run(db, "DELETE FROM intake_r2_salts WHERE day < ?1", day);

  const d = new Date(now);
  const monthStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  const pruneBefore = Math.min(monthStart, cutoff, now - 2 * DAY_MS);
  await run(db,
    "DELETE FROM intake_r2_objects WHERE object_key IN (SELECT object_key FROM intake_r2_objects WHERE counted = 0 AND uploaded_at < ?1 LIMIT 100)",
    pruneBefore
  );
  await run(db, "DELETE FROM intake_r2_monthly WHERE month < ?1", monthOf(now));
}

export async function readUsage(db, now, ipHash = "") {
  const row = await q(db,
    `SELECT l.stored_bytes,
       COALESCE((SELECT uploads FROM intake_r2_monthly WHERE month = ?1), 0) AS monthly_uploads,
       (SELECT COUNT(*) FROM intake_r2_objects WHERE ip_hash IS NOT NULL AND day = ?2 AND ip_hash = ?3) AS visitor_uploads
     FROM intake_r2_live l WHERE l.id = 1`,
    monthOf(now), dayOf(now), ipHash
  ).first();
  if (!row) throw new Error("Quota ledger unavailable");
  for (const name of ["stored_bytes", "monthly_uploads", "visitor_uploads"]) {
    if (!Number.isSafeInteger(row[name]) || row[name] < 0) throw new Error("Invalid quota ledger");
  }
  return row;
}

function denial(u, size) {
  if (u.stored_bytes + size > R2_LIMITS.storageBytes) return { ok: false, reason: "storage_limit" };
  if (u.monthly_uploads >= R2_LIMITS.monthlyUploads) return { ok: false, reason: "monthly_limit" };
  if (u.visitor_uploads >= R2_LIMITS.visitorDailyUploads) return { ok: false, reason: "daily_limit" };
  return null;
}

// Reserves space and one upload atomically, before touching R2.
export async function reserveUpload(env, request, objectKey, size, now = Date.now()) {
  if (!Number.isSafeInteger(size) || size <= 0 || size > R2_LIMITS.fileBytes) {
    throw new Error("Invalid upload size");
  }
  const db = env.DB;
  if (!db) throw new Error("Quota database unavailable");
  await cleanExpired(env, now);
  const day = dayOf(now);
  const month = monthOf(now);
  const ipHash = await visitorHash(db, request, day);

  const before = await readUsage(db, now, ipHash);
  const refused = denial(before, size);
  if (refused) return refused;

  try {
    const reserved = await q(db,
      `INSERT INTO intake_r2_objects (object_key, size_bytes, uploaded_at, month, day, ip_hash, counted)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, 1 FROM intake_r2_live l
       WHERE l.id = 1
         AND l.stored_bytes + ?2 <= ?7
         AND COALESCE((SELECT uploads FROM intake_r2_monthly WHERE month = ?4), 0) < ?8
         AND (SELECT COUNT(*) FROM intake_r2_objects WHERE ip_hash IS NOT NULL AND day = ?5 AND ip_hash = ?6) < ?9
       RETURNING object_key`,
      objectKey, size, now, month, day, ipHash,
      R2_LIMITS.storageBytes, R2_LIMITS.monthlyUploads, R2_LIMITS.visitorDailyUploads
    ).first();
    if (reserved && reserved.object_key === objectKey) return { ok: true };
  } catch (e) {
    if (!/^.*r2 (storage|monthly|visitor) quota exceeded/i.test(String(e && e.message))) throw e;
  }
  const after = await readUsage(db, now, ipHash);
  return denial(after, size) || { ok: false, reason: "quota_unavailable" };
}

// Deletes a rolled-back object. Storage is released only after deletion succeeds.
// The monthly and daily upload counts remain, because the write may have consumed an operation.
export async function rollbackUpload(env, objectKey) {
  try {
    if (!env.FILES || typeof env.FILES.delete !== "function") return;
    await env.FILES.delete(objectKey);
    await run(env.DB, "UPDATE intake_r2_objects SET counted = 0 WHERE object_key = ?1 AND counted = 1", objectKey);
  } catch (e) {
    // Keep counting the object if cleanup could not be confirmed.
  }
}
