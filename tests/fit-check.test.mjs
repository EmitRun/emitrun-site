import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (name) => readFileSync(root + name, "utf8");
const manifest = JSON.parse(read("fit-check/manifest.json"));
const ALLOWED = new Set(["CC BY 4.0", "MIT", "Apache-2.0"]);
const BLOCKED_SOURCE = /^(Arduino|Espressif|KiCad)\//i;

test("fit-check manifest lists a curated licensed part set", () => {
  assert.equal(manifest.units, "mm");
  assert.match(manifest.credit, /電子部品 3Dライブラリ \/ sin1's studio \/ CC BY 4\.0 \/ https:\/\/github.com\/sin1n24\/electronic-parts-3d/);
  assert.match(manifest.todo, /CC BY-SA/);
  assert.ok(manifest.parts.length >= 30 && manifest.parts.length <= 60, "part count " + manifest.parts.length);
  const ids = new Set();
  for (const part of manifest.parts) {
    for (const key of ["id", "name", "vendor", "dims_mm", "licence", "source"]) {
      assert.ok(part[key] != null && part[key] !== "", part.id + " missing " + key);
    }
    assert.match(part.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(ids.has(part.id), false, "duplicate " + part.id);
    ids.add(part.id);
    assert.equal(part.dims_mm.length, 3);
    part.dims_mm.forEach((n) => assert.ok(n > 0.5 && n < 250, part.id + " dim " + n));
    assert.ok(ALLOWED.has(part.licence), part.id + " licence " + part.licence);
    assert.doesNotMatch(part.licence, /BY-SA|GPL|AGPL/i);
    assert.doesNotMatch(part.source, BLOCKED_SOURCE);
    assert.doesNotMatch(part.source, /mega2560/i);
    assert.ok(part.credit, part.id + " credit");
    assert.ok(part.modified, part.id + " modification note");
    const file = root + part.file.replace(/^\//, "");
    assert.ok(existsSync(file), part.file);
    assert.ok(part.bytes > 80 && part.bytes < 500000, part.id + " bytes " + part.bytes);
  }
  assert.ok(ids.has("uno-r3"));
  assert.ok(ids.has("rpi-pico"));
  assert.ok(ids.has("m5-core2"));
  assert.ok(ids.has("usb-c-5077"));
  assert.equal(ids.has("mega2560"), false);
});

test("fit-check credits, inspector hook, and reprint wording stay consistent", () => {
  const home = read("index.html");
  const credits = read("credits.html");
  const js = read("fit-check.js");
  const terms = read("terms.html");
  assert.match(home, /id="fitCheckPanel"/);
  assert.match(home, /Fit check/);
  assert.match(home, /Reference model, check against your real part/);
  assert.match(home, /fit-check\.js/);
  assert.match(home, /href="\/credits"/);
  assert.match(credits, /電子部品 3Dライブラリ \/ sin1's studio \/ CC BY 4\.0/);
  assert.match(credits, /M5Stack/);
  assert.match(credits, /Apache License 2\.0/);
  assert.match(credits, /TODO: add those later/);
  assert.match(credits, /within 14 days with photos/);
  assert.match(terms, /Free reprint if it doesn't fit/);
  assert.match(js, /EmitRunViewer3D/);
  assert.match(js, /dropViewerCanvas/);
  assert.match(js, /three-mesh-bvh/);
  assert.doesNotMatch(js, /cdn\.|unpkg|jsdelivr|AGPL|GPLv/);
  assert.ok(existsSync(root + "vendor/three-mesh-bvh/LICENSE"));
  assert.match(read("vendor/three-mesh-bvh/LICENSE"), /MIT License/);
  assert.ok(existsSync(root + "fit-check/sample-case.stl"));
  assert.ok(existsSync(root + "fit-check/licenses/Waveshare-Apache-2.0.txt"));
});
