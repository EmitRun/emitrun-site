import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { priceEstimate, priceBreakdown } from "../functions/_shared/estimate.js";
import serverPricing from "../functions/_shared/pricing-data.js";

const pricing = JSON.parse(readFileSync(new URL("../pricing.config.json", import.meta.url), "utf8"));

test("browser pricing config matches pricing.config.json", () => {
  const window = {};
  vm.runInNewContext(readFileSync(new URL("../pricing-config.js", import.meta.url), "utf8"), { window });
  for (const key of ["grams_per_hour", "setup_flat_usd", "support_part_adder_usd", "support_material_pct", "sanding_adder_usd", "resin_wash_cure_adder_usd", "post_processing_adder_usd", "range_low", "range_high", "minimum_usd", "platform_fee_status", "shipping_status", "regional_multipliers_applied"]) {
    assert.equal(window.EmitRunPricing[key], pricing[key], key);
  }
  assert.equal(window.EmitRunPricing.material_usd_per_kg.PLA, 22);
  assert.equal(window.EmitRunPricing.material_usd_per_kg.PETG, 22);
  assert.equal(window.EmitRunPricing.material_usd_per_kg.ABS, 23);
  assert.equal(window.EmitRunPricing.material_usd_per_kg.ASA, 28);
  assert.equal(window.EmitRunPricing.material_usd_per_kg.TPU, 35);
  assert.equal(window.EmitRunPricing.material_usd_per_kg.Resin, 30);
  assert.equal(window.EmitRunPricing.machine_usd_per_hour.desktop_fdm_compact, 1);
  assert.equal(window.EmitRunPricing.machine_usd_per_hour.desktop_fdm, 1.25);
  assert.equal(window.EmitRunPricing.machine_usd_per_hour.desktop_fdm_large, 2);
  assert.equal(window.EmitRunPricing.machine_usd_per_hour.desktop_resin, 1.5);
  assert.equal(window.EmitRunPricing.failure_allowance_pct.PLA, 10);
  assert.equal(window.EmitRunPricing.failure_allowance_pct.ABS, 15);
  assert.equal(JSON.stringify(window.EmitRunPricing.regional_multipliers), JSON.stringify(pricing.regional_multipliers));
  assert.equal(pricing.regional_multipliers.default, 1);
  assert.equal(pricing.regional_multipliers_applied, false);
  assert.equal(JSON.stringify(serverPricing), JSON.stringify(pricing));
});

test("15 g PLA bracket is the $8 minimum and shows $8-9", () => {
  const priced = priceBreakdown({ meshGrams: 15, material: "PLA" });
  assert.equal(priced.mid, 8);
  assert.equal(priced.low, 8);
  assert.equal(priced.high, 9);
  assert.equal(priced.minimumApplied, true);
  assert.equal(priceEstimate({ meshGrams: 15, material: "PLA" }).text, "about $8–9");
});

test("a collapsed range at the minimum is labeled as the minimum job price", () => {
  const est = priceEstimate({ meshGrams: 6, material: "PLA" });
  assert.equal(est.minimumApplied, true);
  assert.equal(est.low, 8);
  assert.equal(est.high, 8);
  assert.equal(est.text, "$8 (minimum job price)");
  assert.equal(est.breakdown.minimum_applied, true);
});

test("bears-on-the-block 51 g with supports is $13.32 and shows $11-17", () => {
  const priced = priceBreakdown({
    meshGrams: 51,
    material: "PLA",
    supportsLikely: true,
    machineHours: 3.5,
    printerClass: "desktop_fdm"
  });
  assert.equal(priced.mid, 13.32);
  assert.equal(priced.low, 11);
  assert.equal(priced.high, 17);
  assert.equal(priced.breakdown.material.support_grams, 5.1);
  assert.equal(priced.breakdown.setup_handling.support_adder_usd, 1.5);
  assert.equal(priced.breakdown.machine_time.usd_per_hour, 1.25);
  assert.equal(priced.breakdown.failure_allowance.pct, 10);
});

test("250 g PLA part is $27.56 and shows $22-35", () => {
  const priced = priceBreakdown({ meshGrams: 250, material: "PLA" });
  assert.equal(priced.mid, 27.56);
  assert.equal(priced.low, 22);
  assert.equal(priced.high, 35);
});

test("regional multipliers stay at 1.0 and are not applied", () => {
  const plain = priceBreakdown({ meshGrams: 250, material: "PLA" });
  const regional = priceBreakdown({ meshGrams: 250, material: "PLA", region: "EU" });
  assert.equal(plain.mid, regional.mid);
  assert.equal(plain.breakdown.regional_multiplier.applied, false);
  assert.equal(plain.breakdown.regional_multiplier.value, 1);
  assert.equal(plain.breakdown.platform_fee.usd, null);
  assert.equal(plain.breakdown.shipping.usd, null);
});

test("browser breakdown matches the server for the bear check", () => {
  const window = {};
  vm.runInNewContext(readFileSync(new URL("../pricing-config.js", import.meta.url), "utf8"), { window });
  vm.runInNewContext(readFileSync(new URL("../estimate.js", import.meta.url), "utf8"), { window });
  const browser = window.EmitRunEstimate.breakdown(51, "PLA", "desktop_fdm", true, 3.5);
  const server = priceBreakdown({ meshGrams: 51, material: "PLA", supportsLikely: true, machineHours: 3.5, printerClass: "desktop_fdm" });
  assert.equal(browser.mid, server.mid);
  assert.equal(browser.low, server.low);
  assert.equal(browser.high, server.high);
});
