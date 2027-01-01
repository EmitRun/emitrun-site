import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { PRINTERS, printerCard } from "../functions/_shared/printers.js";

const printers = PRINTERS.map((p) => printerCard(p));
const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");

function load() {
  const window = {};
  vm.runInNewContext(read("dispatch-estimate.js"), { window, globalThis: window });
  vm.runInNewContext(read("print-facts.js"), { window, globalThis: window });
  return window;
}

test("print time uses the pricing gram rate and a short hour-minute label", () => {
  const api = load().EmitRunDispatch;
  assert.equal(api.formatPrintTime(3.5), "~3 h 30 m");
  assert.equal(api.formatPrintTime(2), "~2 h");
  assert.equal(api.formatPrintTime(0.4), "~24 m");
  const hours = Math.round((124.45 / api.profile.grams_per_hour) * 1000) / 1000;
  assert.equal(hours, 5.796);
  assert.equal(api.formatPrintTime(hours), "~5 h 48 m");
});

test("print facts match the v0.1 estimate fields for this file", () => {
  const api = load().EmitRunDispatch;
  const input = {
    file: { name: "bear.stl", ext: "stl", size: 100, dims: [82, 94, 160], triangles: 11616, volumeCm3: 80, parts: 1 },
    plan: { process: "FDM 3D Print", parts: 1, grams: 124.45, cost: [15, 24], supportsLikely: true },
    mesh: { watertight: false, size_mm: [82, 94, 160] },
    dfm: { overhangPct: 22, openEdges: 30 },
    printers,
    breakdown: { machine_time: { hours: 5.796 } }
  };
  const payload = api.build(input);
  const facts = payload.print_facts;
  assert.equal(payload.protocol, "emitrun.dispatch.v0.1-draft");
  assert.equal(payload.price_label, "Estimate, not a quote");
  assert.equal(facts.label, "Estimate, not a quote");
  assert.equal(facts.print_time_hours, payload.plan.breakdown.machine_time.hours);
  assert.equal(facts.print_time_text, "~5 h 48 m");
  assert.equal(facts.parts, payload.source.parts);
  assert.equal(facts.layer_height_mm, payload.print_profile.layer_height_mm);
  assert.equal(facts.nozzle_mm, payload.print_profile.nozzle_mm);
  assert.equal(facts.material, payload.material.material);
  assert.equal(facts.grams, payload.source.estimated_grams);
  assert.equal(facts.supports, payload.printability.supports_likely);
  assert.equal(facts.supports_text, "Supports yes");
  assert.equal(facts.printer_fit_text, "Fits Bambu P1S + 50 more");
  assert.equal(payload.plan.printer_fit.fdm.fits_count, 51);
});

test("repair can change weight, supports, and print time together", () => {
  const api = load().EmitRunDispatch;
  const before = api.printFacts({
    file: { dims: [82, 94, 160], parts: 1 },
    plan: { process: "FDM 3D Print", parts: 1, grams: 123.6 },
    dfm: { overhangPct: 20 },
    printers,
    breakdown: { machine_time: { hours: Math.round((123.6 / api.profile.grams_per_hour) * 1000) / 1000 } }
  });
  const after = api.printFacts({
    file: { dims: [82, 94, 160], parts: 1 },
    plan: { process: "FDM 3D Print", parts: 1, grams: 124.45 },
    dfm: { overhangPct: 20 },
    printers,
    breakdown: { machine_time: { hours: 5.796 } }
  });
  assert.equal(before.grams, 124);
  assert.equal(after.grams, 124);
  assert.notEqual(before.print_time_hours, after.print_time_hours);
  assert.equal(after.supports_text, "Supports yes");
});

test("the strip markup uses original line icons and stays on the card and inspector", () => {
  const home = read("index.html");
  const app = read("app.js");
  const css = read("print-facts.css");
  const facts = load().EmitRunPrintFacts;
  const html = facts.html({
    print_time_text: "~3 h 30 m",
    parts_text: "1 part",
    layer_height_text: "0.2 mm",
    nozzle_text: "0.4 mm",
    material: "PLA",
    grams_text: "51 g",
    supports_text: "Supports yes",
    printer_fit_text: "Fits Bambu P1S + 50 more"
  });
  assert.match(home, /id="printFactsInspector"/);
  assert.match(home, /print-facts\.css/);
  assert.match(home, /print-facts\.js/);
  assert.match(app, /printFactsInspector/);
  assert.match(app, /EmitRunPrintFacts/);
  assert.match(html, /Estimate, not a quote/);
  assert.match(html, /~3 h 30 m/);
  assert.match(html, /Fits Bambu P1S \+ 50 more/);
  assert.match(html, /<svg /);
  assert.doesNotMatch(html, /printables/i);
  assert.equal((html.match(/class="print-fact"/g) || []).length, 8);
  assert.match(css, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css, /data-theme="light"/);
  assert.match(css, /#quote #planCard \.print-facts\{display:none\}/);
});
