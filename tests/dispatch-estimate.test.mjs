import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { PRINTERS, printerCard, printerSlug } from "../functions/_shared/printers.js";
import { estimateForAgent } from "../functions/_shared/agent.js";

const printers = PRINTERS.map((p) => printerCard(p));

function api() {
  const window = {};
  vm.runInNewContext(readFileSync(new URL("../dispatch-estimate.js", import.meta.url), "utf8"), { window, globalThis: window });
  return window.EmitRunDispatch;
}

test("catalog slugs are unique and K1 is not listed twice as K1C", () => {
  const labels = printers.map((p) => p.label);
  assert.equal(new Set(labels).size, labels.length);
  assert.equal(printers.find((p) => p.id === "creality-k1").label, "Creality K1");
  assert.equal(printerSlug(PRINTERS.find((p) => p.id === "creality-k1c")), "creality_k1c");
  assert.equal(new Set(printers.map((p) => p.slug)).size, printers.length);
});

test("v0.1 dispatch filters fit by process and keeps unknown fees null", () => {
  const dispatch = api();
  const payload = dispatch.build({
    file: { name: "box.stl", ext: "stl", size: 100, dims: [40, 30, 20], triangles: 12, volumeCm3: 24 },
    plan: { process: "FDM 3D Print", parts: 1, grams: 10.08, cost: [8, 13] },
    mesh: { watertight: true, size_mm: [40, 30, 20] },
    dfm: { overhangPct: 4, openEdges: 0 },
    printers,
    sha256: "abc",
    repaired: true
  });
  assert.equal(payload.protocol, "emitrun.dispatch.v0.1-draft");
  assert.equal(payload.stage, "early_access_pilot");
  assert.equal(payload.price_type, "estimate");
  assert.equal(payload.status_label, "Early access pilot");
  assert.equal(payload.price_label, "Estimate, not a quote");
  assert.equal(payload.source.size_mm.x, 40);
  assert.equal(payload.source.size_mm.y, 30);
  assert.equal(payload.source.size_mm.z, 20);
  assert.equal(payload.source.estimated_grams, 10);
  assert.equal(payload.source.sha256, "abc");
  assert.equal(payload.estimate_method, "heuristic");
  assert.equal(payload.print_profile.infill_pct, 15);
  assert.equal(payload.print_profile.infill_pattern, "gyroid");
  assert.equal(payload.print_profile.walls, 2);
  assert.equal(payload.print_profile.layer_height_mm, 0.2);
  assert.equal(payload.print_facts.layer_height_mm, 0.2);
  assert.equal(payload.print_facts.nozzle_mm, 0.4);
  assert.equal(payload.print_facts.material, "PLA");
  assert.equal(payload.print_facts.grams, payload.source.estimated_grams);
  assert.equal(payload.print_facts.label, "Estimate, not a quote");
  assert.equal(payload.material.infill_pct, 15);
  assert.equal(payload.material.layer_height_mm, 0.2);
  assert.equal(payload.material.material, "PLA");
  assert.equal(payload.material.color, null);
  assert.equal(payload.plan.platform_fee_pct, null);
  assert.equal(payload.plan.platform_fee_status, "not_set");
  assert.equal(payload.plan.shipping_estimate_usd, null);
  assert.equal(payload.plan.estimated_maker_payout_usd[0], 8);
  assert.equal(payload.plan.estimated_maker_payout_usd[1], 13);
  assert.match(payload.note, /Estimate, not a quote/);
  assert.doesNotMatch(payload.note, /PLA/);
  const fdm = payload.plan.printer_fit.fdm;
  const resin = payload.plan.printer_fit.resin;
  assert.ok(fdm.compatible_ids.every((id) => printers.find((p) => p.slug === id).kind === "fdm"));
  assert.ok(resin.compatible_ids.every((id) => printers.find((p) => p.slug === id).kind === "resin"));
  assert.equal(fdm.fits_count, fdm.compatible_ids.length);
  assert.equal(fdm.fits_count + fdm.not_fitting.length, fdm.total_checked);
  assert.ok(fdm.compatible_ids.includes("creality_k1"));
  assert.ok(fdm.compatible_ids.includes("creality_k1c"));
  assert.equal(payload.printability.min_wall_thickness_mm, null);
  assert.equal(payload.printability.supports_likely, false);
  assert.equal(dispatch.read({ protocol: "emitrun.dispatch.v0-draft", status: "instant_estimate" }).protocol, "emitrun.dispatch.v0-draft");
  assert.equal(dispatch.read(payload).protocol, "emitrun.dispatch.v0.1-draft");
});

test("fine detail adds a labelled resin estimate", () => {
  const payload = api().build({
    file: { name: "mini.stl", ext: "stl", size: 100, dims: [12, 10, 8], triangles: 24000, volumeCm3: 1.2 },
    plan: { process: "SLA Resin 3D Print", parts: 1, grams: 2, cost: [8, 12] },
    mesh: { watertight: true },
    dfm: { overhangPct: 20, openEdges: 0 },
    printers
  });
  assert.equal(payload.plan.resin_option.label, "Estimate");
  assert.ok(Array.isArray(payload.plan.resin_option.estimated_unit_cost_usd));
  assert.equal(payload.printability.supports_likely, true);
});

test("MCP get_estimate uses the v0.1 fee and material contract", () => {
  const est = estimateForAgent({ part: "bracket", material: "PLA", size: "40 x 30 x 20 mm" });
  assert.equal(est.protocol, "emitrun.dispatch.v0.1-draft");
  assert.equal(est.platform_fee_pct, null);
  assert.equal(est.shipping_estimate_usd, null);
  assert.equal(est.material.material, "PLA");
  assert.equal(est.estimate_method, "heuristic");
  assert.equal(est.size_mm.x, 20);
  assert.ok(est.accepts.includes("emitrun.dispatch.v0-draft"));
});
