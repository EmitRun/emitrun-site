// Guarded private reads and writes for job photos and AI draft files.
import { reserveUpload, rollbackUpload } from "./r2-quota.js";

export async function allowJobFileRead(db, bucket, limit = 40) {
  if (!db) return false;
  const day = new Date().toISOString().slice(0, 10);
  try {
    await db.prepare("CREATE TABLE IF NOT EXISTS job_file_reads (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL)").run();
    const row = await db.prepare(
      "INSERT INTO job_file_reads (bucket, attempts) VALUES (?1, 1) ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1 WHERE attempts < ?2 RETURNING attempts"
    ).bind(day + "|" + bucket, limit).first();
    return Boolean(row);
  } catch (e) {
    return false;
  }
}

export async function readJobFile(env, key, bucket) {
  if (!env || !env.FILES || !key) return null;
  if (!(await allowJobFileRead(env.DB, bucket))) return null;
  return env.FILES.get(key);
}

export async function writeJobFile(env, request, key, bytes, meta) {
  if (!env || !env.FILES) return false;
  let reserved;
  try {
    reserved = await reserveUpload(env, request, key, bytes.byteLength || bytes.length || 0);
  } catch (e) {
    // The same draft key can be written again when status changes from running to ready.
    if (!/UNIQUE constraint failed: intake_r2_objects\.object_key|PRIMARY KEY constraint failed: intake_r2_objects/i.test(String(e && e.message))) return false;
    reserved = { ok: true };
  }
  if (!reserved || reserved.ok !== true) return false;
  try {
    const written = await env.FILES.put(key, bytes, meta);
    if (written === null) throw new Error("not stored");
    return true;
  } catch (e) {
    await rollbackUpload(env, key);
    return false;
  }
}
