import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { priceEstimate } from "../functions/_shared/estimate.js";
const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("the upload panel combines viewer, repair, one price and collapsed details", () => {
  const html = read("index.html"), app = read("app.js");
  const quote = html.slice(html.indexOf('<section class="section" id="quote">'), html.indexOf('<section class="section" id="stage">'));
  const order = ['id="viewerStage"', 'id="repairMeshBtn"', 'id="quoteChips"', 'id="printFactsInspector"', 'id="planBody"', '<details class="dfm-card hidden" id="dfmCard"'];
  let last = -1;
  for (const item of order) {
    const at = quote.indexOf(item);
    assert.ok(at > last, item);
    last = at;
  }
  assert.ok(quote.includes("Fix the mesh"));
  assert.ok(quote.includes("Download fixed file"));
  assert.ok(quote.includes("Copy for AI agent"));
  assert.ok(!quote.includes("quoteCadCheck"));
  assert.ok(!/Parallel Swarm|Day-1 Job Card|Pilot Quote/.test(quote + app));
  assert.ok(!app.includes("var MACHINES"));
  assert.ok(app.includes(">Request this part</a>"));
  assert.ok(html.includes('id="buyerCadCheck"'));
});

test("every upload plan uses the current price formula", () => {
  const app = read("app.js");
  const window = {};
  vm.runInNewContext(read("intake-file-check.js"), { window, TextDecoder, DataView, Uint8Array, ArrayBuffer, Map, Number, Math, Promise });
  const start = app.indexOf("  function buildPlan(a) {");
  const end = app.indexOf("  var currentDispatch = null;", start);
  const context = { window };
  vm.runInNewContext(app.slice(start, end) + "\nthis.buildPlan = buildPlan;", context);
  for (const grams of [0, 10.1, 51.34, 250]) {
    const expected = priceEstimate({ meshGrams: grams });
    const p = context.buildPlan({ ext: "stl", dims: [40, 30, 20], mesh: { grams } });
    assert.deepEqual(Array.from(p.cost), [expected.low, expected.high]);
    assert.deepEqual(Array.from(p.makerPayout), [expected.low, expected.high]);
  }
  const fallback = priceEstimate({});
  assert.deepEqual(Array.from(context.buildPlan({ ext: "step" }).cost), [fallback.low, fallback.high]);
});
