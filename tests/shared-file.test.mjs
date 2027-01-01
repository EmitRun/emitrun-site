import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");

test("one shared file feeds the request card and the inspector", () => {
  const home = read("index.html");
  const app = read("app.js");
  assert.match(home, /id="buyerCadAttach"/);
  assert.doesNotMatch(home, /id="buyerCadAttach"[^>]*checked/);
  assert.match(home, /id="openInspectorBtn"/);
  assert.match(home, /id="useFileInRequestBtn"/);
  assert.match(app, /function rememberSharedFile\(/);
  assert.match(app, /handleFile\(file\)/);
  assert.match(app, /syncBuyerCardFromShared\(file, res, false\)/);
  assert.match(app, /checked\.tris/);
  assert.match(app, /offerRepairedAttachment/);
  assert.match(app, /Attach this repaired file to the request/);
  assert.match(app, /attachBox && attachBox\.checked && buyerCadState\.file/);
  assert.match(read("hero-switch.js"), /EmitRunSharedFile/);
});

test("repair updates the shared estimate inputs", () => {
  const app = read("app.js");
  const repairAt = app.indexOf("function runInBrowserRepair");
  const offerAt = app.indexOf("offerRepairedAttachment(s)", repairAt);
  const renderAt = app.indexOf("renderDfmView()", repairAt);
  assert.ok(repairAt > 0 && renderAt > repairAt && offerAt > renderAt);
  assert.match(app, /s\.repairedMesh/);
});

test("hero warning offers a free in-browser mesh repair", () => {
  const app = read("app.js");
  assert.match(app, /Fix the mesh, free/);
  assert.match(app, /Free tool/);
  assert.match(app, /Download repaired STL \(free\)/);
  assert.match(app, /Repair and download run in your browser\. Nothing is uploaded\./);
  assert.match(app, /function repairOutcomeLine\(/);
  assert.match(app, /s\.originalDfm\.openEdges/);
  assert.match(app, /The mesh is still not fully closed/);
  assert.match(app, /\$\("repairMeshBtn"\)/);
  assert.match(read("index.html"), /id="repairMeshBtn"/);
});
