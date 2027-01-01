import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { PRINTERS, FORM_FACTORS, printerCard } from "../functions/_shared/printers.js";

const catalog = JSON.parse(readFileSync(new URL("../printers.json", import.meta.url), "utf8"));

test("every printer has a valid form_factor", () => {
  assert.equal(PRINTERS.length, 61);
  assert.equal(catalog.count, 61);
  assert.equal(catalog.printers.length, 61);
  for (const p of PRINTERS) {
    assert.ok(FORM_FACTORS.includes(p.form_factor), p.id);
    assert.equal(printerCard(p).form_factor, p.form_factor);
  }
  for (const p of catalog.printers) {
    assert.ok(FORM_FACTORS.includes(p.form_factor), p.id);
    const src = PRINTERS.find((x) => x.id === p.id);
    assert.equal(p.form_factor, src.form_factor);
  }
  assert.equal(PRINTERS.find((p) => p.id === "qidi-plus-4").form_factor, "enclosed_corexy");
  assert.equal(PRINTERS.find((p) => p.id === "bambu-p1s").form_factor, "enclosed_corexy");
  assert.equal(PRINTERS.find((p) => p.id === "bambu-p1s").ams_top, true);
  assert.equal(PRINTERS.find((p) => p.id === "bambu-a1").form_factor, "bedslinger");
  assert.equal(PRINTERS.find((p) => p.id === "bambu-a1").ams_top, false);
  assert.equal(PRINTERS.find((p) => p.id === "prusa-mk4").form_factor, "bedslinger");
  assert.equal(PRINTERS.find((p) => p.id === "creality-ender3").form_factor, "bedslinger");
  assert.equal(PRINTERS.find((p) => p.id === "creality-k1").form_factor, "enclosed_corexy");
  assert.equal(PRINTERS.find((p) => p.id === "bambu-p1p").form_factor, "open_corexy");
});

test("viewer builds each form factor without throwing", () => {
  const src = readFileSync(new URL("../printer-volume.js", import.meta.url), "utf8");
  const sandbox = { window: {}, console };
  vm.runInNewContext(src, sandbox);
  const api = sandbox.window.EmitRunPrinterVolume;
  assert.ok(api && typeof api.buildModel === "function");
  for (const form of FORM_FACTORS) {
    const model = api.buildModel({ form_factor: form, build: [220, 220, 220], ams_top: form === "enclosed_corexy" });
    assert.equal(model.form_factor, form);
    assert.ok(model.faces.length > 8, form);
  }
  for (const p of catalog.printers) {
    if (!p.build) continue;
    const model = api.buildModel(p);
    assert.equal(model.form_factor, p.form_factor);
    assert.ok(model.faces.length > 8, p.id);
  }
  assert.throws(() => api.buildModel({ form_factor: "spaceship", build: [100, 100, 100] }));
  const glassAt = src.indexOf("glassFaces.forEach");
  const wireAt = src.indexOf("rgba(246,130,31,.95)");
  assert.ok(glassAt > 0 && wireAt > glassAt, "build-volume wireframe is drawn after translucent panels");
  assert.match(src, /rgba\(120, 168, 196, 0\.10\)/);
  const form3 = api.fitScale(api.sample, [145, 145, 185]);
  assert.ok(form3 < 1, "Form 3 scales the sample drawer down");
  assert.ok(api.sample[0] * form3 <= 145 && api.sample[2] * form3 <= 185);
  assert.equal(api.fitScale(api.sample, [305, 305, 280]), 1);
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(home, /Pick from list/);
  assert.match(home, /Drag to spin · tap to snap/);
  assert.match(home, />Your printer</);
  assert.match(home, /Screw organizer drawer by Ivan Marchand/);
  assert.doesNotMatch(home, /hero-part-actions/);
  assert.match(readFileSync(new URL("../printer-volume.js", import.meta.url), "utf8"), /printer\.idle/);
  const volume = readFileSync(new URL("../printer-volume.js", import.meta.url), "utf8");
  const readYaw = volume.indexOf("yaw = canvas._pvYaw == null ? yaw : canvas._pvYaw");
  const writeYaw = volume.lastIndexOf("canvas._pvYaw = yaw");
  assert.ok(readYaw > 0 && writeYaw > readYaw, "drag updates yaw before the frame writes it back");
  assert.match(home, /id="makerIdleCanvas"/);
  assert.match(readFileSync(new URL("../printer-snap.js", import.meta.url), "utf8"), /shown scaled down so it fits/);
  assert.doesNotMatch(readFileSync(new URL("../printer-snap.js", import.meta.url), "utf8"), /drawer is too large/);
});
