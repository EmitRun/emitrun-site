import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { dispatchJobs, advanceSearches, retryUnsentSearch, signMakerToken } from "../functions/_shared/jobs.js";

test("zero online makers: immediately email nearest offline makers, include maker links, never duplicate", async () => {
  const DB = sqliteDb();
  for (const m of ["0004_agent.sql", "0006_mail_quota.sql", "0007_request_status.sql", "0011_job_alerts.sql", "0012_faster_search.sql"]) {
    DB.sql.exec(readFileSync(new URL("../migrations/" + m, import.meta.url), "utf8"));
  }
  const env = { DB, RESEND_API_KEY: "test-key", JOB_LINK_SECRET: "test-secret" };
  const oldFetch = globalThis.fetch;
  const emails = [];
  globalThis.fetch = async (url, init) => {
    assert.ok(String(url).startsWith("https://api.resend.com/"), "only mocked email is allowed");
    emails.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ id: "email-ok" }), { status: 200 });
  };
  const add = (id, role, region) => DB.sql.prepare(
    "INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(id, role, JSON.stringify({ project: "Drawer clip", region }), id.toLowerCase() + "@example.com", region, new Date().toISOString());
  try {
    const [far, regional, near, other, extra] = ["AAAA2222", "BBBB2222", "CCCC2222", "DDDD2222", "EEEE2222"].map((x) => "ER-MKR-" + x);
    add(far, "maker", "80331 DE");
    add(regional, "maker", "14467 DE");
    add(near, "maker", "10115 DE");
    add(other, "maker", "10115 US");
    const id = "ER-BUY-AAAA2222";
    add(id, "buyer", "10119 DE");
    const now = Date.now();
    const payload = { project: "Drawer clip", region: "10119 DE" };
    assert.deepEqual(await dispatchJobs(env, { id, payload, area: "10119 DE", contact: "buyer@example.com", now }), [near]);
    const link = "/maker?t=" + encodeURIComponent(await signMakerToken(env.JOB_LINK_SECRET, near));
    assert.ok(emails[0].text.includes(link));
    assert.ok(emails[0].html.includes(link));
    assert.ok(!JSON.stringify(emails).includes("buyer@example.com"));

    await advanceSearches(env, now + 2 * 60000, id);
    await advanceSearches(env, now + 7 * 60000, id);
    assert.deepEqual(emails.map((e) => e.to[0]), [near, regional, far].map((x) => x.toLowerCase() + "@example.com"));
    assert.equal(DB.sql.prepare("SELECT COUNT(*) AS n FROM job_offers WHERE request_id = ?").get(id).n, 3);

    const retryId = "ER-BUY-BBBB2222";
    add(retryId, "buyer", "10001");
    await dispatchJobs(env, { id: retryId, payload: { project: "Drawer clip" }, area: "10001 JP", contact: "buyer@example.com", now });
    add(extra, "maker", "10001 JP");
    emails.length = 0;
    assert.deepEqual((await retryUnsentSearch(env, retryId, [extra], now)).sent, [extra]);
    assert.equal((await retryUnsentSearch(env, retryId, [extra], now)).ok, false);
    await advanceSearches(env, now + 8 * 60000, retryId);
    assert.deepEqual(emails.map((e) => e.to[0]), [extra.toLowerCase() + "@example.com"]);
  } finally {
    globalThis.fetch = oldFetch;
  }
});
