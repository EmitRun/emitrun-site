import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { onRequest as intake } from "../functions/api/intake.js";
import { onRequestPost as earlySearch } from "../functions/api/early-search.js";
import { advanceSearches, dispatchJobs, JOB_LIMITS, routingArea } from "../functions/_shared/jobs.js";

test("country fall-through: distant and unknown postal areas reach same-country makers immediately", async () => {
  const DB = sqliteDb();
  for (const m of ["0004_agent.sql", "0006_mail_quota.sql", "0007_request_status.sql", "0011_job_alerts.sql", "0012_faster_search.sql"]) {
    DB.sql.exec(readFileSync(new URL("../migrations/" + m, import.meta.url), "utf8"));
  }
  DB.sql.exec("INSERT INTO push_maker_daily (day,maker_id,attempts) VALUES ('2026-12-30','previous',2)");
  DB.sql.exec(readFileSync(new URL("../migrations/0013_raise_maker_caps.sql", import.meta.url), "utf8"));
  assert.equal(DB.sql.prepare("SELECT attempts FROM push_maker_daily WHERE maker_id='previous'").get().attempts, 2);
  DB.sql.exec("UPDATE push_maker_daily SET attempts=50 WHERE maker_id='previous'");

  const env = { DB, RESEND_API_KEY: "test-key", JOB_LINK_SECRET: "test-secret" };
  const us = "ER-MKR-AAAA3333", de = "ER-MKR-BBBB3333";
  const add = (id, region) => DB.sql.prepare(
    "INSERT INTO submissions (id,role,payload_json,contact,region,created_at) VALUES (?,'maker','{}',?,?,?)"
  ).run(id, id.toLowerCase() + "@example.com", region, new Date().toISOString());
  add(us, "30301"); // Existing maker signed up with only a ZIP code.
  add(de, "10115 DE");

  const oldFetch = globalThis.fetch;
  const emails = [], pushes = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("https://api.resend.com/")) {
      emails.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ id: "ok" }), { status: 200 });
    }
    if (String(url).startsWith("https://push.example/")) {
      pushes.push(String(url));
      return new Response("", { status: 201 });
    }
    throw new Error("Unexpected network request");
  };
  async function post(handler, body, cfCountry) {
    const request = new Request("https://emitrun.com/api/intake", {
      method: "POST", headers: { "content-type": "application/json", "CF-Connecting-IP": "203.0.113.9" },
      body: JSON.stringify(body)
    });
    if (cfCountry) Object.defineProperty(request, "cf", { value: { country: cfCountry } });
    const pending = [];
    const res = await handler({ request, env, waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
    return { status: res.status, json: await res.json() };
  }
  const buyer = (region, extra = {}) => ({
    role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: true,
    data: { project: "Drawer clip", needed_within: "asap", region, ...extra }
  });
  const offers = (id) => DB.sql.prepare("SELECT maker_id, channel FROM job_offers WHERE request_id=?").all(id).map((r) => ({ ...r }));
  const stored = (id) => JSON.parse(DB.sql.prepare("SELECT payload_json FROM submissions WHERE id=?").get(id).payload_json);

  try {
    const first = await post(intake, buyer("10001-1234"));
    assert.equal(first.status, 201);
    assert.deepEqual(offers(first.json.id), [{ maker_id: us, channel: "email" }]);
    await advanceSearches(env, Date.now() + 3 * 60000);
    await advanceSearches(env, Date.now() + 9 * 60000);
    assert.equal(offers(first.json.id).length, 1);

    const form = await post(intake, buyer("la", { country: "US" }), "DE");
    assert.equal(form.status, 201);
    assert.deepEqual(offers(form.json.id).map((o) => o.maker_id), [us]);

    const early = await post(earlySearch, { project: "Drawer clip", region: "la" }, "US");
    assert.equal(early.status, 201);
    assert.equal(stored(early.json.draft_id).cf_country, "US");
    assert.deepEqual(offers(early.json.draft_id).map((o) => o.maker_id), [us]);

    const final = await post(intake, buyer("la", { draft_id: early.json.draft_id, draft_token: early.json.draft_token }), "DE");
    assert.equal(final.status, 201);
    assert.equal(stored(early.json.draft_id).cf_country, "US");
    assert.equal(offers(early.json.draft_id).length, 1);

    const foreign = await post(intake, buyer("10116 DE"), "DE");
    assert.deepEqual(offers(foreign.json.id).map((o) => o.maker_id), [de]);
    assert.equal(routingArea("??????", { cf_country: "FR" }), "FR");
    assert.equal(routingArea("la US"), "US");

    // Online country-wide maker receives push rather than email.
    const sub = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const enc = (x) => Buffer.from(x).toString("base64url");
    const vapid = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    env.VAPID_PRIVATE_KEY = JSON.stringify(await crypto.subtle.exportKey("jwk", vapid.privateKey));
    env.VAPID_PUBLIC_KEY = enc(await crypto.subtle.exportKey("raw", vapid.publicKey));
    DB.sql.prepare("INSERT INTO maker_presence (maker_id,online_until,updated_at) VALUES (?,?,?)")
      .run(us, new Date(Date.now() + 3600000).toISOString(), new Date().toISOString());
    DB.sql.prepare("INSERT INTO maker_push_subs (maker_id,endpoint,p256dh,auth,created_at) VALUES (?,?,?,?,?)")
      .run(us, "https://push.example/us", enc(await crypto.subtle.exportKey("raw", sub.publicKey)), enc(crypto.getRandomValues(new Uint8Array(16))), new Date().toISOString());
    const online = await post(intake, buyer("60601"));
    assert.equal(pushes.length, 1);
    assert.deepEqual(offers(online.json.id), [{ maker_id: us, channel: "push" }]);

    const before = emails.length + pushes.length;
    const count = DB.sql.prepare("SELECT COUNT(*) AS n FROM job_searches").get().n;
    const unsafeEarly = await post(earlySearch, { project: "Mains power plug", region: "10001 US" }, "US");
    const unsafe = await post(intake, buyer("10001 US", { project: "Mains power plug" }), "US");
    assert.equal(unsafeEarly.status, 422);
    assert.equal(unsafe.status, 422);
    assert.deepEqual(await dispatchJobs(env, { id: "ER-BUY-AAAA9999", payload: { project: "Mains power plug" }, area: "US" }), []);
    assert.equal(emails.length + pushes.length, before);
    assert.equal(DB.sql.prepare("SELECT COUNT(*) AS n FROM job_searches").get().n, count);
    assert.equal(JOB_LIMITS.perMakerDaily, 25);
    assert.equal(JOB_LIMITS.pushPerMakerDaily, 50);
    assert.equal(JOB_LIMITS.globalDaily, 20);
    assert.equal(JOB_LIMITS.pushGlobalDaily, 200);
  } finally {
    globalThis.fetch = oldFetch;
  }
});
