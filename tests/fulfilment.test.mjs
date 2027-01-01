import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { requestMagicLink, consumeMagicLink, makerFromSession, sessionCookie } from "../functions/_shared/maker-auth.js";
import { createAgentRequest, createApprovalRequest } from "../functions/_shared/agent.js";
import { recordRequestedJob, markAccepted, transitionJob, publicPassport, passportDisplay, designSha256 } from "../functions/_shared/fulfilment.js";
import { discoverMakers, saveMakerProfile, buildCapabilities } from "../functions/_shared/capabilities.js";
import { onRequest as ops } from "../functions/ops.js";
import { onRequest as mcp } from "../functions/mcp.js";
import { onRequestGet as passport } from "../functions/p/[[path]].js";
import { qrMatrix } from "../functions/_shared/qr.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

function db() {
  const d = sqliteDb();
  for (const f of ["0004_agent.sql", "0006_mail_quota.sql", "0007_request_status.sql", "0011_job_alerts.sql", "0016_fulfilment.sql"]) {
    d.sql.exec(read("migrations/" + f));
  }
  return d;
}

function req(url, opts = {}) {
  return new Request(url, opts);
}

test("QR encoder builds a square matrix for a passport URL", () => {
  const m = qrMatrix("https://emitrun.com/p/ER-PART-TESTCODE12");
  assert.ok(m && m.length >= 21);
  assert.equal(m.length, m[0].length);
});

test("magic-link flow stores a hash, expires, and is single-use", async () => {
  const d = db();
  d.sql.prepare("INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
    "ER-MKR-TESTMAKE", "maker", "{}", "maker@example.com", "Rotterdam", new Date().toISOString()
  );
  const env = { DB: d, RESEND_API_KEY: "re_test", JOB_LINK_SECRET: "secret", MAIL_FROM: "EmitRun <hello@emitrun.com>" };
  const orig = globalThis.fetch;
  let sent = 0;
  globalThis.fetch = async () => { sent++; return { ok: true }; };
  try {
    const missing = await requestMagicLink({ DB: d }, req("https://emitrun.com/api/maker/login"), "maker@example.com");
    assert.equal(missing.ok, false);
    assert.match(missing.error, /RESEND_API_KEY/);

    const asked = await requestMagicLink(env, req("https://emitrun.com/api/maker/login", { headers: { "CF-Connecting-IP": "203.0.113.9" } }), "maker@example.com");
    assert.equal(asked.ok, true);
    assert.equal(sent, 1);
    const row = d.sql.prepare("SELECT token_hash, used_at FROM maker_magic_links").get();
    assert.ok(row.token_hash);
    assert.equal(row.token_hash.length, 64);
    assert.equal(row.used_at, null);

    // Recover the raw token by brute force is impossible; insert a known token instead.
    const token = "a".repeat(43);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)).then((b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join(""));
    d.sql.prepare("INSERT INTO maker_magic_links (token_hash, maker_id, email_hash, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)").run(
      hash, "ER-MKR-TESTMAKE", "x", new Date(Date.now() + 60000).toISOString(), new Date().toISOString()
    );
    const first = await consumeMagicLink(env, token);
    assert.equal(first.makerId, "ER-MKR-TESTMAKE");
    const second = await consumeMagicLink(env, token);
    assert.equal(second, null);
    const sessionReq = req("https://emitrun.com/maker", { headers: { Cookie: sessionCookie(first.session, 60) } });
    const session = await makerFromSession(env, sessionReq);
    assert.equal(session.makerId, "ER-MKR-TESTMAKE");

    const expiredToken = "b".repeat(43);
    const expiredHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(expiredToken)).then((b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join(""));
    d.sql.prepare("INSERT INTO maker_magic_links (token_hash, maker_id, email_hash, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)").run(
      expiredHash, "ER-MKR-TESTMAKE", "x", new Date(Date.now() - 1000).toISOString(), new Date().toISOString()
    );
    assert.equal(await consumeMagicLink(env, expiredToken), null);
  } finally {
    globalThis.fetch = orig;
  }
});

test("idempotency replays the same payload and rejects a different payload", async () => {
  const d = db();
  const env = { DB: d };
  const request = req("https://emitrun.com/api/agent/request", { method: "POST", headers: { "CF-Connecting-IP": "203.0.113.10", "Idempotency-Key": "same-key-1" } });
  const body = { part_description: "broken drawer clip", area: "Rotterdam" };
  const a = await createAgentRequest(env, request, { body }, Date.now(), null);
  const b = await createAgentRequest(env, request, { body }, Date.now(), null);
  assert.equal(a.status, 201);
  assert.equal(b.status, 201);
  assert.equal(a.body.reference, b.body.reference);
  const c = await createAgentRequest(env, request, { body: { part_description: "other part here", area: "Rotterdam" } }, Date.now(), null);
  assert.equal(c.status, 409);
});

test("dry-run writes nothing", async () => {
  const d = db();
  const env = { DB: d };
  const before = d.sql.prepare("SELECT COUNT(*) AS n FROM submissions").get().n;
  const r = await createAgentRequest(env, req("https://emitrun.com/api/agent/request", { headers: { "CF-Connecting-IP": "203.0.113.11" } }), { body: { part_description: "broken clip", area: "Rotterdam", dry_run: true } });
  assert.equal(r.status, 200);
  assert.equal(r.body.dry_run, true);
  assert.equal(d.sql.prepare("SELECT COUNT(*) AS n FROM submissions").get().n, before);
  const appr = await createApprovalRequest(env, req("https://emitrun.com/mcp"), { part_description: "broken clip", area: "Rotterdam", dry_run: true });
  assert.equal(appr.body.dry_run, true);
  assert.equal(d.sql.prepare("SELECT COUNT(*) AS n FROM request_approvals").get().n, 0);
});

test("source.sha256 is stored as design_sha256", async () => {
  const sha = "b".repeat(64);
  assert.equal(designSha256(null, { source: { sha256: sha } }), sha);
  assert.equal(designSha256("c".repeat(64), { source: { sha256: sha } }), "c".repeat(64));
  const d = db();
  const env = { DB: d, JOB_LINK_SECRET: "secret" };
  await recordRequestedJob(env, {
    requestId: "ER-BUY-TESTSHA1",
    payload: { project: "clip", source: { sha256: sha } },
    contact: "buyer@example.com",
    region: "Rotterdam",
    createdAt: "2027-01-01T10:00:00.000Z"
  });
  const job = d.sql.prepare("SELECT design_sha256 FROM fulfilment_jobs WHERE request_id = ?").get("ER-BUY-TESTSHA1");
  assert.equal(job.design_sha256, sha);
});

test("state transitions set timestamps automatically", async () => {
  const d = db();
  const env = { DB: d, JOB_LINK_SECRET: "secret" };
  d.sql.prepare("INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
    "ER-BUY-TESTJOB1", "buyer", JSON.stringify({ project: "clip", material: "PETG" }), "buyer@example.com", "Rotterdam", "2027-01-01T10:00:00.000Z"
  );
  await recordRequestedJob(env, { requestId: "ER-BUY-TESTJOB1", payload: { project: "clip" }, contact: "buyer@example.com", region: "Rotterdam", createdAt: "2027-01-01T10:00:00.000Z" });
  let job = d.sql.prepare("SELECT * FROM fulfilment_jobs WHERE request_id = ?").get("ER-BUY-TESTJOB1");
  assert.equal(job.requested_at, "2027-01-01T10:00:00.000Z");
  assert.equal(job.accepted_at, null);
  d.sql.prepare("INSERT INTO maker_profiles (maker_id, node_id, handle, status, country, coarse_region, delivery_modes_json, printers_json, materials_json, tolerance_mm, tolerance_verified, lead_time_days, accepting_jobs, capabilities_json, updated_at) VALUES (?, ?, ?, 'approved', 'NL', 'Rotterdam', '[]', ?, '[]', 0.3, 0, 2, 1, '{}', ?)").run(
    "ER-MKR-TESTMAKE", "node_ermkrtestmake", "maker-stmake", JSON.stringify([{ model: "Bambu Lab P1S" }]), new Date().toISOString()
  );
  await markAccepted(env, "ER-BUY-TESTJOB1", "ER-MKR-TESTMAKE", 18, Date.parse("2027-01-01T12:00:00.000Z"));
  job = d.sql.prepare("SELECT * FROM fulfilment_jobs WHERE request_id = ?").get("ER-BUY-TESTJOB1");
  assert.equal(job.accepted_at, "2027-01-01T12:00:00.000Z");
  assert.equal(job.state, "accepted");
  await transitionJob(env, { job, makerId: "ER-MKR-TESTMAKE", next: "printing", now: Date.parse("2027-01-01T13:00:00.000Z") });
  job = d.sql.prepare("SELECT * FROM fulfilment_jobs WHERE request_id = ?").get("ER-BUY-TESTJOB1");
  assert.equal(job.production_started_at, "2027-01-01T13:00:00.000Z");
  await transitionJob(env, { job, makerId: "ER-MKR-TESTMAKE", next: "finished", now: Date.parse("2027-01-01T15:00:00.000Z") });
  job = d.sql.prepare("SELECT * FROM fulfilment_jobs WHERE request_id = ?").get("ER-BUY-TESTJOB1");
  assert.equal(job.finished_at, "2027-01-01T15:00:00.000Z");
  assert.ok(job.passport_id);
  await transitionJob(env, { job, makerId: "ER-MKR-TESTMAKE", next: "picked_up", now: Date.parse("2027-01-01T16:00:00.000Z") });
  job = d.sql.prepare("SELECT * FROM fulfilment_jobs WHERE request_id = ?").get("ER-BUY-TESTJOB1");
  assert.equal(job.delivered_at, "2027-01-01T16:00:00.000Z");
});

test("passport hides private fields", async () => {
  const job = {
    passport_id: "ER-PART-ABCDEFGH12",
    design_sha256: "a".repeat(64),
    material: "PETG",
    maker_node_id: "node_ermkrtestmake",
    machine: "Bambu Lab P1S",
    finished_at: "2027-01-01T15:00:00.000Z",
    updated_at: "2027-01-01T15:00:00.000Z",
    measurements_json: "[]",
    buyer_email_hash: "secret-hash",
    maker_id: "ER-MKR-TESTMAKE"
  };
  const pub = publicPassport(job, { handle: "maker-stmake", coarse_region: "Rotterdam" }, [], "https://emitrun.com");
  const text = JSON.stringify(pub);
  assert.equal(pub.passport_id, "ER-PART-ABCDEFGH12");
  assert.doesNotMatch(text, /secret-hash|buyer@|ER-MKR-|street|email/i);
  const display = passportDisplay(job, { handle: "maker-stmake", coarse_region: "Rotterdam" }, pub);
  assert.equal(display.measurement_label, "self-reported by maker");
  const d = db();
  d.sql.prepare("INSERT INTO fulfilment_jobs (job_id, request_id, design_sha256, maker_node_id, maker_id, machine, material, requested_at, finished_at, state, passport_id, buyer_email_hash, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'finished', ?, ?, ?)").run(
    "ER-JOB-TEST", "ER-BUY-TESTJOB1", "a".repeat(64), "node_ermkrtestmake", "ER-MKR-TESTMAKE", "Bambu Lab P1S", "PETG", "2027-01-01T10:00:00.000Z", "2027-01-01T15:00:00.000Z", "ER-PART-ABCDEFGH12", "secret-hash", "2027-01-01T15:00:00.000Z"
  );
  d.sql.prepare("INSERT INTO part_passports (passport_id, job_id, public_json, fit_token_hash, created_at) VALUES (?, ?, ?, ?, ?)").run(
    "ER-PART-ABCDEFGH12", "ER-JOB-TEST", JSON.stringify(pub), "x", "2027-01-01T15:00:00.000Z"
  );
  const res = await passport({ request: req("https://emitrun.com/p/ER-PART-ABCDEFGH12.json"), env: { DB: d }, params: { path: ["ER-PART-ABCDEFGH12.json"] } });
  const body = await res.text();
  assert.equal(res.status, 200);
  assert.doesNotMatch(body, /secret-hash|buyer@example|ER-MKR-TESTMAKE/);
});

test("/ops returns 404 without a token", async () => {
  const noSecret = await ops({ request: req("https://emitrun.com/ops"), env: { DB: db() } });
  assert.equal(noSecret.status, 404);
  const wrong = await ops({ request: req("https://emitrun.com/ops?token=nope"), env: { DB: db(), ADMIN_TOKEN: "correct-token-value" } });
  assert.equal(wrong.status, 404);
  const ok = await ops({ request: req("https://emitrun.com/ops?token=correct-token-value"), env: { DB: db(), ADMIN_TOKEN: "correct-token-value" } });
  assert.equal(ok.status, 200);
});

test("discover_makers returns coarse data only", async () => {
  const d = db();
  const built = buildCapabilities("ER-MKR-ROTTER01", {
    country: "NL", printers: ["bambu-p1s"], materials: "PETG", material_colours: "black", local_pickup: true, tolerance_mm: 0.2, lead_time_days: 2
  }, "Rotterdam", {});
  assert.equal(built.ok, true);
  await saveMakerProfile(d, "ER-MKR-ROTTER01", built.value, "email-hash");
  d.sql.prepare("UPDATE maker_profiles SET status = 'approved' WHERE maker_id = ?").run("ER-MKR-ROTTER01");
  const pending = buildCapabilities("ER-MKR-PENDING1", { country: "NL", printers: ["bambu-p1s"], materials: "PETG", local_pickup: true }, "Rotterdam", {});
  await saveMakerProfile(d, "ER-MKR-PENDING1", pending.value, null);
  const found = await discoverMakers(d, { area: "Rotterdam", material: "PETG", size: [40, 25, 10] });
  assert.equal(found.count, 1);
  assert.match(found.summary, /1 maker near Rotterdam with PETG and a bed that fits/);
  const blob = JSON.stringify(found);
  assert.doesNotMatch(blob, /email-hash|ER-MKR-|@|street/i);
  const none = await discoverMakers(d, { area: "Reykjavik", material: "PETG" });
  assert.equal(none.count, 0);
  assert.match(none.summary, /No makers here yet/);

  const rpc = await mcp({
    request: req("https://emitrun.com/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "discover_makers", arguments: { area: "Rotterdam", material: "PETG", size: "40 x 25 x 10 mm" } } }) }),
    env: { DB: d }
  });
  const mcpBody = await rpc.json();
  assert.equal(mcpBody.result.structuredContent.count, 1);
  assert.doesNotMatch(JSON.stringify(mcpBody), /email-hash|ER-MKR-ROTTER01/);
});
