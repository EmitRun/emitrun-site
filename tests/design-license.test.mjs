import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { onRequest } from "../functions/api/intake.js";
import { sqliteDb } from "./sqlite-helper.mjs";

const buyer = (extra = {}) => ({
  role: "buyer",
  contact: "buyer@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "Bracket",
    region: "Berlin 10115",
    needed_within: "24h",
    fulfillment: "Local pickup",
    file_details: "https://www.printables.com/model/123-example",
    ...extra
  }
});

async function post(body) {
  const env = { DB: sqliteDb() };
  const res = await onRequest({
    request: new Request("https://emitrun.com/api/intake", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    }),
    env
  });
  return { status: res.status, json: await res.json(), env };
}

test("downloaded designs require an allowed licence on the server", async () => {
  const missing = await post(buyer());
  assert.equal(missing.status, 400);
  assert.match(missing.json.error, /design licence/i);

  for (const license of ["cc-by-nc", "CC BY-NC", "unsure"]) {
    const rejected = await post(buyer({ design_license: license }));
    assert.equal(rejected.status, 400, license);
    assert.match(rejected.json.error, /CC BY-NC and unsure/i);
  }

  for (const license of ["own", "cc0", "cc-by", "cc-by-sa", "permission"]) {
    const ok = await post(buyer({ design_license: license }));
    assert.equal(ok.status, 201, license + " " + JSON.stringify(ok.json));
    const payload = JSON.parse(ok.env.DB.rows[0].payload_json);
    assert.equal(payload.design_license, license);
  }
});

test("photo-only requests do not require a design licence", async () => {
  const r = await post({
    role: "buyer",
    contact: "buyer@example.com",
    pilot_terms_accepted: true,
    data: {
      region: "Berlin 10115",
      needed_within: "24h",
      fulfillment: "Local pickup",
      photo: { name: "knob.jpg", type: "image/jpeg", size_bytes: 8000, width: 640, height: 480 }
    }
  });
  assert.equal(r.status, 201, JSON.stringify(r.json));
});

test("buyer form rejects CC BY-NC and unsure in the browser", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(html, /name="design_license"/);
  assert.match(html, /value="own"/);
  assert.match(html, /value="cc0"/);
  assert.match(html, /value="cc-by"/);
  assert.match(html, /value="cc-by-sa"/);
  assert.match(html, /value="permission"/);
  assert.match(html, /value="cc-by-nc"/);
  assert.match(html, /value="unsure"/);
  assert.match(js, /cc-by-nc/);
  assert.match(js, /unsure/);
});
