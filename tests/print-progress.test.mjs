import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { sqliteDb } from "./sqlite-helper.mjs";
import { signToken } from "../functions/_shared/jobs.js";
import { statusToken } from "../functions/_shared/status-link.js";
import { onRequestGet as makerGet, onRequestPost as makerPost } from "../functions/jobs/claim.js";
import { onRequest as buyerStatus } from "../functions/api/job-status.js";
import { onRequestGet as buyerModel } from "../functions/api/job-model.js";
import { onRequest as mcp } from "../functions/mcp.js";
import { progressOf } from "../functions/_shared/print-progress.js";

const client = createRequire(import.meta.url)("../print-status.js");
const REF = "ER-BUY-TEST0085", MAKER = "ER-MKR-TEST0085", OTHER = "ER-MKR-TEST0086";
const STL = "solid t\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 20\nendloop\nendfacet\nendsolid t\n";
let mails = [];
globalThis.fetch = async (url, init) => {
  assert.equal(String(url), "https://api.resend.com/emails");
  mails.push(JSON.parse(init.body));
  return new Response("{}", { status: 200 });
};

async function fixture({ model = true, claimed = true, estimate = true } = {}) {
  mails = [];
  const DB = sqliteDb();
  for (const m of ["0004_agent.sql", "0006_mail_quota.sql", "0007_request_status.sql", "0011_job_alerts.sql", "0014_job_payments.sql"]) {
    DB.sql.exec(readFileSync(new URL("../migrations/" + m, import.meta.url), "utf8"));
  }
  const key = "intake/" + REF + "/fixture.stl";
  const payload = { project: "Test part" };
  if (estimate) payload.chosen_part = "small-gear-bracket";
  if (model) payload.file = { name: "fixture.stl", format: "STL", stored: "r2", storage_ref: key };
  const now = new Date().toISOString();
  const add = DB.sql.prepare("INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?, ?, ?, ?, ?, ?)");
  add.run(REF, "buyer", JSON.stringify(payload), "buyer@example.com", "Test area", now);
  add.run(MAKER, "maker", "{}", "maker@example.com", "Test area", now);
  add.run(OTHER, "maker", "{}", "other@example.com", "Test area", now);
  if (claimed) {
    DB.sql.prepare("INSERT INTO job_claims (request_id, maker_id, claimed_at) VALUES (?, ?, ?)").run(REF, MAKER, now);
    DB.sql.prepare("INSERT INTO request_status (reference, status, updated_at) VALUES (?, 'claimed', ?)").run(REF, now);
  }
  const env = { DB, RESEND_API_KEY: "test-key", JOB_LINK_SECRET: "fixture-secret", FILES: { async get(k) { return k === key ? { body: STL } : null; } } };
  const maker = await signToken(env.JOB_LINK_SECRET, "claim", REF, MAKER);
  const other = await signToken(env.JOB_LINK_SECRET, "claim", REF, OTHER);
  const buyer = await statusToken(env, REF);
  const query = "r=" + REF + "&t=" + buyer;
  return { env, maker, other, query };
}

async function act(f, action, values = {}, token = f.maker) {
  const pending = [];
  const res = await makerPost({
    env: f.env,
    request: new Request("https://emitrun.com/jobs/claim", { method: "POST", body: new URLSearchParams({ t: token, print_action: action, ...values }) }),
    waitUntil: p => pending.push(p)
  });
  await Promise.all(pending);
  return res;
}
const read = async (f, q = f.query) => (await buyerStatus({ env: f.env, request: new Request("https://emitrun.com/api/job-status?" + q) }));
const row = f => ({ ...f.env.DB.sql.prepare("SELECT * FROM job_claims WHERE request_id = ?").get(REF) });

test("maker starts with an estimated time, updates remaining time, and finishes once", async () => {
  const f = await fixture();
  let html = await (await makerGet({ env: f.env, request: new Request("https://emitrun.com/jobs/claim?t=" + encodeURIComponent(f.maker)) })).text();
  assert.match(html, /Started printing/);
  assert.match(html, /Done – ready for pickup/);
  assert.match(html, /id="print-start-hours"[^>]*value="1"/);
  assert.match(html, /id="print-start-minutes"[^>]*value="10"/);
  assert.equal((await (await read(f)).json()).print, null);

  assert.equal((await act(f, "start", { hours: "0", minutes: "0" })).status, 400);
  assert.equal((await act(f, "start", { hours: "2", minutes: "0" })).status, 303);
  const started = new Date(Date.now() - 50.4 * 60000).toISOString();
  f.env.DB.sql.prepare("UPDATE job_claims SET started_at = ? WHERE request_id = ?").run(started, REF);

  // A repeated Start does not reset the original time.
  await act(f, "start", { hours: "1", minutes: "0" });
  assert.equal(row(f).started_at, started);
  let b = await (await read(f)).json();
  assert.equal(b.print.percent, 42);
  assert.equal(b.print.print_duration_minutes, 120);
  assert.equal(b.print.model, "STL");
  assert.ok(!JSON.stringify(b).includes("storage_ref"));
  assert.equal(client.calculate(b.print, Date.parse(b.print.started_at) + 50.4 * 60000).label, "Printing… 42% · about 1 h 10 min left");

  assert.equal((await act(f, "update", { hours: "0", minutes: "20" })).status, 303);
  b = await (await read(f)).json();
  assert.equal(b.print.percent, 42);
  assert.equal(b.print.remaining_minutes, 20);
  assert.equal(row(f).started_at, started);

  const late = progressOf(row(f), Date.now() + 10 * 3600000);
  assert.equal(late.percent, 99);
  assert.equal(client.calculate(b.print, Date.now() + 10 * 3600000).percent, 99);

  await Promise.all([act(f, "done"), act(f, "done")]);
  await act(f, "done");
  assert.equal(mails.length, 1);
  assert.deepEqual(mails[0].to, ["buyer@example.com"]);
  assert.match(mails[0].subject, /Ready for pickup/);
  b = await (await read(f)).json();
  assert.equal(b.print.percent, 100);
  assert.ok(b.print.done_at);
  assert.equal(client.calculate(b.print, Date.now()).label, "100% · Ready for pickup");
  assert.equal((await act(f, "update", { hours: "1", minutes: "0" })).status, 409);

  const res = await mcp({ env: f.env, request: new Request("https://emitrun.com/mcp", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_request_status", arguments: { reference: REF } } })
  }) });
  const rpc = await res.text();
  const result = JSON.parse(JSON.parse(rpc).result.content[0].text);
  assert.equal(result.print.started_at, started);
  assert.equal(result.print.percent, 100);
});

test("only the claiming maker can change printing and only the buyer can read the model", async () => {
  const f = await fixture();
  assert.equal((await act(f, "done", {}, f.other)).status, 409);
  assert.equal((await act(f, "done", {}, "invalid")).status, 400);
  assert.equal((await act(f, "unknown")).status, 400);
  assert.equal(mails.length, 0);
  const model = q => buyerModel({ env: f.env, request: new Request("https://emitrun.com/api/job-model?" + q) });
  assert.equal((await model("r=" + REF + "&t=" + "0".repeat(32))).status, 404);
  const ok = await model(f.query);
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), STL);
  assert.match(ok.headers.get("cache-control"), /private/);

  f.env.DB.sql.prepare("UPDATE submissions SET created_at = ? WHERE id = ?").run(new Date(Date.now() - 31 * 86400000).toISOString(), REF);
  assert.equal((await model(f.query)).status, 404);

  f.env.DB.sql.prepare("UPDATE request_status SET status = 'closed' WHERE reference = ?").run(REF);
  assert.equal((await act(f, "done")).status, 409);

  const open = await fixture({ claimed: false });
  assert.equal((await act(open, "start", { hours: "1", minutes: "0" })).status, 409);
  assert.equal(open.env.DB.sql.prepare("SELECT COUNT(*) AS n FROM job_claims").get().n, 0);
});

test("requests without a model use the fallback, and completion respects email caps", async () => {
  const f = await fixture({ model: false, estimate: false });
  const html = await (await makerGet({ env: f.env, request: new Request("https://emitrun.com/jobs/claim?t=" + encodeURIComponent(f.maker)) })).text();
  assert.match(html, /id="print-start-hours"[^>]*value=""/);
  f.env.DB.sql.exec(readFileSync(new URL("../migrations/0015_print_progress.sql", import.meta.url), "utf8"));
  assert.equal((await act(f, "start", { hours: "0", minutes: "30" })).status, 303);
  assert.equal((await (await read(f)).json()).print.model, null);
  const day = new Date().toISOString().slice(0, 10);
  f.env.DB.sql.prepare("INSERT INTO mail_daily (day, month, attempts) VALUES (?, ?, 70)").run(day, day.slice(0, 7));
  assert.equal((await act(f, "done")).status, 303);
  assert.equal(mails.length, 0);
  assert.equal((await (await read(f)).json()).print.percent, 100);

  const buf = new TextEncoder().encode(STL);
  const mesh = client.prepare(client.parseStl(buf.buffer));
  assert.deepEqual(mesh.dims, [10, 10, 20]);
});

test("buyer model reads stop at the daily per-request limit", async () => {
  const f = await fixture();
  let reads = 0;
  const get = f.env.FILES.get;
  f.env.FILES.get = async (key) => { reads++; return get(key); };
  let last;
  for (let i = 0; i < 21; i++) {
    last = await buyerModel({ env: f.env, request: new Request("https://emitrun.com/api/job-model?" + f.query) });
  }
  assert.equal(last.status, 429);
  assert.equal(reads, 20);
});
