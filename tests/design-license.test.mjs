import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { onRequest as intake } from "../functions/api/intake.js";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const SECRET = "test-secret-not-real";

function fresh() {
  const DB = sqliteDb();
  for (const m of ["0004_agent.sql", "0006_mail_quota.sql", "0007_request_status.sql", "0011_job_alerts.sql"]) {
    DB.sql.exec(read("migrations/" + m));
  }
  return { DB, RESEND_API_KEY: "test-key", JOB_LINK_SECRET: SECRET };
}

let calls = [];
globalThis.fetch = async (url, init) => {
  calls.push(JSON.parse(init.body));
  return new Response(JSON.stringify({ id: "email-test" }), { status: 200 });
};

async function post(env, data) {
  const pending = [];
  const res = await intake({
    request: new Request("https://emitrun.com/api/intake", {
      method: "POST",
      headers: { "content-type": "application/json", "CF-Connecting-IP": "203.0.113.9" },
      body: JSON.stringify({
        role: "buyer",
        contact: "buyer@example.com",
        pilot_terms_accepted: true,
        data: { project: "Downloaded clip", needed_within: "24h", region: "10115", fulfillment: "Local pickup", file_details: "https://www.printables.com/model/123-clip", ...data }
      })
    }),
    env,
    waitUntil: (p) => pending.push(p)
  });
  const json = await res.json();
  await Promise.all(pending);
  return { status: res.status, json };
}

function addMaker(env) {
  env.DB.sql.prepare("INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?, 'maker', '{}', ?, ?, ?)")
    .run("ER-MKR-TESTAAAA", "maker@example.com", "10117", new Date().toISOString());
}

const jobMails = () => calls.filter((c) => /^New job near you/.test(c.subject));

test("NC without permission is stored and not routed to makers", async () => {
  const env = fresh();
  addMaker(env);
  calls = [];
  const r = await post(env, { design_license: "cc-by-nc" });
  assert.equal(r.status, 201);
  const row = env.DB.rows.find((x) => x.id === r.json.id);
  assert.equal(row.payload.needs_designer_permission, true);
  assert.equal(jobMails().length, 0);
});

test("NC with permission_claimed is routed to makers", async () => {
  const env = fresh();
  addMaker(env);
  calls = [];
  const r = await post(env, { design_license: "cc-by-nc", permission_claimed: true, permission_note: "Written OK from designer" });
  assert.equal(r.status, 201);
  const row = env.DB.rows.find((x) => x.id === r.json.id);
  assert.equal(row.payload.permission_claimed, true);
  assert.ok(!row.payload.needs_designer_permission);
  assert.ok(jobMails().length >= 1);
});

for (const license of ["own", "cc0", "cc-by", "cc-by-sa"]) {
  test(license + " downloaded design is routed to makers", async () => {
    const env = fresh();
    addMaker(env);
    calls = [];
    const r = await post(env, { design_license: license });
    assert.equal(r.status, 201);
    const row = env.DB.rows.find((x) => x.id === r.json.id);
    assert.equal(row.payload.design_license, license);
    assert.ok(!row.payload.needs_designer_permission);
    assert.ok(jobMails().length >= 1);
  });
}
