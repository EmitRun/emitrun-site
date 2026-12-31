import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { onRequest as intake } from "../functions/api/intake.js";
import { onRequestPost as earlySearch } from "../functions/api/early-search.js";
import { onRequestGet as geoGet } from "../functions/api/geo.js";
import { onRequestGet as makerPage } from "../functions/maker.js";
import { onRequest as makerState } from "../functions/api/maker-state.js";
import { onRequestGet as claimGet, onRequestPost as claimPost } from "../functions/jobs/claim.js";
import { onRequest as jobStatus } from "../functions/api/job-status.js";
import {
  areasMatchAtStep, setMakerOnline, advanceSearches, signMakerToken, JOB_LIMITS
} from "../functions/_shared/jobs.js";
import { encryptPushPayload, buildVapidAuth, b64uEncode } from "../functions/_shared/webpush.js";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const SECRET = "test-secret-not-real";

// Generate a real ephemeral P-256 VAPID keypair + subscriber ECDH keypair for testing RFC 8291/8292.
const vapidKP = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const VAPID_PRIV = JSON.stringify(await crypto.subtle.exportKey("jwk", vapidKP.privateKey));
const VAPID_PUB = b64uEncode(new Uint8Array(await crypto.subtle.exportKey("raw", vapidKP.publicKey)));

const subKP = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
const SUB_P256DH = b64uEncode(new Uint8Array(await crypto.subtle.exportKey("raw", subKP.publicKey)));
const SUB_AUTH = b64uEncode(crypto.getRandomValues(new Uint8Array(16)));

function fresh() {
  const DB = sqliteDb();
  for (const m of ["0004_agent.sql", "0006_mail_quota.sql", "0007_request_status.sql", "0011_job_alerts.sql", "0012_faster_search.sql"]) {
    DB.sql.exec(read("migrations/" + m));
  }
  return { DB, RESEND_API_KEY: "test-key", JOB_LINK_SECRET: SECRET, VAPID_PRIVATE_KEY: VAPID_PRIV, VAPID_PUBLIC_KEY: VAPID_PUB };
}

let emailCalls = [];
let pushCalls = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://api.resend.com/")) {
    emailCalls.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ id: "email-ok" }), { status: 200 });
  }
  if (u.startsWith("https://push.example/")) {
    pushCalls.push({ url: u, headers: init.headers, bytes: init.body ? init.body.byteLength : 0 });
    return new Response("", { status: 201 });
  }
  throw new Error("unexpected fetch " + u);
};

let mseq = 0;
function addMaker(env, region, contact, { online = false, onlineAt = Date.now(), push = false } = {}) {
  const id = "ER-MKR-" + String(++mseq).padStart(4, "B") + "BBBB".slice(0, 4);
  env.DB.sql.prepare("INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?, 'maker', '{}', ?, ?, ?)")
    .run(id, contact || "maker" + mseq + "@example.com", region, new Date(Date.UTC(2026, 0, 1, 0, mseq)).toISOString());
  if (online) {
    const until = new Date(onlineAt + JOB_LIMITS.onlineHours * 3600000).toISOString();
    env.DB.sql.prepare("INSERT INTO maker_presence (maker_id, online_until, updated_at) VALUES (?, ?, ?)").run(id, until, new Date(onlineAt).toISOString());
  }
  if (push) {
    env.DB.sql.prepare("INSERT INTO maker_push_subs (maker_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(id, "https://push.example/sub/" + id, SUB_P256DH, SUB_AUTH, new Date().toISOString());
  }
  return id;
}

async function postJson(handler, env, url, body) {
  const pending = [];
  const res = await handler({
    request: new Request(url, { method: "POST", headers: { "content-type": "application/json", "CF-Connecting-IP": "203.0.113.9" }, body: JSON.stringify(body) }),
    env, waitUntil: (p) => pending.push(p)
  });
  const json = await res.json();
  await Promise.all(pending);
  return { status: res.status, json };
}

test("webpush encryption and VAPID JWT signing produce valid RFC 8291/8292 outputs", async () => {
  const encBody = await encryptPushPayload(JSON.stringify({ title: "New job", body: "about $8-12" }), SUB_P256DH, SUB_AUTH);
  assert.ok(encBody instanceof Uint8Array && encBody.length > 86, "header(86B) + ciphertext");
  assert.equal(encBody[20], 65, "uncompressed P-256 public key length");
  const auth = await buildVapidAuth("https://push.example/sub/1", VAPID_PRIV, VAPID_PUB);
  assert.match(auth, /^vapid t=[A-Za-z0-9_-]+.[A-Za-z0-9_-]+.[A-Za-z0-9_-]+, k=/);
});

test("push targeting: online makers only, expired online treated as offline", async () => {
  const env = fresh();
  const onlineM = addMaker(env, "10115 DE", "on@example.com", { online: true, push: true });
  const offlineM = addMaker(env, "10116 DE", "off@example.com", { online: false, push: true });
  const expiredM = addMaker(env, "10117 DE", "exp@example.com", { online: true, onlineAt: Date.now() - 9 * 3600000, push: true });

  emailCalls = []; pushCalls = [];
  const r = await postJson(intake, env, "https://emitrun.com/api/intake", {
    role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: true,
    data: { project: "Broken drawer clip", needed_within: "24h", region: "10119 DE" }
  });
  assert.equal(r.status, 201);
  assert.equal(pushCalls.length, 1, "only the currently online maker gets pushed");
  assert.ok(pushCalls[0].url.endsWith("/" + onlineM));
  assert.ok(!pushCalls.some((c) => c.url.endsWith("/" + offlineM) || c.url.endsWith("/" + expiredM)));
  assert.equal(emailCalls.filter((e) => /^New job near you/.test(e.subject)).length, 0, "pushed online maker needs no fallback email");
});

test("widening steps: 1 (prefix online) -> 2 (wider region online) -> 3 (whole country incl. offline email), no double pings", async () => {
  assert.equal(areasMatchAtStep("10115 DE", "10119 DE", 1), true);
  assert.equal(areasMatchAtStep("10115 DE", "14467 DE", 1), false);
  assert.equal(areasMatchAtStep("10115 DE", "14467 DE", 2), true);
  assert.equal(areasMatchAtStep("10115 DE", "80331 DE", 2), false);
  assert.equal(areasMatchAtStep("10115 DE", "80331 DE", 3), true);
  assert.equal(areasMatchAtStep("10115 DE", "10001 US", 3), false);

  const env = fresh();
  const m1 = addMaker(env, "10115 DE", "step1@example.com", { online: true, push: true });
  const m2 = addMaker(env, "14467 DE", "step2@example.com", { online: true, push: true });
  const m3 = addMaker(env, "80331 DE", "step3@example.com", { online: false, push: true }); // offline: email only at step 3!
  const mOther = addMaker(env, "10001 US", "us@example.com", { online: true, push: true });

  emailCalls = []; pushCalls = [];
  const r = await postJson(intake, env, "https://emitrun.com/api/intake", {
    role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: true,
    data: { project: "Broken knob", needed_within: "asap", region: "10119 DE" }
  });
  const id = r.json.id;
  // Step 1: only m1 pushed
  assert.deepEqual(pushCalls.map((c) => c.url), ["https://push.example/sub/" + m1]);
  assert.equal(emailCalls.filter((e) => /^New job near you/.test(e.subject)).length, 0);

  // Advance +3 min -> Step 2: m2 pushed, m1 NOT double-pinged, m3 still not pinged
  emailCalls = []; pushCalls = [];
  const adv2 = await advanceSearches(env, Date.now() + 3 * 60000);
  assert.equal(adv2.stepped, 1);
  assert.deepEqual(pushCalls.map((c) => c.url), ["https://push.example/sub/" + m2]);
  assert.equal(emailCalls.filter((e) => /^New job near you/.test(e.subject)).length, 0);

  // Check live status reports stage 2
  const stUrl = new URL("https://emitrun.com" + r.json.status_url);
  const stRes = await jobStatus({ request: new Request("https://emitrun.com/api/job-status" + stUrl.search), env });
  assert.equal((await stRes.json()).search_stage, 2);

  // Advance +9 min -> Step 3: m3 (offline, whole country) gets EMAIL ONLY (never push), mOther (US) excluded, m1 & m2 not double-pinged
  emailCalls = []; pushCalls = [];
  const adv3 = await advanceSearches(env, Date.now() + 9 * 60000);
  assert.equal(adv3.stepped, 1);
  assert.equal(pushCalls.length, 0, "offline maker must never receive push");
  const jobEmails = emailCalls.filter((e) => /^New job near you/.test(e.subject));
  assert.deepEqual(jobEmails.map((e) => e.to[0]), ["step3@example.com"]);
  assert.ok(!jobEmails.some((e) => e.to[0] === "us@example.com"));

  // Exactly 3 distinct job_offers rows (m1, m2, m3), zero duplicates
  const offers = env.DB.sql.prepare("SELECT maker_id FROM job_offers WHERE request_id = ? ORDER BY maker_id").all(id).map((x) => x.maker_id);
  assert.deepEqual(offers, [m1, m2, m3].sort());
  assert.ok(!offers.includes(mOther));
});

test("early start: unsafe blocked, contact never exposed before submit+claim, and cancel on abandon", async () => {
  const env = fresh();
  const m1 = addMaker(env, "20115 DE", "early-maker@example.com", { online: true, push: false });

  // /api/geo returns approximate area from request.cf
  const geoReq = new Request("https://emitrun.com/api/geo");
  Object.defineProperty(geoReq, "cf", { value: { postalCode: "20119", country: "DE" } });
  const geoJson = await (await geoGet({ request: geoReq })).json();
  assert.equal(geoJson.area, "20119 DE");

  // Unsafe part blocked from early search
  emailCalls = [];
  const unsafe = await postJson(earlySearch, env, "https://emitrun.com/api/early-search", {
    project: "Mains power plug", region: "20119 DE"
  });
  assert.equal(unsafe.status, 422);
  assert.equal(emailCalls.length, 0);

  // Safe part starts early search immediately
  const es = await postJson(earlySearch, env, "https://emitrun.com/api/early-search", {
    project: "Drawer clip", chosen_part: "drawer-shelf-clip", region: "20119 DE"
  });
  assert.equal(es.status, 201);
  assert.ok(es.json.draft_id && es.json.draft_token);
  const jobMail = emailCalls.find((e) => /^New job near you/.test(e.subject));
  assert.ok(jobMail, "online maker emailed as fallback when no push sub");
  const claimTok = decodeURIComponent(/\/jobs\/claim\?t=([^\s"]+)/.exec(jobMail.text)[1]);

  // Maker claims BEFORE buyer submits -> reserved, NO buyer contact exposed or emailed!
  emailCalls = [];
  const cRes = await claimPost({
    request: new Request("https://emitrun.com/jobs/claim", { method: "POST", body: new URLSearchParams({ t: claimTok }) }),
    env
  });
  const cHtml = await cRes.text();
  assert.match(cHtml, /Job reserved/);
  assert.ok(!cHtml.includes("Buyer contact:"), "contact must not be shown before buyer submits");
  assert.equal(emailCalls.length, 0, "no claim emails before buyer submits");

  // Buyer now submits final step with draft_id + draft_token -> NOW winning maker gets buyer contact email + buyer gets email!
  emailCalls = [];
  const fin = await postJson(intake, env, "https://emitrun.com/api/intake", {
    role: "buyer", contact: "finalbuyer@example.com", pilot_terms_accepted: true,
    data: { project: "Drawer clip", needed_within: "asap", region: "20119 DE", draft_id: es.json.draft_id, draft_token: es.json.draft_token }
  });
  assert.equal(fin.status, 201);
  assert.equal(fin.json.id, es.json.draft_id, "finalizes same request id");
  assert.ok(emailCalls.some((e) => e.to[0] === "early-maker@example.com" && e.text.includes("finalbuyer@example.com")), "maker receives buyer contact after submit+claim");
  assert.ok(emailCalls.some((e) => e.to[0] === "finalbuyer@example.com" && /nearby maker took/.test(e.subject)), "buyer receives claimed email");

  // Abandoned draft (> 10 min without submit) is auto-cancelled and maker sees "No longer needed"
  emailCalls = [];
  const es2 = await postJson(earlySearch, env, "https://emitrun.com/api/early-search", {
    project: "Battery cover", region: "20119 DE"
  });
  const jobMail2 = emailCalls.find((e) => /^New job near you/.test(e.subject));
  const claimTok2 = decodeURIComponent(/\/jobs\/claim\?t=([^\s"]+)/.exec(jobMail2.text)[1]);
  const advCancel = await advanceSearches(env, Date.now() + 11 * 60000);
  assert.equal(advCancel.cancelled, 1);
  const cancelledRes = await claimGet({ request: new Request("https://emitrun.com/jobs/claim?t=" + encodeURIComponent(claimTok2)), env });
  assert.match(await cancelledRes.text(), /No longer needed/);
  assert.ok(m1);
});

test("maker page & state API: online switch, push subscribe/unsubscribe, invalid token rejected", async () => {
  const env = fresh();
  const m = addMaker(env, "30115 DE", "mstate@example.com");
  const tok = await signMakerToken(SECRET, m);

  const pRes = await makerPage({ request: new Request("https://emitrun.com/maker?t=" + encodeURIComponent(tok)), env });
  assert.equal(pRes.status, 200);
  const html = await pRes.text();
  assert.ok(html.includes("data-theme-toggle") && html.includes("manifest.webmanifest"));

  const badRes = await makerState({ request: new Request("https://emitrun.com/api/maker-state?t=bad"), env });
  assert.equal(badRes.status, 401);

  const onRes = await postJson(makerState, env, "https://emitrun.com/api/maker-state", { t: tok, action: "online", online: true });
  assert.equal(onRes.status, 200);
  assert.equal(onRes.json.online, true);
  assert.ok(onRes.json.online_until);

  const subRes = await postJson(makerState, env, "https://emitrun.com/api/maker-state", {
    t: tok, action: "subscribe", subscription: { endpoint: "https://push.example/sub/test", keys: { p256dh: SUB_P256DH, auth: SUB_AUTH } }
  });
  assert.equal(subRes.status, 200);
  assert.equal(subRes.json.push_enabled, true);

  const unsubRes = await postJson(makerState, env, "https://emitrun.com/api/maker-state", {
    t: tok, action: "unsubscribe", endpoint: "https://push.example/sub/test"
  });
  assert.equal(unsubRes.status, 200);
  assert.equal(unsubRes.json.push_enabled, false);
});
