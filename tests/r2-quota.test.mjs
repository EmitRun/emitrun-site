// R2 zero-cost guard tests. Run: node tests/r2-quota.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";
import { onRequest } from "../functions/api/intake.js";
import { onRequest as uploadCheck } from "../functions/api/intake-upload-check.js";
import { R2_LIMITS, reserveUpload, readUsage, rollbackUpload } from "../functions/_shared/r2-quota.js";
import { sqliteDb } from "./sqlite-helper.mjs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 30, 12, 0, 0);
const PAUSED = "Uploads are paused right now, please describe your part instead";
const stl = "solid bracket\nfacet normal 0 0 1\n outer loop\n vertex 0 0 0\n vertex 1 0 0\n vertex 0 1 0\n endloop\nendfacet\nendsolid bracket\n";
let seq = 0;

function setup() {
  const objects = new Map();
  const calls = { put: 0, delete: 0 };
  const FILES = {
    objects, calls,
    async put(key, value, opts) {
      calls.put++;
      objects.set(key, { value: new Uint8Array(value), opts });
      return { key };
    },
    async delete(keys) {
      calls.delete++;
      for (const k of Array.isArray(keys) ? keys : [keys]) objects.delete(k);
    },
    async get() { throw new Error("Intake must not read stored files"); },
    async list() { throw new Error("Intake must not list stored files"); }
  };
  return { DB: sqliteDb(), FILES };
}

const buyer = () => ({
  role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: true,
  data: { project: "Broken bracket", file_details: "Original description of the part", region: "Area 1234", needed_within: "24h", fulfillment: "Local pickup", design_license: "own" }
});

async function upload(env, { ip = "192.0.2.10", bytes = stl, token, stream = false } = {}) {
  const fd = new FormData();
  fd.append("payload", JSON.stringify(buyer()));
  if (bytes !== null) fd.append("file", new Blob([bytes]), "bracket.stl");
  if (token) fd.append("cf-turnstile-response", token);
  let request = new Request("https://emitrun.com/api/intake", {
    method: "POST", body: fd, headers: ip ? { "CF-Connecting-IP": ip } : {}
  });
  if (stream) {
    const buf = new Uint8Array(await request.arrayBuffer());
    request = new Request("https://emitrun.com/api/intake", {
      method: "POST", duplex: "half", headers: request.headers,
      body: new ReadableStream({ start(c) { c.enqueue(buf); c.close(); } })
    });
  }
  const res = await onRequest({ request, env });
  return { status: res.status, json: await res.json() };
}

function seed(env, size, { at = Date.now(), ipHash = "seed" } = {}) {
  const key = "intake/seed-" + (++seq);
  const iso = new Date(at).toISOString();
  env.DB.sql.prepare("INSERT INTO intake_r2_objects (object_key,size_bytes,uploaded_at,month,day,ip_hash) VALUES (?,?,?,?,?,?)")
    .run(key, size, at, iso.slice(0, 7), iso.slice(0, 10), ipHash + seq);
  return key;
}

function fill(env, bytes, at = Date.now()) {
  while (bytes > 0) {
    const size = Math.min(bytes, 25 * 1024 * 1024);
    seed(env, size, { at });
    bytes -= size;
  }
}

function setMonth(env, count, at = Date.now()) {
  env.DB.sql.prepare("INSERT INTO intake_r2_monthly(month,uploads) VALUES (?,?) ON CONFLICT(month) DO UPDATE SET uploads=excluded.uploads")
    .run(new Date(at).toISOString().slice(0, 7), count);
}

async function assertPaused(env, opts, expected = PAUSED) {
  const beforePuts = env.FILES.calls.put;
  const r = await upload(env, opts);
  assert.equal(r.status, 503, JSON.stringify(r));
  assert.equal(r.json.error, expected);
  assert.equal(r.json.saved, true);
  assert.equal(r.json.file.stored, false);
  assert.equal(env.FILES.calls.put, beforePuts, "refused upload must not write to R2");
  const row = env.DB.rows.find((x) => x.id === r.json.id);
  assert.ok(row, "written request is saved");
  assert.equal(row.payload.file_details, "Original description of the part");
  assert.equal(row.payload.file.stored, "not_stored");
  return r;
}

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; }
  catch (e) { console.error("FAILED: " + name); throw e; }
}

await test("fixed limits cannot be raised", () => {
  assert.ok(R2_LIMITS.storageBytes > 0 && R2_LIMITS.storageBytes <= 8_000_000_000);
  assert.ok(R2_LIMITS.monthlyUploads > 0 && R2_LIMITS.monthlyUploads <= 500_000);
  assert.ok(R2_LIMITS.fileBytes > 0 && R2_LIMITS.fileBytes <= 25 * 1024 * 1024);
  assert.ok(R2_LIMITS.visitorDailyUploads > 0 && R2_LIMITS.visitorDailyUploads <= 10);
  assert.ok(R2_LIMITS.retentionMs > 0 && R2_LIMITS.retentionMs <= 30 * DAY);
  assert.ok(Object.isFrozen(R2_LIMITS));
  const window = {};
  vm.runInNewContext(read("intake-file-check.js"), { window, document: {}, navigator: {} });
  assert.ok(window.EmitRunIntakeFileCheck.maxBytes <= 25 * 1024 * 1024);
  assert.match(read("README.md"), /R2 zero-cost guard/);
  assert.match(read("COST-GUARDS.md"), /## R2 zero-cost guard/);
});

await test("environment variables cannot raise storage, monthly or daily limits", async () => {
  const overrides = {
    R2_MAX_STORAGE_BYTES: "999999999999", R2_MAX_MONTHLY_UPLOADS: "99999999",
    R2_LIMITS: "99999999", DISABLE_R2_QUOTA: "true"
  };
  const a = Object.assign(setup(), overrides);
  fill(a, 8_000_000_000);
  await assertPaused(a);
  const b = Object.assign(setup(), overrides);
  setMonth(b, 500000);
  await assertPaused(b);
});

await test("storage boundary allows exactly 8 GB and rejects one byte over", async () => {
  const size = new TextEncoder().encode(stl).length;
  const a = setup();
  fill(a, 8_000_000_000 - size);
  const r = await upload(a);
  assert.equal(r.status, 201);
  assert.equal((await readUsage(a.DB, Date.now())).stored_bytes, 8_000_000_000);
  await assertPaused(a);

  const b = setup();
  fill(b, 8_000_000_000 - size + 1);
  await assertPaused(b);
});

await test("monthly boundary and UTC calendar reset", async () => {
  const env = setup();
  setMonth(env, 499999, NOW);
  assert.equal((await reserveUpload(env, new Request("https://emitrun.com"), "k1", 5, NOW)).ok, true);
  assert.deepEqual(await reserveUpload(env, new Request("https://emitrun.com"), "k2", 5, NOW), { ok: false, reason: "monthly_limit" });
  const next = Date.UTC(2027, 0, 1);
  assert.equal((await reserveUpload(env, new Request("https://emitrun.com"), "k3", 5, next)).ok, true);
  assert.equal((await readUsage(env.DB, next)).monthly_uploads, 1);
  assert.equal((await readUsage(env.DB, next)).stored_bytes, 10, "previous month's files still occupy storage");

  const api = setup();
  setMonth(api, 500000);
  await assertPaused(api);
});

await test("objects expire after 30 days and expired objects are deleted", async () => {
  const env = setup();
  const start = NOW - 30 * DAY;
  const old = seed(env, 100, { at: start });
  env.FILES.objects.set(old, {});
  const recent = seed(env, 200, { at: NOW - 30 * DAY + 1 });
  env.FILES.objects.set(recent, {});
  assert.equal((await reserveUpload(env, new Request("https://emitrun.com"), "new", 5, NOW)).ok, true);
  assert.equal(env.FILES.objects.has(old), false);
  assert.equal(env.FILES.objects.has(recent), true);
  assert.equal((await readUsage(env.DB, NOW)).stored_bytes, 205);

  const failed = setup();
  fill(failed, 8_000_000_000, Date.now() - 31 * DAY);
  failed.FILES.delete = async () => { throw new Error("delete failed"); };
  await assertPaused(failed);
  assert.equal((await readUsage(failed.DB, Date.now())).stored_bytes, 8_000_000_000);
});

await test("concurrent uploads cannot exceed storage or visitor limits", async () => {
  const env = setup();
  const size = new TextEncoder().encode(stl).length;
  fill(env, 8_000_000_000 - size * 2);
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) => upload(env, { ip: "192.0.2." + (i + 1) })));
  assert.equal(results.filter((r) => r.status === 201).length, 2);
  assert.equal(results.filter((r) => r.status === 503).length, 6);
  assert.equal(env.FILES.objects.size, 2);
  assert.equal((await readUsage(env.DB, Date.now())).stored_bytes, 8_000_000_000);

  const v = setup();
  const vr = await Promise.all(Array.from({ length: 15 }, () => upload(v)));
  assert.equal(vr.filter((r) => r.status === 201).length, 10);
  assert.equal(vr.filter((r) => r.status === 503).length, 5);
  assert.equal(v.FILES.objects.size, 10);
});

await test("per-file limit includes requests without Content-Length", async () => {
  const env = setup();
  const big = new Uint8Array(25 * 1024 * 1024 + 1);
  assert.equal((await upload(env, { bytes: big })).status, 400);
  assert.equal((await upload(env, { bytes: new Uint8Array(26 * 1024 * 1024), stream: true })).status, 400);
  assert.equal(env.FILES.calls.put, 0);
  await assert.rejects(() => reserveUpload(env, new Request("https://emitrun.com"), "big", big.length));
  const exact = new TextEncoder().encode(stl);
  const bytes = new Uint8Array(25 * 1024 * 1024).fill(32);
  bytes.set(exact);
  const ok = await upload(env, { bytes });
  assert.equal(ok.status, 201);
});

await test("daily visitor limit stores only a rotating salted hash", async () => {
  const env = setup();
  for (let i = 0; i < 10; i++) assert.equal((await upload(env)).status, 201);
  await assertPaused(env);
  assert.equal((await upload(env, { ip: "192.0.2.11" })).status, 201);
  assert.equal((await upload(env, { bytes: null })).status, 201, "text-only request remains available");

  const dump = JSON.stringify({
    objects: env.DB.sql.prepare("SELECT * FROM intake_r2_objects").all(),
    salts: env.DB.sql.prepare("SELECT * FROM intake_r2_salts").all(),
    submissions: env.DB.rows
  });
  assert.equal(dump.includes("192.0.2."), false);
  const hashes = env.DB.sql.prepare("SELECT ip_hash FROM intake_r2_objects").all().map((r) => r.ip_hash);
  for (const h of hashes) assert.match(h, /^[a-f0-9]{64}$/);
  assert.equal(new Set(hashes).size, 2);

  const d = setup();
  const req = () => new Request("https://emitrun.com", { headers: { "CF-Connecting-IP": "192.0.2.10" } });
  for (let i = 0; i < 10; i++) assert.equal((await reserveUpload(d, req(), "d" + i, 1, NOW)).ok, true);
  assert.equal((await reserveUpload(d, req(), "blocked", 1, NOW)).reason, "daily_limit");
  const oldSalt = d.DB.sql.prepare("SELECT salt FROM intake_r2_salts").get().salt;
  const oldHash = d.DB.sql.prepare("SELECT ip_hash FROM intake_r2_objects LIMIT 1").get().ip_hash;
  assert.equal((await reserveUpload(d, req(), "tomorrow", 1, NOW + DAY)).ok, true);
  assert.notEqual(d.DB.sql.prepare("SELECT salt FROM intake_r2_salts").get().salt, oldSalt);
  assert.notEqual(d.DB.sql.prepare("SELECT ip_hash FROM intake_r2_objects WHERE object_key='tomorrow'").get().ip_hash, oldHash);
  assert.equal(d.DB.sql.prepare("SELECT COUNT(*) AS n FROM intake_r2_objects WHERE ip_hash IS NOT NULL").get().n, 1);
  assert.equal(d.DB.sql.prepare("SELECT COUNT(*) AS n FROM intake_r2_salts").get().n, 1);

  const missing = setup();
  for (let i = 0; i < 10; i++) assert.equal((await upload(missing, { ip: null })).status, 201);
  await assertPaused(missing, { ip: null });
});

await test("every quota database failure refuses the upload", async () => {
  for (const match of [
    /SELECT object_key FROM intake_r2_objects/,
    /INSERT OR IGNORE INTO intake_r2_salts/,
    /SELECT salt/,
    /SELECT l.stored_bytes/,
    /INSERT INTO intake_r2_objects/,
    /UPDATE intake_r2_objects SET ip_hash/
  ]) {
    const env = setup();
    env.DB.failOn = (q) => match.test(q);
    await assertPaused(env);
  }
  const missingMigration = setup();
  missingMigration.DB = sqliteDb({ quota: false });
  await assertPaused(missingMigration);

  const missingCounter = setup();
  missingCounter.DB.sql.exec("DELETE FROM intake_r2_live");
  await assertPaused(missingCounter);

  const invalid = setup();
  invalid.DB.sql.exec("PRAGMA ignore_check_constraints = ON; UPDATE intake_r2_live SET stored_bytes = -1;");
  await assertPaused(invalid);

  const down = setup();
  down.DB.failOn = () => true;
  const r = await upload(down);
  assert.equal(r.status, 500);
  assert.equal(down.FILES.calls.put, 0);
});

await test("database itself rejects writes over the limits", () => {
  const env = setup();
  assert.throws(() => seed(env, 25 * 1024 * 1024 + 1));
  setMonth(env, 500000);
  assert.throws(() => seed(env, 1), /monthly quota/);
  const full = setup();
  fill(full, 8_000_000_000);
  assert.throws(() => seed(full, 1), /storage quota/);
});

await test("private Standard storage and ledger recording", async () => {
  const env = setup();
  const before = Date.now();
  const r = await upload(env);
  assert.equal(r.status, 201);
  assert.deepEqual(Object.keys(r.json).sort().filter((k) => k !== "estimate" && k !== "status_url"), ["file", "id", "ok"]);
  assert.deepEqual(Object.keys(r.json.file).sort(), ["sha256", "stored"]);
  const [key, obj] = Array.from(env.FILES.objects.entries())[0];
  assert.equal(obj.opts.storageClass, "Standard");
  assert.equal(obj.opts.httpMetadata.cacheControl, "private, no-store");
  const ledger = env.DB.sql.prepare("SELECT * FROM intake_r2_objects").get();
  assert.equal(ledger.object_key, key);
  assert.equal(ledger.size_bytes, new TextEncoder().encode(stl).length);
  assert.ok(ledger.uploaded_at >= before && ledger.uploaded_at <= Date.now());

  assert.equal((await onRequest({ request: new Request("https://emitrun.com/api/intake"), env })).status, 405);
  const files = [];
  function walk(dir) {
    for (const e of readdirSync(new URL(dir, root), { withFileTypes: true })) {
      const p = dir + e.name;
      if (e.isDirectory()) walk(p + "/");
      else files.push(p);
    }
  }
  walk("functions/");
  let writes = 0;
  for (const f of files) {
    const text = read(f);
    assert.doesNotMatch(text, /InfrequentAccess|r2\.dev|r2\.cloudflarestorage\.com/, f);
    if (f === "functions/api/job-model.js") {
      assert.match(text, /checkStatusToken/);
      assert.ok(text.indexOf("if (!(await reserveRead(env.DB, id))) return missing(429);") >= 0);
      assert.ok(text.indexOf("if (!(await reserveRead(env.DB, id))) return missing(429);") < text.indexOf("env.FILES.get"));
      assert.equal(text.split("env.FILES.get").length - 1, 1);
      assert.doesNotMatch(text, /FILES\s*\.\s*(head|list|createMultipartUpload)\b/);
    } else if (f === "functions/p/[[path]].js") {
      assert.ok(text.indexOf("allowPhotoRead") >= 0);
      assert.ok(text.indexOf("allowPhotoRead") < text.indexOf("env.FILES.get"));
      assert.equal(text.split("env.FILES.get").length - 1, 1);
      assert.doesNotMatch(text, /FILES\s*\.\s*(head|list|createMultipartUpload|put)\b/);
    } else if (f === "functions/api/part-mesh.js") {
      assert.ok(text.indexOf("intake_r2_objects") >= 0);
      assert.ok(text.indexOf("intake_r2_objects") < text.indexOf("env.FILES.get"));
      assert.equal(text.split("env.FILES.get").length - 1, 1);
      assert.doesNotMatch(text, /FILES\s*\.\s*(head|list|createMultipartUpload)\b/);
    } else if (f === "functions/_shared/job-file-store.js") {
      assert.ok(text.indexOf("allowJobFileRead") >= 0);
      assert.ok(text.indexOf("allowJobFileRead") < text.indexOf("env.FILES.get"));
      assert.ok(text.indexOf("reserveUpload") >= 0);
      assert.ok(text.indexOf("reserveUpload") < text.indexOf("env.FILES.put"));
      assert.equal(text.split("env.FILES.get").length - 1, 1);
      assert.doesNotMatch(text, /FILES\s*\.\s*(head|list|createMultipartUpload)\b/);
    } else {
      assert.doesNotMatch(text, /FILES\s*\.\s*(get|head|list|createMultipartUpload)\b/, f);
    }
    writes += (text.match(/FILES\s*\.\s*put\s*\(/g) || []).length;
  }
  assert.equal(writes, 5, "intake, passport photos, preview meshes, training crops and job draft files are the guarded R2 writes");
});

await test("failed writes retain operation counts and release storage only after deletion", async () => {
  const env = setup();
  env.FILES.put = async (key, bytes) => {
    env.FILES.calls.put++;
    env.FILES.objects.set(key, { bytes });
    throw new Error("ambiguous write failure");
  };
  await assertPausedSavedAfterWrite(env);
  assert.equal((await readUsage(env.DB, Date.now())).stored_bytes, 0);
  assert.equal((await readUsage(env.DB, Date.now())).monthly_uploads, 1);

  const b = setup();
  b.DB.failOn = (q) => /INSERT INTO submissions/.test(q);
  b.FILES.delete = async () => { throw new Error("delete failed"); };
  const r = await upload(b);
  assert.equal(r.status, 500);
  assert.equal(b.FILES.objects.size, 1);
  assert.ok((await readUsage(b.DB, Date.now())).stored_bytes > 0);

  const key = Array.from(b.FILES.objects.keys())[0];
  b.FILES.delete = async (k) => { b.FILES.objects.delete(k); };
  await rollbackUpload(b, key);
  await rollbackUpload(b, key);
  assert.equal((await readUsage(b.DB, Date.now())).stored_bytes, 0);
});

async function assertPausedSavedAfterWrite(env) {
  const r = await upload(env);
  assert.equal(r.status, 503);
  assert.equal(r.json.saved, true);
  assert.equal(env.FILES.objects.size, 0);
}

const UNVERIFIED = "We couldn't verify this upload (security check). Your request is saved without the file. Please try again from your browser, or describe the part.";

await test("Turnstile is enforced server-side and fails closed", async () => {
  const original = globalThis.fetch;
  try {
    const env = setup();
    env.TURNSTILE_SITE_KEY = "test-site-key";
    await assertPaused(env, {}, UNVERIFIED);
    env.TURNSTILE_SECRET_KEY = "test-secret-key";
    let calls = 0;
    let result = { success: true, action: "intake_upload", hostname: "emitrun.com" };
    globalThis.fetch = async (url, opts) => {
      calls++;
      assert.equal(url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
      assert.equal(opts.body.get("secret"), "test-secret-key");
      assert.equal(opts.body.has("remoteip"), false);
      return Response.json(result);
    };
    await assertPaused(env, {}, UNVERIFIED);
    assert.equal(calls, 0);
    const ok = await upload(env, { token: "valid-test-token" });
    assert.equal(ok.status, 201);
    for (const bad of [
      { success: false },
      { success: true, action: "other", hostname: "emitrun.com" },
      { success: true, action: "intake_upload", hostname: "example.com" }
    ]) {
      result = bad;
      await assertPaused(env, { token: "bad-test-token" }, UNVERIFIED);
    }
    globalThis.fetch = async () => { throw new Error("network failure"); };
    await assertPaused(env, { token: "valid-test-token" }, UNVERIFIED);
    assert.equal((await upload(env, { bytes: null })).status, 201);

    const cfg = await uploadCheck({ request: new Request("https://emitrun.com/api/intake-upload-check"), env });
    assert.deepEqual(await cfg.json(), { required: true, siteKey: "test-site-key" });
  } finally {
    globalThis.fetch = original;
  }
});

await test("Turnstile refusal shows a security message instead of a pause", async () => {
  const original = globalThis.fetch;
  try {
    const env = setup();
    env.TURNSTILE_SITE_KEY = "test-site-key";
    env.TURNSTILE_SECRET_KEY = "test-secret-key";
    globalThis.fetch = async () => Response.json({ success: false });
    for (const token of [undefined, "failed-test-token"]) {
      const r = await assertPaused(env, { token }, UNVERIFIED);
      assert.equal(r.json.code, "upload_verification_failed");
      assert.equal(/paused/i.test(r.json.error), false);
    }

    const limited = setup();
    fill(limited, R2_LIMITS.storageBytes);
    await assertPaused(limited);
  } finally {
    globalThis.fetch = original;
  }
});

console.log("R2 zero-cost guard tests passed: " + passed);
