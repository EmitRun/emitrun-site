import test from "node:test";
import assert from "node:assert/strict";
import { validateSpec, functionalKind, isFunctionalPart, isOrganicLabel } from "../functions/_shared/ai-design-spec.js";
import { evaluateSpec } from "../functions/_shared/ai-design-manifold.js";
import { recordedSpecFor } from "../functions/_shared/ai-design-fixtures.js";
import { gateGenerated } from "../functions/_shared/ai-design-dfm.js";
import { encodeBambu3mf, PRINT_PROFILE } from "../functions/_shared/ai-design-export.js";
import { renderSilhouettes } from "../functions/_shared/ai-design-raster.js";
import { aiDesignEnabled, runProvider } from "../functions/_shared/ai-design.js";
import { dfmCheck, parseStl } from "../functions/_shared/mesh-preview.js";
import { estimateUsd, DEFAULT_MODEL, dailyCapUsd } from "../functions/_shared/ai-design-grok.js";

const preview = { url: "https://ai-design-csg.emitrun.pages.dev/api/ai-design" };
const photo = new Uint8Array(64).fill(7);

async function evalKind(kind) {
  const checked = validateSpec(recordedSpecFor(kind));
  assert.equal(checked.ok, true, checked.reason);
  const evaluated = await evaluateSpec(checked.spec);
  const dfm = gateGenerated(evaluated.tris, checked.spec, evaluated);
  return { checked, evaluated, dfm };
}

test("functional labels stay in scope and figurines do not", () => {
  assert.equal(functionalKind("broken dryer knob"), "knob");
  assert.equal(functionalKind("usb cable clip"), "cable_clip");
  assert.equal(isOrganicLabel("orange plastic figurine"), true);
  assert.equal(isFunctionalPart({ label: "orange plastic figurine toy" }), false);
  assert.equal(isFunctionalPart({ label: "spacer" }), true);
});

test("recorded knob, cable clip, spacer and bracket make watertight meshes", async () => {
  const expect = {
    knob: [30, 50],
    cable_clip: [14, 28],
    spacer: [10, 14],
    bracket: [20, 45]
  };
  for (const kind of Object.keys(expect)) {
    const { evaluated, dfm } = await evalKind(kind);
    assert.equal(evaluated.bodyCount, 1, kind + " body");
    assert.equal(dfmCheck(evaluated.tris).watertight, true, kind + " watertight");
    assert.equal(dfm.ok, true, kind + " " + dfm.reason);
    const long = Math.max(...evaluated.dims);
    assert.ok(long >= expect[kind][0] && long <= expect[kind][1], kind + " bbox " + evaluated.dims.join(","));
    assert.ok(evaluated.dims.every((n) => n <= 256), kind + " bed");
  }
});

test("schema rejects executable code and oversized boxes", () => {
  assert.equal(validateSpec({ part_kind: "knob", fit_class: "free", scad: "cube(1);", nodes: [], root: "a", assumptions: [] }).ok, false);
  const huge = recordedSpecFor("spacer");
  huge.nodes[0].dims = { height: 8, radius: 200 };
  const checked = validateSpec(huge);
  assert.equal(checked.ok, false);
});

test("Bambu 3MF carries the print profile contract", async () => {
  const { evaluated } = await evalKind("knob");
  const zip = encodeBambu3mf(evaluated.tris);
  const text = new TextDecoder().decode(zip);
  assert.match(text, /0\.2/);
  assert.match(text, /gyroid/);
  assert.match(text, /PLA/);
  assert.equal(PRINT_PROFILE.walls, 2);
  assert.equal(PRINT_PROFILE.infill_pct, 15);
  assert.equal(PRINT_PROFILE.nozzle_mm, 0.4);
});

test("silhouettes are PNG images", async () => {
  const { evaluated } = await evalKind("spacer");
  const views = renderSilhouettes(evaluated.tris, 64);
  for (const name of ["front", "side", "top"]) {
    assert.equal(views[name][0], 137);
    assert.equal(views[name][1], 80);
  }
});

test("preview recorded provider builds a knob and figurines stay pending", async () => {
  const knob = await runProvider({}, preview, photo, { label: "dryer knob" });
  assert.equal(knob.pending, undefined);
  assert.ok(knob.tris.length > 20);
  assert.equal(dfmCheck(parseStl(knob.stl)).ok, true);
  const fig = await runProvider({}, preview, photo, { label: "orange plastic figurine toy" });
  assert.equal(fig.pending, true);
  assert.equal(fig.reason, "Print file coming");
});

test("production stays off and missing key fails closed when the flag is on", async () => {
  assert.equal(aiDesignEnabled({}, { url: "https://emitrun.com/api/ai-design" }), false);
  assert.equal(aiDesignEnabled({ AI_DESIGN: "on" }, { url: "https://emitrun.com/api/ai-design" }), false);
  assert.equal(DEFAULT_MODEL, "grok-4.3");
  assert.equal(dailyCapUsd({}), 1);
  assert.ok(estimateUsd("grok-4.3", { input_tokens: 4000, output_tokens: 800 }) < 0.02);
});
