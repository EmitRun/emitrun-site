import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function repairApi() {
  const window = {};
  vm.runInNewContext(readFileSync(new URL("../mesh-repair.js", import.meta.url), "utf8"), {
    window, Math, Number, Uint8Array, ArrayBuffer, DataView, Float32Array, performance, Map, Set
  });
  return window.EmitRunRepair;
}

function box(x, y, z, dropFirst) {
  const v = [[0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0], [0, 0, z], [x, 0, z], [x, y, z], [0, y, z]];
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  const faces = dropFirst ? f.slice(1) : f;
  return faces.map((t) => t.map((i) => v[i].slice()));
}

test("repair closes a missing box face without changing size or volume past the guard", () => {
  const api = repairApi();
  const open = box(40, 30, 20, true);
  const fixed = api.repairStlMesh(open);
  assert.equal(fixed.refused, undefined);
  assert.equal(open.length, 11);
  assert.equal(fixed.triangles, 12);
  assert.deepEqual(Array.from(fixed.dims, (n) => Math.round(n)), [40, 30, 20]);
  assert.ok(Math.abs(fixed.volumeCm3 - 24) < 0.01);
});

test("repair keeps a closed box unchanged", () => {
  const api = repairApi();
  const fixed = api.repairStlMesh(box(40, 30, 20, false));
  assert.equal(fixed.refused, undefined);
  assert.equal(fixed.triangles, 12);
  assert.ok(Math.abs(fixed.volumeCm3 - 24) < 0.01);
});

test("repair refuses a mesh that collapses under welding", () => {
  const api = repairApi();
  const collapsed = box(40, 30, 20, false).map((tri) => tri.map(() => [0, 0, 0]));
  const fixed = api.repairStlMesh(collapsed);
  assert.equal(fixed.refused, true);
  assert.match(fixed.reason, /original file was kept/);
  assert.equal(fixed.triangles, collapsed.length);
});
