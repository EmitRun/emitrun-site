import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { onRequest as intake } from "../functions/api/intake.js";
import { onRequest as agent } from "../functions/api/agent/request.js";
import { onRequest as mcp } from "../functions/mcp.js";
import { MAIL_LIMITS } from "../functions/_shared/notify.js";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
assert.ok(MAIL_LIMITS.daily <= 90, "daily email cap must not exceed 90");
assert.ok(MAIL_LIMITS.monthly <= 2900, "monthly email cap must not exceed 2,900");
assert.ok(MAIL_LIMITS.confirmationDaily <= 70, "confirmation cap must not exceed 70");

function fresh({ mail = true, key = true } = {}) {
  const DB = sqliteDb();
  DB.sql.exec(read("migrations/0004_agent.sql"));
  if (mail) DB.sql.exec(read("migrations/0006_mail_quota.sql"));
  return key ? { DB, RESEND_API_KEY: "test-key" } : { DB };
}

const buyer = (contact = "buyer+test@example.com") => ({
  role: "buyer", contact, pilot_terms_accepted: true,
  data: { project: "Broken knob", quantity: 1, process: "3D Print", region: "Berlin, DE", fulfillment: "Local pickup" }
});
const maker = (contact = "maker@example.com") => ({
  role: "maker", contact, pilot_terms_accepted: true,
  data: { categories: ["Home 3D Printer (FDM/SLA/SLS)"], models: "Prusa MK4S", region: "Berlin, DE", local_pickup: "true", turnaround: "24h" }
});
const agentBody = (contact) => ({ part_description: "Broken knob", area: "Berlin, DE", ...(contact === undefined ? {} : { contact }) });

const originalFetch = globalThis.fetch;
let calls = [];
let mode = "ok";
globalThis.fetch = async (url, init) => {
  if (String(url) === "https://challenges.cloudflare.com/turnstile/v0/siteverify") throw new Error("unexpected verification");
  calls.push({ url: String(url), init, body: JSON.parse(init.body) });
  if (mode === "throw") throw new Error("network failure");
  if (mode === "error") return new Response("unavailable", { status: 500 });
  return new Response(JSON.stringify({ id: "email-test" }), { status: 200 });
};

async function submit(env, path = "intake", body = buyer(), form = null, useWaitUntil = true) {
  const pending = [];
  let request;
  if (form === "urlencoded" || form === "multipart") {
    const fields = { role: body.role, contact: body.contact, pilot_terms_accepted: "true", ...body.data, ...(body.upload ? { design_license: "own" } : {}) };
    let data;
    if (form === "multipart") {
      data = new FormData();
      for (const [k, v] of Object.entries(fields)) {
        for (const item of Array.isArray(v) ? v : [v]) data.append(k, String(item));
      }
      if (form === "multipart" && body.upload) data.append("file", new File([body.upload], "knob.stl"));
      request = new Request("https://emitrun.com/api/intake", { method: "POST", headers: { accept: "text/html" }, body: data });
    } else {
      data = new URLSearchParams();
      for (const [k, v] of Object.entries(fields)) {
        for (const item of Array.isArray(v) ? v : [v]) data.append(k, String(item));
      }
      request = new Request("https://emitrun.com/api/intake", { method: "POST", headers: { accept: "text/html" }, body: data });
    }
  } else {
    request = new Request("https://emitrun.com/api/" + path, {
      method: "POST", headers: { "content-type": "application/json", "CF-Connecting-IP": "203.0.113.9" },
      body: JSON.stringify(body)
    });
  }
  const handler = path === "intake" ? intake : path === "mcp" ? mcp : agent;
  const context = { request, env };
  if (useWaitUntil) context.waitUntil = (p) => pending.push(p);
  const before = env.DB.rows.length;
  const res = await handler(context);
  const text = await res.text();
  await Promise.all(pending);
  const rows = env.DB.rows;
  return { status: res.status, text, pending, saved: rows.length > before ? rows[rows.length - 1] : null };
}

const day = () => new Date().toISOString().slice(0, 10);
function counts(env) {
  return {
    daily: Number(env.DB.sql.prepare("SELECT COALESCE(SUM(attempts),0) AS n FROM mail_daily").get().n),
    monthly: Number(env.DB.sql.prepare("SELECT COALESCE(SUM(attempts),0) AS n FROM mail_monthly").get().n)
  };
}
function seed(env, daily, monthly = daily) {
  env.DB.sql.exec("DELETE FROM mail_daily; DELETE FROM mail_monthly;");
  if (daily) env.DB.sql.prepare("INSERT INTO mail_daily (day, month, attempts) VALUES (?, ?, ?)").run(day(), day().slice(0, 7), daily);
  env.DB.sql.prepare("INSERT INTO mail_monthly (month, attempts) VALUES (?, ?) ON CONFLICT(month) DO UPDATE SET attempts = excluded.attempts").run(day().slice(0, 7), monthly);
}

try {
  let env = fresh({ key: false });
  let r = await submit(env);
  assert.equal(r.status, 201);
  await submit(env, "agent/request", agentBody("agent@example.com"));
  assert.equal(calls.length, 0, "no key means no email request");
  assert.deepEqual(counts(env), { daily: 0, monthly: 0 });

  for (const form of [null, "urlencoded", "multipart"]) {
    for (const make of [buyer, maker]) {
      env = fresh();
      calls = [];
      r = await submit(env, "intake", make(), form);
      assert.equal(r.status, 201, r.text);
      assert.equal(r.pending.length, 1, "email work uses waitUntil");
      assert.equal(calls.length, 2);
      const [alert, confirmation] = calls.map((c) => c.body);
      const ref = r.saved.id;
      assert.equal(calls[0].url, "https://api.resend.com/emails");
      assert.equal(calls[0].init.method, "POST");
      assert.equal(calls[0].init.headers.Authorization, "Bearer test-key");
      assert.equal(alert.from, "EmitRun <hello@emitrun.com>");
      assert.equal(alert.reply_to, "hello@emitrun.com");
      assert.deepEqual(alert.to, ["hello@emitrun.com"]);
      assert.equal(alert.subject, "New EmitRun request " + ref + " (" + r.saved.role + ")");
      assert.ok(alert.text.includes(r.saved.created_at));
      assert.ok(alert.text.includes("Berlin, DE"));
      assert.ok(alert.text.includes(r.saved.contact));
      assert.ok(alert.text.includes(make === maker ? "Prusa MK4S" : "Broken knob"));
      assert.equal(alert.attachments, undefined);
      assert.equal(confirmation.subject, "We got your EmitRun request " + ref);
      assert.deepEqual(confirmation.to, [r.saved.contact]);
      assert.equal(confirmation.reply_to, "hello@emitrun.com");
      for (const content of [confirmation.text, confirmation.html]) {
        assert.ok(content.includes(ref));
        assert.ok(content.includes("hello@emitrun.com"));
        assert.ok(!content.includes("proton.me"));
        assert.match(content, /invite-only, unpaid/);
        assert.match(content, /Nothing has been ordered/);
        assert.ok(content.includes("https://emitrun.com/terms"));
      }
      assert.doesNotMatch(confirmation.html, /<img|utm_/i);
      assert.deepEqual(counts(env), { daily: 2, monthly: 2 });
    }
  }

  env = fresh();
  calls = [];
  r = await submit(env, "agent/request", agentBody("agent@example.com"));
  assert.equal(r.status, 201);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.subject, "New EmitRun request " + r.saved.id + " (agent)");

  calls = [];
  await submit(env, "mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "request_part", arguments: agentBody("mcp@example.com") } });
  assert.equal(calls.length, 2, "MCP requests also notify");

  for (const contact of ["@maker", "github-user", "a@example.com,b@example.com", "Name <a@example.com>", "a@example", "a..b@example.com", "a@example.com\r\nBcc: b@example.com"]) {
    env = fresh();
    calls = [];
    r = await submit(env, "intake", buyer(contact));
    assert.equal(r.status, 201, contact);
    assert.equal(calls.length, 1, "no confirmation for " + JSON.stringify(contact));
    assert.deepEqual(calls[0].body.to, ["hello@emitrun.com"]);
  }

  env = fresh();
  calls = [];
  await submit(env, "agent/request", agentBody());
  assert.equal(calls.length, 1, "agent without contact only alerts");
  calls = [];
  await submit(env, "intake", { ...buyer(), website_url: "spam" });
  await submit(env, "intake", { ...buyer(), role: "invalid" });
  assert.equal(calls.length, 0, "unsaved requests send nothing");

  // Uploaded file metadata only; a paused upload still saves and notifies.
  calls = [];
  r = await submit(env, "intake", { ...buyer(), upload: "solid knob\nendsolid knob\n" }, "multipart");
  assert.equal(r.status, 201, r.text);
  assert.match(calls[0].body.text, /File: knob\.stl; size: \d+ bytes; format: STL; stored: no/);

  env = fresh();
  Object.assign(env, { ALERT_TO: "alerts@example.com", MAIL_FROM: "EmitRun <send@emitrun.com>", MAIL_REPLY_TO: "reply@emitrun.com" });
  calls = [];
  await submit(env);
  assert.deepEqual(calls[0].body.to, ["alerts@example.com"]);
  assert.equal(calls[0].body.from, env.MAIL_FROM);
  assert.equal(calls[1].body.reply_to, env.MAIL_REPLY_TO);

  env = fresh();
  seed(env, 69);
  calls = [];
  await submit(env);
  assert.equal(calls.length, 1, "confirmation stops at 70 total attempts");
  assert.deepEqual(counts(env), { daily: 70, monthly: 70 });

  seed(env, 89);
  calls = [];
  await Promise.all([submit(env), submit(env), submit(env)]);
  assert.equal(calls.length, 1, "concurrent requests cannot exceed 90/day");
  assert.deepEqual(counts(env), { daily: 90, monthly: 90 });

  seed(env, 0, 2899);
  calls = [];
  await submit(env);
  assert.equal(calls.length, 1, "monthly cap includes alerts");
  assert.deepEqual(counts(env), { daily: 1, monthly: 2900 });
  await submit(env);
  assert.equal(calls.length, 1);

  // Previous UTC day and month do not consume today's allowance.
  env.DB.sql.exec("DELETE FROM mail_daily; DELETE FROM mail_monthly;");
  env.DB.sql.exec("INSERT INTO mail_daily VALUES ('2000-01-01','2000-01',90); UPDATE mail_monthly SET attempts = 2900;");
  calls = [];
  await submit(env);
  assert.equal(calls.length, 2, "new UTC periods allow sending");

  assert.throws(() => env.DB.sql.prepare("UPDATE mail_monthly SET attempts = 2901").run(), /CHECK/);
  assert.throws(() => env.DB.sql.prepare("UPDATE mail_daily SET attempts = 91").run(), /CHECK/);

  for (const missing of ["all", "mail_monthly", "error"]) {
    env = fresh({ mail: missing !== "all" });
    if (missing === "mail_monthly") env.DB.sql.exec("DROP TABLE mail_monthly");
    if (missing === "error") env.DB.failOn = (q) => /mail_/.test(q);
    calls = [];
    r = await submit(env);
    assert.equal(r.status, 201);
    r = await submit(env, "intake", maker(), "urlencoded");
    assert.equal(r.status, 201);
    r = await submit(env, "agent/request", agentBody("agent@example.com"));
    assert.equal(r.status, 201);
    assert.equal(env.DB.rows.length, 3);
    assert.equal(calls.length, 0, "quota unavailable: fail closed");
  }

  for (const failure of ["error", "throw"]) {
    mode = failure;
    env = fresh();
    calls = [];
    assert.equal((await submit(env)).status, 201);
    assert.equal((await submit(env, "intake", maker(), "multipart")).status, 201);
    assert.equal((await submit(env, "agent/request", agentBody("agent@example.com"))).status, 201);
    assert.equal(env.DB.rows.length, 3);
    assert.equal(calls.length, 6);
    assert.deepEqual(counts(env), { daily: 6, monthly: 6 }, "failed attempts still count");
  }
  mode = "ok";
  env = fresh();
  calls = [];
  r = await intake({
    request: new Request("https://emitrun.com/api/intake", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(buyer()) }),
    env, waitUntil() { throw new Error("UNIQUE waitUntil failure"); }
  });
  assert.equal(r.status, 201, "scheduling errors do not break or duplicate the request");
  assert.equal(env.DB.rows.length, 1);
  await new Promise((resolve) => setTimeout(resolve, 10));

  console.log("Request email tests passed.");
} finally {
  globalThis.fetch = originalFetch;
}
