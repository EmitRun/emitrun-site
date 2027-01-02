import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { onRequest, VOICE_LIMITS, WHISPER_MODEL } from "../functions/api/transcribe.js";

function wav(samples = 1600) {
  const b = new Uint8Array(44 + samples * 2);
  const v = new DataView(b.buffer);
  const tag = (o, s) => [...s].forEach((c, i) => { b[o + i] = c.charCodeAt(0); });
  tag(0, "RIFF"); v.setUint32(4, b.length - 8, true); tag(8, "WAVE");
  tag(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  tag(36, "data"); v.setUint32(40, samples * 2, true);
  return b;
}

function setup(text = "I broke the drawer clip") {
  const DB = sqliteDb();
  DB.sql.exec(readFileSync(new URL("../migrations/0009_photo_match.sql", import.meta.url), "utf8"));
  const queries = [];
  const prepare = DB.prepare.bind(DB);
  DB.prepare = (q) => { queries.push(q); return prepare(q); };
  const ai = [];
  const storage = new Proxy({}, { get() { throw new Error("persistent storage must not be used"); } });
  const env = {
    DB, FILES: storage, BUCKET: storage, R2: storage,
    AI: { async run(model, input) { ai.push({ model, audio: input.audio }); return { text }; } }
  };
  async function send({ audio = wav(), edit, token, ip = "203.0.113.9" } = {}) {
    const fd = new FormData();
    if (edit !== undefined) fd.set("text", edit);
    else fd.set("audio", new Blob([audio], { type: "audio/wav" }), "voice.wav");
    if (token) fd.set("cf-turnstile-response", token);
    const res = await onRequest({ request: new Request("https://emitrun.com/api/transcribe", {
      method: "POST", headers: { "CF-Connecting-IP": ip }, body: fd
    }), env });
    return { status: res.status, body: await res.json(), headers: res.headers };
  }
  return { DB, env, ai, queries, send };
}

test("voice: transcribes with Whisper, returns matches, and stores only counters", async () => {
  const t = setup();
  const audio = wav();
  const r = await t.send({ audio });
  assert.equal(r.status, 200);
  assert.equal(r.body.transcript, "I broke the drawer clip");
  assert.ok(r.body.matches.length > 0);
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  assert.equal(t.ai.length, 1);
  assert.equal(t.ai[0].model, WHISPER_MODEL);
  assert.deepEqual(Buffer.from(t.ai[0].audio, "base64"), Buffer.from(audio));

  const tables = t.DB.sql.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((x) => x.name);
  for (const name of tables) {
    const rows = t.DB.sql.prepare('SELECT * FROM "' + name + '"').all();
    if (name === "photo_match_daily" || name === "photo_match_visitor") {
      assert.equal(rows.length, 1);
      assert.equal(rows[0].calls, 1);
    } else if (name !== 'intake_r2_live') {
      assert.equal(rows.length, 0, name + " should remain empty");
    }
    assert.ok(!JSON.stringify(rows).includes("drawer clip"));
  }
  assert.ok(t.queries.every((q) => /photo_match_(daily|visitor)|snap_match_events/.test(q)));

  const edited = await t.send({ edit: "phone stand" });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.transcript, "phone stand");
  assert.equal(t.ai.length, 1, "editing text does not run AI again");
});

test("voice: enforces visitor cap, shared global AI cap, Turnstile and audio limits", async () => {
  const t = setup();
  for (let i = 0; i < VOICE_LIMITS.visitorDaily; i++) assert.equal((await t.send()).status, 200);
  assert.equal((await t.send()).status, 429);
  assert.equal(t.ai.length, 10);

  const day = new Date().toISOString().slice(0, 10);
  t.DB.sql.prepare("UPDATE photo_match_daily SET calls=300 WHERE day=?").run(day);
  assert.equal((await t.send({ ip: "203.0.113.10" })).status, 429);
  assert.equal(t.ai.length, 10);

  const u = setup();
  assert.equal((await u.send({ audio: wav(16000 * 30 + 10) })).status, 413);
  assert.equal((await u.send({ audio: new Uint8Array(100) })).status, 415);
  u.env.TURNSTILE_SITE_KEY = "site";
  u.env.TURNSTILE_SECRET_KEY = "secret";
  assert.equal((await u.send()).status, 403);
  assert.equal(u.ai.length, 0);
  assert.equal(u.DB.sql.prepare("SELECT COUNT(*) AS n FROM photo_match_daily").get().n, 0);

  const oldFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ success: true, action: "photo_match", hostname: "emitrun.com" }));
    assert.equal((await u.send({ token: "valid-test-token" })).status, 200);
  } finally { globalThis.fetch = oldFetch; }
});

test("voice: unsafe transcripts and unsafe edited text return no matches", async () => {
  const t = setup("I want to make a mains power plug");
  const r = await t.send();
  assert.equal(r.status, 422);
  assert.equal(r.body.code, "unsafe_part");
  assert.equal(r.body.matches, undefined);
  assert.equal(r.body.transcript, undefined);

  const edited = await t.send({ edit: "mains power plug" });
  assert.equal(edited.status, 422);
  assert.equal(edited.body.matches, undefined);

  t.env.AI.run = async () => { throw new Error("model failed"); };
  assert.equal((await t.send()).status, 503);
});
