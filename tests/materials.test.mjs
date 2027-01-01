import test from "node:test";
import assert from "node:assert/strict";
import { recommendMaterial, applyMaterialAdvice, inferContext, MATERIALS } from "../functions/_shared/materials.js";
import { makerCanMake, requestNeeds } from "../functions/_shared/printers.js";
import { priceEstimate } from "../functions/_shared/estimate.js";
import { dryRunIdentify } from "../functions/_shared/identify-parts.js";
import { onRequest as materialGuide } from "../functions/api/material-guide.js";

test("material table has the required datasheet fields", () => {
  for (const name of ["PLA", "PETG", "ABS", "ASA", "TPU", "PA/Nylon", "PA-CF", "standard resin", "tough resin"]) {
    const row = MATERIALS[name];
    assert.ok(row, name);
    for (const key of ["hdt_c", "uv", "water", "flexibility", "strength", "print_difficulty", "needs_enclosure", "needs_hardened_nozzle", "source"]) {
      assert.ok(row[key] !== undefined && row[key] !== "", name + " " + key);
    }
  }
  assert.equal(MATERIALS["PA-CF"].needs_hardened_nozzle, true);
  assert.equal(MATERIALS.ASA.needs_enclosure, true);
  assert.equal(MATERIALS.PLA.needs_enclosure, false);
});

test("dishwasher wheel recommends PETG or ASA without user input", () => {
  const rec = recommendMaterial({ label: "rack wheel" }, { name: "dishwasher rack", confidence: 0.8 });
  assert.ok(rec.recommended === "PETG" || rec.recommended === "ASA", rec.recommended);
  assert.notEqual(rec.recommended, "PLA");
  assert.ok(rec.avoid.includes("PLA"));
  assert.match(rec.reason, /65-75/);
  assert.ok(rec.inferred_conditions.some((c) => /65-75/.test(c.condition)));
  assert.match(rec.inference_source, /inferred from:/);
  assert.ok(rec.confidence >= 0.6);
  const advised = applyMaterialAdvice({ label: "rack wheel", route: "needs_designer", printable: true }, { name: "dishwasher rack", confidence: 0.5 });
  assert.equal(advised.change_prompt, "");
});

test("car dashboard clip recommends ASA", () => {
  const rec = recommendMaterial({ label: "dashboard clip" }, { name: "car interior", confidence: 0.9 });
  assert.equal(rec.recommended, "ASA");
  assert.ok(rec.avoid.includes("PLA"));
});

test("flexible gasket recommends TPU", () => {
  const rec = recommendMaterial({ label: "flexible gasket" }, { name: "appliance", confidence: 0.7 });
  assert.equal(rec.recommended, "TPU");
});

test("decorative indoor part recommends PLA", () => {
  const rec = recommendMaterial({ label: "decorative figurine" }, { name: "shelf ornament", confidence: 0.8 });
  assert.equal(rec.recommended, "PLA");
});

test("uncertain functional parts default to PETG rather than PLA", () => {
  const rec = recommendMaterial({ label: "odd plastic bracket" }, { name: "household item", confidence: 0.4 });
  assert.equal(rec.recommended, "PETG");
  assert.ok(rec.confidence < 0.6);
});

test("food contact is red and toys get a child-safety caution", () => {
  const food = applyMaterialAdvice({ label: "kitchen utensil", route: "needs_designer", printable: true }, { name: "spatula" });
  assert.equal(food.risk.level, "red");
  assert.equal(food.route, "not_printable");
  const toy = applyMaterialAdvice({ label: "toy clip", route: "needs_designer", printable: true }, { name: "toy car" });
  assert.equal(toy.risk.level, "amber");
  assert.ok(toy.risk.reasons.some((r) => /child-safety|toy/i.test(r)));
});

test("identify dry run includes inferred material JSON", () => {
  const dry = dryRunIdentify();
  const wheel = dry.parts[0];
  assert.ok(wheel.material_recommendation.recommended === "PETG" || wheel.material_recommendation.recommended === "ASA");
  assert.ok(Array.isArray(wheel.material_recommendation.inferred_conditions));
  assert.match(wheel.material_recommendation.inference_source, /inferred from:/);
  assert.equal(typeof wheel.material_recommendation.confidence, "number");
  assert.ok(wheel.risk && wheel.risk.level);
  assert.equal(typeof wheel.maker_requirements.enclosure, "boolean");
  assert.equal(typeof wheel.maker_requirements.hardened_nozzle, "boolean");
});

test("ASA estimate and enclosure matching stay automatic", () => {
  const pla = priceEstimate({ material: "PLA", slug: "drawer-shelf-clip" });
  const tpu = priceEstimate({ material: "TPU", slug: "drawer-shelf-clip" });
  assert.ok(tpu.high >= pla.high);
  const needs = requestNeeds({
    parts: [{ material: "ASA", maker_requirements: { enclosure: true, hardened_nozzle: false } }],
    maker_requirements: { enclosure: true, hardened_nozzle: false }
  });
  assert.equal(needs.material, "ASA");
  assert.equal(needs.enclosure, true);
  assert.equal(makerCanMake({ printers: ["bambu-a1-mini"] }, needs), false);
  assert.equal(makerCanMake({ printers: ["bambu-p1s"] }, needs), true);
  assert.equal(makerCanMake({ printers: ["bambu-p1s"] }, { material: "PA-CF", hardened_nozzle: true }), false);
  assert.equal(makerCanMake({ printers: ["bambu-p1s"], materials: "PA-CF", hardened_nozzle: true }, { material: "PA-CF", hardened_nozzle: true }), true);
});

test("material guide does not need use questions", async () => {
  const res = await materialGuide({
    request: new Request("https://emitrun.com/api/material-guide", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ label: "rack wheel", product: { name: "dishwasher" }, route: "needs_designer", printable: true })
    })
  });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.ok(body.material === "PETG" || body.material === "ASA");
  assert.ok(body.estimate && body.estimate.text);
  assert.match(body.guidance, /Guidance, not a guarantee/);
});

test("context map records washing machine, fridge, vacuum and outdoor conditions", () => {
  assert.ok(inferContext({ label: "door clip" }, { name: "washing machine" }).inferred_conditions.some((c) => c.condition === "vibration"));
  assert.ok(inferContext({ label: "shelf clip" }, { name: "fridge" }).flags.cold);
  assert.ok(inferContext({ label: "hose clip" }, { name: "vacuum cleaner" }).flags.load);
  assert.ok(inferContext({ label: "hose holder" }, { name: "garden" }).flags.uv);
});
