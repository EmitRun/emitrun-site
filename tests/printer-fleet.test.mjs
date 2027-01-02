import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sqliteDb } from "./sqlite-helper.mjs";
import {
  demoFleet, DEMO_MATCH_JOB, fleetCanMake, matchReport, printerCanMake, publicCapability, savePrinter, loadFleet
} from "../functions/_shared/printer-fleet.js";
import { onRequestGet as makerPage } from "../functions/maker.js";
import { onRequest as printersApi } from "../functions/api/maker/printers.js";
import { onRequest as ops } from "../functions/ops.js";
import { estimateForAgent, compareOptions } from "../functions/_shared/agent.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

function db() {
  const d = sqliteDb();
  d.sql.exec(read("migrations/0016_fulfilment.sql"));
  d.sql.exec(read("migrations/0019_maker_printers.sql"));
  return d;
}

const p1s = {
  printer_id: "p1",
  name: "P1S",
  build_x: 256, build_y: 256, build_z: 256,
  enclosed: true,
  nozzle_type: "hardened",
  can_load: ["PLA", "PETG", "ASA"],
  slots: [
    { slot_index: 0, material: "PETG", grams_left: 200, can_load: false },
    { slot_index: 1, material: "ASA", grams_left: 50, can_load: false }
  ]
};

const a1 = {
  printer_id: "a1",
  name: "A1",
  build_x: 256, build_y: 256, build_z: 256,
  enclosed: false,
  nozzle_type: "brass",
  can_load: ["PLA", "PETG"],
  slots: [{ slot_index: 0, material: "PLA", grams_left: 30, can_load: true }]
};

test("job matches only when volume, material, grams, enclosure and nozzle fit", () => {
  assert.equal(printerCanMake(p1s, { size: [40, 25, 10], material: "PETG", grams: 40 }).ok, true);
  assert.equal(printerCanMake(p1s, { size: [300, 40, 40], material: "PETG", grams: 40 }).ok, false);
  assert.equal(printerCanMake(p1s, { size: [40, 25, 10], material: "ASA", grams: 40 }).ok, true);
  assert.equal(printerCanMake(p1s, { size: [40, 25, 10], material: "ASA", grams: 50 }).ok, false, "needs grams x 1.15");
  assert.equal(printerCanMake(a1, { size: [40, 25, 10], material: "ASA", grams: 20, enclosure: true }).ok, false);
  assert.equal(printerCanMake(a1, { size: [40, 25, 10], material: "PA-CF", grams: 10, hardened_nozzle: true }).ok, false);
  assert.equal(printerCanMake(p1s, { size: [40, 25, 10], material: "PETG", grams: 10, hardened_nozzle: true }).ok, true);
  assert.equal(fleetCanMake([a1, p1s], { material: "ASA", grams: 40, enclosure: true }), true);
});

test("can-load slot matches even when the material is not currently loaded", () => {
  const printer = {
    ...a1,
    slots: [{ slot_index: 0, material: "", grams_left: 500, can_load: true }],
    can_load: ["PETG"]
  };
  assert.equal(printerCanMake(printer, { material: "PETG", grams: 40 }).ok, true);
  assert.equal(printerCanMake(printer, { material: "ASA", grams: 40 }).ok, false);
});

test("public capability hides grams and exact status", () => {
  const cap = publicCapability(demoFleet());
  assert.match(cap.summary, /enclosed printer/);
  assert.match(cap.summary, /PETG/);
  assert.doesNotMatch(JSON.stringify(cap), /grams|printing|paused|640/);
});

test("demo match example separates fitting and non-fitting printers", () => {
  const report = matchReport(demoFleet(), DEMO_MATCH_JOB);
  const byName = Object.fromEntries(report.map((r) => [r.name, r]));
  assert.equal(byName["Shop P1S"].match, true);
  assert.equal(byName["Desk A1"].match, false);
  assert.equal(byName["K1 spare"].match, true);
  assert.equal(byName["K1 spare"].reason, "can load");
});

test("saving printers works when the migration is present", async () => {
  const d = db();
  const saved = await savePrinter(d, "ER-MKR-TESTMAKE", {
    catalog_id: "bambu-p1s",
    name: "Shop P1S",
    nozzle_mm: 0.4,
    nozzle_type: "hardened",
    enclosed: true,
    feeder: "AMS",
    slots: [{ material: "PETG", colour: "black", colour_hex: "#111111", grams_left: 400 }]
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.printer.build_x, 256);
  const fleet = await loadFleet(d, "ER-MKR-TESTMAKE");
  assert.equal(fleet.ready, true);
  assert.equal(fleet.printers.length, 1);
  assert.equal(fleet.printers[0].slots[0].material, "PETG");
});

test("production maker page stays up and shows coming soon without the migration", async () => {
  const res = await makerPage({
    request: new Request("https://emitrun.com/maker?demo=1"),
    env: {}
  });
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(html, /Email me a sign-in link/);
  assert.doesNotMatch(html, /DEMO DATA/);
  const dash = read("functions/maker.js");
  assert.match(dash, /Printers coming soon in early access/);
});

test("preview demo dashboard is labelled and production ops still 404s", async () => {
  const preview = await makerPage({
    request: new Request("https://cursor-maker-printer-cards-7544.emitrun.pages.dev/maker?demo=1"),
    env: {}
  });
  const html = await preview.text();
  assert.equal(preview.status, 200);
  assert.match(html, /DEMO DATA/);
  assert.match(html, /maker-printers\.js/);
  assert.match(read("maker-printers.js"), /Connect live \(EmitRun Link\), coming soon/);
  assert.match(read("maker-printers.js"), /Add your first printer/);
  assert.match(read("maker-printers.js"), /Remove printer/);
  const api = await printersApi({
    request: new Request("https://cursor-maker-printer-cards-7544.emitrun.pages.dev/api/maker/printers?demo=1"),
    env: {}
  });
  const body = await api.json();
  assert.equal(body.demo, true);
  assert.equal(body.printers.length, 3);
  const noSecret = await ops({ request: new Request("https://emitrun.com/ops"), env: {} });
  assert.equal(noSecret.status, 404);
});

test("dispatch export and compare_options expose capability fields", () => {
  const est = estimateForAgent({ part: "bracket", material: "ASA", size: "40 x 25 x 10 mm" });
  assert.equal(est.maker_match.material, "ASA");
  assert.equal(est.maker_match.enclosure, true);
  assert.ok(est.maker_match.grams_needed > est.maker_match.grams);
  const cmp = compareOptions({ part: "bracket", size: "40 x 25 x 10 mm" });
  const asa = cmp.options.find((o) => o.material === "ASA");
  assert.equal(asa.enclosure, true);
  assert.ok(asa.grams_needed > 0);
});
