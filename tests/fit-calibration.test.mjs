import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

import { sqliteDb } from "./sqlite-helper.mjs";
import { compensationFor, fitSpec, inferFitClass, madeForYouDraft, makerMatchReason, pegToClearance, printerFitOk } from "../functions/_shared/fit-model.js";
import { demoFleet, DEMO_FIT_JOB, DEMO_HOOK_JOB, makerMatchReport, makerPrinterView, matchReport, printerCanMake, publicCapability, saveCalibration, savePrinter, loadFleet } from "../functions/_shared/printer-fleet.js";
import { estimateForAgent, compareOptions } from "../functions/_shared/agent.js";
import { requestNeeds } from "../functions/_shared/printers.js";
import { madeForYouCard } from "../functions/_shared/mesh-preview.js";
import { passportHtml } from "../functions/_shared/fulfilment.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const makerCopy = () => [read("functions/maker.js"), read("maker-printers.js"), read("index.html")].join("\n");

test("fit defaults are starting values and a vacuum tube is a tube sleeve", () => {
  assert.equal(fitSpec("slide").defaults_are_measured, false);
  assert.equal(inferFitClass("vacuum extension tube"), "tube_sleeve");
  assert.equal(inferFitClass("wall hook"), "free");
  const draft = madeForYouDraft({ label: "tube sleeve", objectType: "vacuum extension tube", diameter_mm: 32 });
  assert.equal(draft.dimensions_mm.diameter_mm, 32);
  assert.equal(draft.fit_class, "tube_sleeve");
  assert.equal(draft.interface.nominal_mm, 32);
  assert.equal(pegToClearance(3), 0.2);
  const card = madeForYouCard({ type: "vacuum extension tube", label: "vacuum extension tube", diameter_mm: 32 }, "broken tube");
  assert.equal(card.diameter_mm, 32);
  assert.equal(card.fit_class, "tube_sleeve");
  assert.equal(card.interface.nominal_mm, 32);
});

test("a new printer takes everyday parts and precision jobs skip printers that are not precision ready", () => {
  const fleet = demoFleet();
  const fit = Object.fromEntries(matchReport(fleet, DEMO_FIT_JOB).map((r) => [r.name, r]));
  assert.equal(fit["Shop P1S"].match, true);
  assert.equal(fit["Desk A1"].match, false);
  assert.equal(fit["Desk A1"].reason, "not calibrated");
  assert.equal(makerMatchReason(fit["Desk A1"].reason), "Unlock precision orders to take jobs like this");
  const hook = matchReport(fleet, DEMO_HOOK_JOB);
  assert.equal(hook.filter((r) => r.match).length >= 2, true);
  assert.equal(printerCanMake(fleet[1], { material: "PLA", grams: 10, fit_class: "free", calibration_live: true }).ok, true);
  const makerFit = Object.fromEntries(makerMatchReport(fleet, DEMO_FIT_JOB).map((r) => [r.name, r]));
  assert.equal(makerFit["Desk A1"].reason, "Unlock precision orders to take jobs like this");
});

test("compensation stays on the job record", () => {
  const printer = demoFleet()[0];
  const comp = compensationFor(printer, { fit_class: "tube_sleeve", required_clearance_mm: 0.25 }, printer.name);
  assert.equal(comp.compensation_mm, 0);
  assert.match(comp.note, /compensated for Shop P1S by 0.00 mm/);
  const tighter = compensationFor({ ...printer, slide_clearance_mm: 0.15 }, { fit_class: "slide", required_clearance_mm: 0.2 }, "Shop P1S");
  assert.equal(tighter.compensation_mm, 0.05);
  const html = passportHtml({
    passport_id: "ER-PART-TEST",
    design_sha256: "a".repeat(64),
    material: "PLA",
    process: "fdm",
    printer_model: "Bambu Lab P1S",
    maker_handle: "maker-test",
    produced_at: "2027-01-02T00:00:00.000Z",
    inspection: { measurements: [], photos: [] },
    compensation_note: "compensated for Shop P1S by 0.05 mm"
  }, "", "");
  assert.doesNotMatch(html, /compensat|0\.05 mm|fit class|tolerance/i);
});

test("public summary may say Precision ready and hides the numbers", () => {
  const cap = publicCapability(demoFleet());
  assert.match(cap.summary, /Precision ready/);
  assert.doesNotMatch(cap.summary, /0\.25|slide_clearance|Fit-calibrated/);
  const view = makerPrinterView(demoFleet()[0]);
  assert.equal(view.ready_for_orders, true);
  assert.equal(view.precision_ready, true);
  assert.equal(view.slide_clearance_mm, undefined);
  assert.equal(makerPrinterView(demoFleet()[1]).precision_ready, false);
});

test("dispatch and compare expose fit class and required tolerance", () => {
  const est = estimateForAgent({ part: "vacuum tube sleeve", material: "PLA", size: "40 x 32 x 32 mm", diameter_mm: 32 });
  assert.equal(est.fit.fit_class, "tube_sleeve");
  assert.equal(est.fit.required_tolerance_mm, 0.1);
  assert.equal(est.made_for_you.dimensions_mm.diameter_mm, 32);
  const cmp = compareOptions({ part: "snap clip", size: "30 x 12 x 18 mm" });
  assert.equal(cmp.fit.fit_class, "snap");
  assert.equal(cmp.options[0].fit.fit_class, "snap");
});

test("test card files exist and numbered pegs save internal measurements", async () => {
  assert.ok(statSync(new URL("../fit-coupon/emitrun-fit-coupon-v1.stl", import.meta.url)).size > 1000);
  assert.ok(statSync(new URL("../fit-coupon/emitrun-fit-coupon-v1.3mf", import.meta.url)).size > 200);
  assert.match(read("fit-coupon/README.txt"), /under 10 g|about 15 minutes/);
  const stl = readFileSync(new URL("../fit-coupon/emitrun-fit-coupon-v1.stl", import.meta.url));
  const triangles = stl.readUInt32LE(80);
  let volume = 0;
  let offset = 84;
  for (let i = 0; i < triangles; i++) {
    offset += 12;
    const pts = [];
    for (let v = 0; v < 3; v++) {
      pts.push([stl.readFloatLE(offset), stl.readFloatLE(offset + 4), stl.readFloatLE(offset + 8)]);
      offset += 12;
    }
    offset += 2;
    const [a, b, c] = pts;
    volume += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  assert.ok((Math.abs(volume) / 6 / 1000) * 1.24 < 10);
  const d = sqliteDb();
  d.sql.exec(read("migrations/0016_fulfilment.sql"));
  d.sql.exec(read("migrations/0019_maker_printers.sql"));
  d.sql.exec(read("migrations/0021_printer_fit.sql"));
  const saved = await savePrinter(d, "ER-MKR-TESTMAKE", { catalog_id: "bambu-a1", name: "Desk A1", feeder: "single" });
  assert.equal(saved.ok, true);
  const cal = await saveCalibration(d, "ER-MKR-TESTMAKE", {
    printer_id: saved.printer.printer_id,
    slide_peg: 3,
    press_peg: 2,
    material: "PLA"
  });
  assert.equal(cal.ok, true);
  const fleet = await loadFleet(d, "ER-MKR-TESTMAKE");
  assert.equal(fleet.printers[0].slide_clearance_mm, 0.2);
  assert.equal(fleet.printers[0].press_clearance_mm, 0.1);
  assert.equal(printerFitOk(fleet.printers[0], { fit_class: "slide", required_clearance_mm: 0.2, required_tolerance_mm: 0.1, calibration_live: true }).ok, true);
});

test("request needs infer a free hook and a fitted tube", () => {
  assert.equal(requestNeeds({ part_description: "wall hook", material: "PLA" }).fit_class, "free");
  assert.equal(requestNeeds({ part_description: "vacuum tube sleeve", material: "PLA" }).fit_class, "tube_sleeve");
});

test("maker screens stay plain and hide millimetre fit values", async () => {
  const { onRequestGet } = await import("../functions/maker.js");
  const prod = await onRequestGet({ request: new Request("https://emitrun.com/maker"), env: {} });
  const html = await prod.text();
  assert.doesNotMatch(html, /DEMO DATA/);
  const copy = makerCopy();
  assert.match(copy, /Ready for orders/);
  assert.match(copy, /Precision ready/);
  assert.match(copy, /Unlock precision orders: print this small test card \(about 15 min\) and snap a photo\. Precision orders usually pay more\./);
  assert.match(copy, /Looks right/);
  assert.match(copy, /Unlock precision orders to take jobs like this/);
  assert.doesNotMatch(read("maker-printers.js"), /fit class|clearance|tolerance|slide fit|press fit|compensation|Not calibrated|Calibrate fit|mm slide/i);
  assert.doesNotMatch(read("functions/maker.js"), /fit class|clearance|slide fit|press fit|compensation|Declared tolerance|Calibrate fit/i);
  assert.doesNotMatch(read("index.html"), /Declared tolerance/);
  const preview = await onRequestGet({
    request: new Request("https://cursor-printer-fit-fingerprint-7544.emitrun.pages.dev/maker?demo=1"),
    env: {}
  });
  const demoHtml = await preview.text();
  assert.match(demoHtml, /Unlock precision orders/);
  assert.match(demoHtml, /Download test card/);
});
