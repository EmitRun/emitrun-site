// Evaluate a validated CSG spec with manifold-3d (Apache-2.0 WASM).
import { CSG_LIMITS } from "./ai-design-spec.js";

let cached = null;

async function wasmBinaryNode() {
  const { readFileSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  return readFileSync(fileURLToPath(new URL("./vendor/manifold/manifold.wasm", import.meta.url)));
}

async function wasmModule() {
  try {
    return (await import("./vendor/manifold/manifold.wasm")).default;
  } catch (e) {
    return null;
  }
}

export async function loadManifold() {
  if (cached) return cached;
  const Module = (await import("./vendor/manifold/manifold.js")).default;
  const opts = {};
  const wasm = await wasmModule();
  if (wasm) {
    opts.instantiateWasm = (imports, receive) => {
      const finish = (instance) => {
        receive(instance, wasm);
        return instance.exports;
      };
      if (typeof WebAssembly.Module === "function" && wasm instanceof WebAssembly.Module) {
        return finish(new WebAssembly.Instance(wasm, imports));
      }
      return WebAssembly.instantiate(wasm, imports).then((result) => finish(result.instance || result));
    };
  } else {
    opts.wasmBinary = await wasmBinaryNode();
  }
  const manifold = await Module(opts);
  manifold.setup();
  cached = manifold;
  return manifold;
}

function quality(radius) {
  return { segments: Math.max(16, Math.min(48, Math.round(radius * 2))) };
}

function applyTransform(solid, transform) {
  let out = solid;
  const s = transform.scale;
  if (s[0] !== 1 || s[1] !== 1 || s[2] !== 1) out = out.scale(s);
  const r = transform.rotate_deg;
  if (r[0] || r[1] || r[2]) out = out.rotate(r);
  const t = transform.translate;
  if (t[0] || t[1] || t[2]) out = out.translate(t);
  return out;
}

function torus(M, major, minor) {
  const circle = M.CrossSection.circle(minor, quality(minor)).translate([major, 0]);
  return circle.revolve(quality(major + minor));
}

function threadApprox(M, dims) {
  const turns = Math.max(1, Math.round(dims.height / dims.pitch));
  const beads = [];
  const steps = Math.max(12, turns * 12);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * turns * Math.PI * 2;
    const z = t * dims.height;
    beads.push(M.Manifold.sphere(dims.depth, 12).translate([
      Math.cos(ang) * dims.radius,
      Math.sin(ang) * dims.radius,
      z
    ]));
  }
  const core = M.Manifold.cylinder(dims.height, dims.radius, dims.radius, quality(dims.radius), false);
  return M.Manifold.union([core, ...beads]);
}

function knurlApprox(M, dims) {
  const ridges = [];
  for (let i = 0; i < dims.count; i++) {
    const ang = (i / dims.count) * Math.PI * 2;
    const ridge = M.Manifold.cube([dims.depth, Math.max(0.8, (2 * Math.PI * dims.radius) / dims.count * 0.45), dims.height], true)
      .translate([dims.radius, 0, dims.height / 2])
      .rotate([0, 0, ang * 180 / Math.PI]);
    ridges.push(ridge);
  }
  const core = M.Manifold.cylinder(dims.height, dims.radius, dims.radius, quality(dims.radius), false);
  return M.Manifold.union([core, ...ridges]);
}

function primitive(M, node) {
  const d = node.dims;
  if (node.primitive === "box") return M.Manifold.cube(d.size, true).translate([0, 0, d.size[2] / 2]);
  if (node.primitive === "cylinder") return M.Manifold.cylinder(d.height, d.radius, d.radius_top, quality(Math.max(d.radius, d.radius_top)), false);
  if (node.primitive === "sphere") return M.Manifold.sphere(d.radius, quality(d.radius));
  if (node.primitive === "torus") return torus(M, d.major_radius, d.minor_radius);
  if (node.primitive === "extruded_polygon") return M.Manifold.extrude(node.polygon, d.height);
  if (node.primitive === "thread") return threadApprox(M, d);
  if (node.primitive === "knurl") return knurlApprox(M, d);
  throw new Error("Unknown primitive.");
}

function meshToTris(mesh) {
  const tris = [];
  const n = mesh.triVerts.length / 3;
  const vp = mesh.vertProperties;
  const np = mesh.numProp;
  for (let i = 0; i < n; i++) {
    const tri = [];
    for (let k = 0; k < 3; k++) {
      const vi = mesh.triVerts[i * 3 + k] * np;
      tri.push([vp[vi], vp[vi + 1], vp[vi + 2]]);
    }
    tris.push(tri);
  }
  return tris;
}

export async function evaluateSpec(spec) {
  const M = await loadManifold();
  const built = new Map();
  const owned = [];
  try {
    for (const node of spec.nodes) {
      let solid;
      if (node.op === "primitive") solid = primitive(M, node);
      else {
        const kids = node.children.map((id) => built.get(id));
        if (kids.some((k) => !k)) throw new Error("Boolean child was not built.");
        if (node.op === "union") solid = M.Manifold.union(kids);
        else if (node.op === "difference") solid = kids.slice(1).reduce((a, b) => a.subtract(b), kids[0]);
        else solid = kids.slice(1).reduce((a, b) => a.intersect(b), kids[0]);
      }
      solid = applyTransform(solid, node.transform);
      built.set(node.id, solid);
      owned.push(solid);
    }
    const root = built.get(spec.root);
    if (!root || root.isEmpty()) throw new Error("The solid is empty.");
    const box = root.boundingBox();
    const dims = [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]];
    if (dims.some((n) => n > CSG_LIMITS.bbox_mm + 0.01)) throw new Error("The solid is larger than 256 mm.");
    const bodies = root.decompose();
    const bodyCount = bodies.length;
    for (const b of bodies) b.delete();
    const mesh = root.getMesh();
    const tris = meshToTris(mesh);
    return {
      tris,
      dims,
      bodyCount,
      volume: root.volume(),
      watertight: true,
      triangles: tris.length
    };
  } finally {
    for (const solid of owned) {
      try { solid.delete(); } catch (e) {}
    }
  }
}
