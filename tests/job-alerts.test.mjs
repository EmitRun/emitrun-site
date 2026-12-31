import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { onRequest as intake } from "../functions/api/intake.js";
import { onRequest as agentPost } from "../functions/api/agent/request.js";
import { onRequestGet as claimGet, onRequestPost as claimPost } from "../functions/jobs/claim.js";
import { onRequestGet as stopGet, onRequestPost as stopPost } from "../functions/jobs/stop.js";
import { areasMatch, roughArea, signToken, verifyToken, JOB_LIMITS } from "../functions/_shared/jobs.js";
import { getRequestStatus } from "../functions/_shared/agent.js";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const SECRET = "test-secret-not-real";

function fresh() {
  const DB = sqliteDb();
  for (const m of ["0004_agent.sql", "0006_mail_quota.sql", "0007_request_status.sql", "0011_job_alerts.sql"]) DB.sql.exec(read("migrations/" + m));
  return { DB, RESEND_API_KEY: "test-key", JOB_LINK_SECRET: SECRET };
}

let calls = [];
globalThis.fetch = async (url, init) => {
  calls.push(JSON.parse(init.body));
  return new Response(JSON.stringify({ id: "email-test" }), { status: 200 });
};

async function post(handler, env, body) {
  const pending = [];
  const res = await handler({
    request: new Request("https://emitrun.com/api/intake", { method: "POST", headers: { "content-type": "application/json", "CF-Connecting-IP": "203.0.113.9" }, body: JSON.stringify(body) }),
    env, waitUntil: (p) => pending.push(p)
  });
  const text = await res.text();
  await Promise.all(pending);
  return { status: res.status, json: JSON.parse(text) };
}

let makerSeq = 0;
function addMaker(env, region, contact) {
  const id = "ER-MKR-" + String(++makerSeq).padStart(4, "A") + "AAAA".slice(0, 4);
  env.DB.sql.prepare("INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?, 'maker', '{}', ?, ?, ?)")
    .run(id, contact || "maker" + makerSeq + "@example.com", region, new Date(Date.UTC(2026, 0, 1, 0, makerSeq)).toISOString());
  return id;
}

const buyer = (region, project = "Broken drawer clip") => ({
  role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: true,
  data: { project, needed_within: "24h", region }
});

const jobMails = () => calls.filter((c) => /^New job near you/.test(c.subject));
const linkToken = (mail, path) => decodeURIComponent(new RegExp("/jobs/" + path + "\\?t=([^\\s\"]+)").exec(mail.text)[1]);

test("matching rule: same postal prefix, country check, rough area", () => {
  assert.ok(areasMatch("Berlin 10115", "10117"));
  assert.ok(areasMatch("10115, DE", "Potsdam 10467 DE"));
  assert.ok(!areasMatch("10115", "12115"));
  assert.ok(!areasMatch("10115 DE", "10001 US"), "different countries never match");
  assert.ok(!areasMatch("Berlin", "10115"), "no postal code, no match");
  assert.ok(areasMatch("SW1A 1AA", "SW3 4XY"));
  assert.ok(!areasMatch("SW1A 1AA", "EC1A 1BB"));
  assert.equal(roughArea("Exampletown 10115, DE"), "postal area 10 (DE)");
  assert.equal(JOB_LIMITS.makersPerRequest, 5);
});

test("buyer request emails nearby makers only, max 5, without buyer contact", async () => {
  const env = fresh();
  calls = [];
  for (let i = 0; i < 6; i++) addMaker(env, "1011" + i);
  addMaker(env, "20115");
  addMaker(env, "10115", "@makerhandle");
  const r = await post(intake, env, buyer("Exampletown 10115"));
  assert.equal(r.status, 201);
  const jobs = jobMails();
  assert.equal(jobs.length, 5);
  for (const m of jobs) {
    assert.ok(!m.text.includes("buyer@example.com"), "buyer email hidden before claim");
    assert.ok(!m.text.includes("Exampletown"), "full area hidden");
    assert.ok(m.text.includes("postal area 10"));
    assert.ok(m.text.includes("within 24 hours"));
    assert.ok(m.text.includes("/jobs/claim?t=") && m.text.includes("/jobs/stop?t="));
    assert.ok(m.headers["List-Unsubscribe-Post"]);
  }
});

test("agent request also alerts makers; unsafe requests never do", async () => {
  const env = fresh();
  addMaker(env, "30115");
  calls = [];
  const ok = await post(agentPost, env, { part_description: "Broken drawer clip", area: "30119", contact: "buyer2@example.com" });
  assert.equal(ok.status, 201);
  assert.equal(jobMails().length, 1);
  calls = [];
  const bad = await post(intake, env, buyer("30119", "Broken mains plug"));
  assert.equal(bad.status, 422);
  assert.equal(jobMails().length, 0);
});

test("per-maker daily cap", async () => {
  const env = fresh();
  addMaker(env, "40115");
  calls = [];
  for (let i = 0; i < 27; i++) await post(intake, env, buyer("40119"));
  assert.equal(jobMails().length, Math.min(JOB_LIMITS.perMakerDaily, JOB_LIMITS.globalDaily));
});

test("claim once: first maker wins, others see already taken, status claimed", async () => {
  const env = fresh();
  const m1 = addMaker(env, "50115", "maker-one@example.com");
  const m2 = addMaker(env, "50116", "maker-two@example.com");
  calls = [];
  const r = await post(intake, env, buyer("50119"));
  const id = r.json.id;
  const jobs = jobMails();
  assert.equal(jobs.length, 2);
  const t1 = linkToken(jobs.find((m) => m.to[0] === "maker-one@example.com"), "claim");
  const t2 = linkToken(jobs.find((m) => m.to[0] === "maker-two@example.com"), "claim");

  // GET only shows a confirm button and does not claim.
  const g = await claimGet({ request: new Request("https://emitrun.com/jobs/claim?t=" + encodeURIComponent(t1)), env });
  assert.equal(g.status, 200);
  assert.match(await g.text(), /Take this job\?/);
  assert.equal(env.DB.sql.prepare("SELECT COUNT(*) n FROM job_claims").get().n, 0);

  const form = (t) => ({ request: new Request("https://emitrun.com/jobs/claim", { method: "POST", body: new URLSearchParams({ t }) }), env });
  calls = [];
  const w = await claimPost(form(t1));
  const wt = await w.text();
  assert.match(wt, /You took this job/);
  assert.ok(wt.includes("buyer@example.com"), "winner sees buyer contact");
  assert.ok(calls.some((c) => c.to[0] === "maker-one@example.com" && c.text.includes("buyer@example.com")));
  assert.equal(calls.filter((c) => c.to[0] === "buyer@example.com").length, 1);

  calls = [];
  const l = await claimPost(form(t2));
  const lt = await l.text();
  assert.match(lt, /Already taken/);
  assert.ok(!lt.includes("buyer@example.com"));
  assert.equal(calls.length, 0);
  assert.equal(env.DB.sql.prepare("SELECT maker_id FROM job_claims WHERE request_id = ?").get(id).maker_id, m1);
  assert.notEqual(m1, m2);

  const st = await getRequestStatus(env, id);
  assert.equal(st.body.status, "claimed");

  const forged = await claimPost(form(t1.slice(0, -2) + "xx"));
  assert.equal(forged.status, 400);
  const old = await signToken(SECRET, "claim", id, m1, Date.now() - 15 * 86400000);
  assert.equal(await verifyToken(SECRET, old, "claim"), null);
});

test("stop job emails: one click works and later jobs skip the maker", async () => {
  const env = fresh();
  const m = addMaker(env, "60115", "maker-stop@example.com");
  calls = [];
  await post(intake, env, buyer("60119"));
  const t = linkToken(jobMails()[0], "stop");
  const g = await stopGet({ request: new Request("https://emitrun.com/jobs/stop?t=" + encodeURIComponent(t)), env });
  assert.match(await g.text(), /Stop job emails/);
  assert.equal(env.DB.sql.prepare("SELECT COUNT(*) n FROM job_optout").get().n, 0);
  const p = await stopPost({ request: new Request("https://emitrun.com/jobs/stop?t=" + encodeURIComponent(t), { method: "POST", body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }) }), env });
  assert.match(await p.text(), /Job emails stopped/);
  assert.equal(env.DB.sql.prepare("SELECT maker_id FROM job_optout").get().maker_id, m);
  calls = [];
  await post(intake, env, buyer("60119"));
  assert.equal(jobMails().length, 0);
  const claimToken = await signToken(SECRET, "claim", "ER-BUY-AAAAAAAA", m);
  assert.equal(await verifyToken(SECRET, claimToken, "stop"), null, "claim token cannot be used to stop");
});

test("no secret or no nearby maker: nothing extra sent", async () => {
  const env = fresh();
  addMaker(env, "70115 DE");
  calls = [];
  await post(intake, env, buyer("80115 US"));
  assert.equal(jobMails().length, 0);
  delete env.JOB_LINK_SECRET;
  const r = await post(intake, env, buyer("70119 DE"));
  assert.equal(r.status, 201);
  assert.equal(jobMails().length, 0);
});
