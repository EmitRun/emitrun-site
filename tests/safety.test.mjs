import test from "node:test";
import assert from "node:assert/strict";
import { checkSafety, checkPhotoSafety } from "../functions/_shared/safety.js";
import { PARTS } from "../functions/_shared/parts-catalog.js";
import { onRequest as intake } from "../functions/api/intake.js";
import { onRequest as agent } from "../functions/api/agent/request.js";
import { onRequest as mcp } from "../functions/mcp.js";
import { onRequest as photo } from "../functions/api/photo-match.js";
import { sqliteDb } from "./sqlite-helper.mjs";

const refused = [
  "power plug", "car seat buckle", "wall socket", "power cord", "light switch", "fuse holder",
  "gas valve", "gas regulator", "stove burner", "candle holder", "brake lever", "steering wheel",
  "seat belt buckle", "airbag cover", "crib slat", "baby gate", "pacifier", "teething ring",
  "medical inhaler", "climbing harness", "lifting hook", "pressure vessel", "firearm trigger",
  "weapon part", "spoon for hot food"
];
const allowed = ["dishwasher rack wheel", "cabinet knob", "remote control battery cover", "garden hose clip", "sink drain plug", "oven knob", "sink plug", "vacuum hose socket", "drawer plug clip", "light switch cover plate"];

const post = (path, body) => new Request("https://emitrun.com" + path, {
  method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body)
});
const noStorage = { get DB() { throw new Error("A refused request must not reach storage"); }, get FILES() { throw new Error("A refused request must not store files"); } };

test("safety check refuses unsafe parts and allows everyday parts", () => {
  for (const s of refused) assert.ok(checkSafety(s), "should refuse: " + s);
  for (const s of allowed) assert.equal(checkSafety(s), null, "should allow: " + s);
  for (const p of PARTS) assert.equal(checkSafety(p.title), null, "catalog part: " + p.title);
  assert.ok(checkPhotoSafety("unsafe, electrical connector"));
  assert.equal(checkPhotoSafety("unsafe, strange device"), null);
  assert.equal(checkPhotoSafety("Unsafe, keyboard, keycap"), null);
  assert.equal(checkPhotoSafety("keyboard, unsafe, keycap"), null);
  assert.ok(checkPhotoSafety("unsafe, mains plug"));
  assert.equal(checkPhotoSafety("dishwasher, rack wheel"), null);
});

test("request endpoints refuse unsafe parts before storage", async () => {
  const message = checkSafety("power plug").message;
  const intakeBody = { role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: true, data: { project: "power plug", region: "Example City", needed_within: "asap", fulfillment: "Local pickup" } };
  const r1 = await intake({ request: post("/api/intake", intakeBody), env: noStorage });
  assert.equal(r1.status, 422);
  assert.equal((await r1.json()).error, message);

  const form = new URLSearchParams({ role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: "true", project: "car seat buckle", region: "Example City", needed_within: "asap", fulfillment: "Local pickup" });
  const r2 = await intake({ request: new Request("https://emitrun.com/api/intake", { method: "POST", headers: { Accept: "text/html" }, body: form }), env: noStorage });
  assert.equal(r2.status, 422);
  assert.match(await r2.text(), /contact the manufacturer or a qualified repairer/);

  const args = { part_description: "power plug", area: "Example City" };
  const r3 = await agent({ request: post("/api/agent/request", args), env: noStorage });
  assert.equal(r3.status, 400);
  assert.equal((await r3.json()).error, message);

  const r4 = await mcp({ request: post("/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "request_part", arguments: args } }), env: noStorage });
  const m = await r4.json();
  assert.equal(m.result.isError, true);
  assert.ok(m.result.content[0].text.includes(message));

  const safe = await intake({ request: post("/api/intake", { ...intakeBody, data: { ...intakeBody.data, project: "cabinet knob" } }), env: { DB: sqliteDb({ fileColumns: true }) } });
  assert.equal(safe.status, 201);
});

test("photo matching returns a safety refusal without matches", async () => {
  let prompt = "";
  const quota = { prepare() { return { bind() { return { async first() { return { calls: 1 }; } }; } }; } };
  const env = { DB: quota, AI: { async run(model, input) {
    if (input.messages && input.messages[0] && !Array.isArray(input.messages[0])) {
      prompt = input.messages[0].content[0].text;
      return { choices: [{ message: { content: "unsafe, mains wall plug" } }] };
    }
    throw new Error("no embedding");
  } } };
  const fd = new FormData();
  fd.append("photo", new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" }), "photo.jpg");
  const r = await photo({ request: new Request("https://emitrun.com/api/photo-match", { method: "POST", body: fd }), env });
  const d = await r.json();
  assert.equal(r.status, 200, JSON.stringify(d));
  assert.match(prompt, /unsafe/);
  assert.equal(d.unsafe.title, "We can't make this one safely");
  assert.deepEqual(d.matches, []);
  assert.equal(d.request_url, undefined);
});
