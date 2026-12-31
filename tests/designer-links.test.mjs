import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import { onRequest as printPage } from "../functions/print.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const get = (q) => printPage({ request: new Request("https://emitrun.com/print" + q), env: {} });
const catalog = "https://www.printables.com/model/174190-top-rack-wheel-and-clip-for-bosch-dishwasher";

// /print URL validation
let res = await get("?model=" + encodeURIComponent(catalog));
assert.equal(res.status, 200);
let html = await res.text();
assert.match(html, /Get this model printed nearby/);
assert.match(html, /Top Rack Wheel and Clip for Bosch Dishwasher/);
assert.match(html, /CC0/);
assert.match(html, /Free to use/);
assert.match(html, /rel="nofollow noopener noreferrer"/);
assert.match(html, /<meta name="robots" content="noindex, follow"/);
assert.match(html, /value="Print of Top Rack Wheel and Clip for Bosch Dishwasher"/);
assert.equal(res.headers.get("x-robots-tag"), "noindex, follow");

res = await get("?model=" + encodeURIComponent("https://www.printables.com/model/509143-bosch-dishwasher-wheel"));
assert.match(await res.text(), /Personal use only/);
res = await get("?model=" + encodeURIComponent("https://www.thingiverse.com/thing:123456"));
html = await res.text();
assert.equal(res.status, 200);
assert.match(html, /License not checked yet/);

for (const bad of ["", "?model=", "?model=http%3A%2F%2Fwww.printables.com%2Fmodel%2F1", "?model=https%3A%2F%2Fexample.com%2Fmodel%2F1", "?model=javascript%3Aalert(1)", "?model=https%3A%2F%2Fwww.printables.com%2Fsearch%2Fmodels%3Fq%3Dx"]) {
  res = await get(bad);
  assert.equal(res.status, 400, bad);
  html = await res.text();
  assert.match(html, /can(&#39;|')t use this link|cannot use this link|can.t use this link/, bad);
  assert.match(html, /noindex/, bad);
}

// no-JS POST fallback saves through the agent flow with channel print_link
const db = sqliteDb();
db.sql.exec(read("migrations/0004_agent.sql"));
const form = new URLSearchParams({ model_url: catalog, part_description: "Print of test", area: "Example City", contact: "", quantity: "2", measurements_mm: "bore 8", channel: "print_link" });
res = await printPage({ request: new Request("https://emitrun.com/print", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form.toString() }), env: { DB: db } });
assert.equal(res.status, 200);
html = await res.text();
assert.match(html, /ER-AGT-[A-Z0-9]{8}/);
assert.match(html, /\/api\/agent\/request\/ER-AGT-/);
assert.equal(db.rows[0].payload.channel, "print_link");
assert.equal(db.rows[0].payload.model_url, catalog);
form.set("model_url", "https://example.com/x");
res = await printPage({ request: new Request("https://emitrun.com/print", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form.toString() }), env: { DB: db } });
assert.equal(res.status, 400);
assert.equal(db.rows.length, 1);

// designers page, sitemap, badge, front page phrase
assert.ok(existsSync(new URL("../designers.html", import.meta.url)));
assert.ok(read("sitemap.xml").includes("<loc>https://emitrun.com/designers</loc>"));
assert.ok(!read("sitemap.xml").replace(/\/printers(?:\.json)?<\/loc>/g, "<\/loc>").includes("/print"));
assert.ok(existsSync(new URL("../assets/print-nearby-badge.svg", import.meta.url)));
assert.match(read("assets/print-nearby-badge.svg"), /Print nearby · EmitRun/);
const designers = read("designers.html");
assert.ok(designers.includes("Print this nearby: https://emitrun.com/print?model="));
assert.ok(designers.includes("nothing is paid today"));
assert.ok(designers.includes("hello@emitrun.com"));
assert.ok(!/noindex/.test(designers));
assert.ok(read("parts/index.html").includes('href="/designers"'));
assert.ok(!read("index.html").includes("/designers"), "front page unchanged");
assert.match(read("index.html"), /<meta name="description" content="[^"]*let your AI agent dispatch it/);
assert.ok(read("llms.txt").includes("https://emitrun.com/print?model="));
console.log("Designer-links tests passed: /print validation, license labels, no-JS fallback, /designers, sitemap, badge.");
