import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { PARTS, isCommercialOk } from "../functions/_shared/parts-catalog.js";
import { isAllowedModelUrl, searchPartsResult } from "../functions/_shared/agent.js";
import { onRequest as requestApi } from "../functions/api/agent/request.js";
import { onRequest as statusApi } from "../functions/api/agent/request/[reference].js";
import { onRequest as mcp } from "../functions/mcp.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
function db({ status = false } = {}) {
  const d = sqliteDb();
  d.sql.exec(read("migrations/0004_agent.sql"));
  if (status) d.sql.exec(read("migrations/0007_request_status.sql"));
  return d;
}
const post = (body) => new Request("https://emitrun.com/api/agent/request", { method: "POST", headers: { "content-type": "application/json", "CF-Connecting-IP": "203.0.113.77" }, body: JSON.stringify(body) });
const base = { part_description: "TEST - ignore: broken dishwasher rack wheel", area: "Example City", contact: "secret-contact@example.com" };

// 1. commercial_ok mapping
for (const l of ["CC0", "CC BY", "CC BY-SA", "GNU General Public License v2.0", "CC BY 4.0"]) assert.equal(isCommercialOk(l), true, l);
for (const l of ["CC BY-NC", "CC BY-NC-SA", "CC BY-NC-ND", "CC BY-ND", "Standard Digital File License", "", null, "Unknown"]) assert.equal(isCommercialOk(l), false, String(l));
for (const p of PARTS) {
  let seenNonCommercial = false;
  for (const m of p.models) {
    assert.equal(typeof m.commercial_ok, "boolean", p.slug);
    if (!m.commercial_ok) seenNonCommercial = true;
    else assert.ok(!seenNonCommercial, p.slug + " commercial_ok models first");
  }
}
assert.ok(searchPartsResult("bosch dishwasher rack wheel").matches[0].models[0].commercial_ok);
for (const p of PARTS) for (const m of p.models) {
  const html = read("parts/" + p.slug + ".html");
  if (!m.commercial_ok && p.licence === "home-print-only") assert.ok(html.includes("CC BY-NC-ND 4.0 (home printing only)") || p.brand === "Miele", p.slug + " label");
    else if (!m.commercial_ok) assert.ok(html.includes(m.license + " (personal use only)"), p.slug + " label");
}

// 2. model_url validation
for (const u of ["https://www.printables.com/model/174190-top-rack-wheel-and-clip-for-bosch-dishwasher", "https://printables.com/model/123", "https://www.thingiverse.com/thing:12345"]) assert.ok(isAllowedModelUrl(u), u);
for (const u of ["http://www.printables.com/model/123", "https://evil.example/printables.com/model/1", "https://www.printables.com/search/models?q=x", "https://www.thingiverse.com/thing:abc", "javascript:alert(1)", "https://www.printables.com.evil.example/model/1"]) assert.ok(!isAllowedModelUrl(u), u);

let d = db();
let res = await requestApi({ request: post({ ...base, model_url: "https://example.com/model/1" }), env: { DB: d } });
assert.equal(res.status, 400);
res = await requestApi({ request: post({ ...base, quantity: 11 }), env: { DB: d } });
assert.equal(res.status, 400);
res = await requestApi({ request: post({ ...base, measurements_mm: "x".repeat(121) }), env: { DB: d } });
assert.equal(res.status, 400);

// NC model: stored fit details, license note, status_url, next steps
const nc = "https://www.printables.com/model/509143-bosch-dishwasher-wheel";
res = await requestApi({ request: post({ ...base, model_url: nc, measurements_mm: "outer diameter 38, bore 8", photo_description: "Cracked wheel with a broken clip.", quantity: 2, needed_by: "this week", model_number: "SMS123" }), env: { DB: d } });
assert.equal(res.status, 201);
let body = await res.json();
assert.match(body.reference, /^ER-AGT-/);
assert.equal(body.status_url, "https://emitrun.com/api/agent/request/" + body.reference);
assert.ok(Array.isArray(body.next_steps) && body.next_steps.join(" ").includes("Nothing is charged online"));
assert.match(body.model_license_note, /personal-use only/);
let saved = d.rows[0].payload;
assert.equal(saved.model_url, nc);
assert.equal(saved.measurements_mm, "outer diameter 38, bore 8");
assert.equal(saved.quantity, 2);
assert.equal(saved.model_commercial_ok, false);

// CC0 model: no license note
d = db();
res = await requestApi({ request: post({ ...base, model_url: "https://www.printables.com/model/174190-top-rack-wheel-and-clip-for-bosch-dishwasher" }), env: { DB: d } });
body = await res.json();
assert.equal(res.status, 201);
assert.equal(body.model_license_note, undefined);
const ref = body.reference;

// 3. status: default received without migration 0007, hides contact and payload
const get = (r, dd) => statusApi({ request: new Request("https://emitrun.com/api/agent/request/" + r), env: { DB: dd }, params: { reference: r } });
res = await get(ref, d);
assert.equal(res.status, 200);
let text = await res.text();
body = JSON.parse(text);
assert.equal(body.status, "received");
assert.equal(body.reference, ref);
assert.ok(!text.includes("secret-contact") && !text.includes("Example City") && !text.includes("TEST"), "no contact or payload");
assert.deepEqual(Object.keys(body).sort(), ["handover", "next_steps", "ok", "payment", "pickup", "pilot", "reference", "status", "updated_at"]);
assert.equal((await get("ER-AGT-ZZZZZZZZ", d)).status, 404);
assert.equal((await get("bad", d)).status, 400);

// with 0007 applied and a manual status
d.sql.exec(read("migrations/0007_request_status.sql"));
d.sql.prepare("INSERT INTO request_status (reference, status, updated_at) VALUES (?, ?, ?)").run(ref, "quoted", "2026-12-30T12:00:00.000Z");
body = await (await get(ref.toLowerCase(), d)).json();
assert.equal(body.status, "quoted");
assert.equal(body.updated_at, "2026-12-30T12:00:00.000Z");

// 4. MCP lists and serves check_request_status
const rpc = (msg, dd) => mcp({ request: new Request("https://emitrun.com/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(msg) }), env: { DB: dd } });
body = await (await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, d)).json();
assert.ok(body.result.tools.some((t) => t.name === "check_request_status"));
body = await (await rpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "check_request_status", arguments: { reference: ref } } }, d)).json();
assert.equal(body.result.structuredContent.status, "quoted");
assert.ok(!JSON.stringify(body).includes("secret-contact"));

assert.ok(read("llms.txt").includes("## How an AI assistant can get a part made via EmitRun"));
assert.ok(read("llms.txt").includes("let your AI agent dispatch it"));
console.log("Agent-flow tests passed: license flags, model_url checks, fit details, status endpoint, MCP status tool.");
