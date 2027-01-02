// DFM gate for AI drafts: watertight, single body, bed fit, min wall, overhang flag.
import { bounds, dfmCheck } from "./mesh-preview.js";
import { CSG_LIMITS } from "./ai-design-spec.js";

function minWallFromSpec(spec) {
  let min = Infinity;
  for (const node of spec.nodes || []) {
    if (node.op !== "primitive") continue;
    const d = node.dims || {};
    if (node.primitive === "box") min = Math.min(min, ...(d.size || [Infinity]));
    if (node.primitive === "cylinder") min = Math.min(min, d.height, d.radius * 2);
    if (node.primitive === "sphere") min = Math.min(min, d.radius * 2);
    if (node.primitive === "torus") min = Math.min(min, d.minor_radius * 2);
    if (node.primitive === "extruded_polygon") min = Math.min(min, d.height);
  }
  // Hollow walls: look for a difference of coaxial cylinders.
  const cylinders = (spec.nodes || []).filter((n) => n.primitive === "cylinder");
  for (const node of spec.nodes || []) {
    if (node.op !== "difference" || !node.children) continue;
    const outer = cylinders.find((c) => c.id === node.children[0]);
    const inner = cylinders.find((c) => c.id === node.children[1]);
    if (outer && inner) min = Math.min(min, outer.dims.radius - inner.dims.radius);
  }
  return min;
}

function overhangShare(tris) {
  let down = 0, total = 0;
  const box = bounds(tris);
  for (const t of tris) {
    const ux = t[1][0] - t[0][0], uy = t[1][1] - t[0][1], uz = t[1][2] - t[0][2];
    const vx = t[2][0] - t[0][0], vy = t[2][1] - t[0][1], vz = t[2][2] - t[0][2];
    const nz = ux * vy - uy * vx;
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, nz) || 1;
    total += area;
    const onBed = t.every((p) => Math.abs(p[2] - box.min[2]) < 0.05);
    if (!onBed && nz / area < -0.7) down += area;
  }
  return total ? down / total : 0;
}

export function gateGenerated(tris, spec, evaluated) {
  const base = dfmCheck(tris);
  const box = bounds(tris);
  const bodies = evaluated && evaluated.bodyCount != null ? evaluated.bodyCount : 1;
  const wall = minWallFromSpec(spec);
  const overhang = overhangShare(tris);
  const bboxOk = box.dims.every((n) => n > 0.4 && n <= CSG_LIMITS.bbox_mm + 0.01);
  const wallOk = !(wall < CSG_LIMITS.min_wall_mm);
  const single = bodies === 1;
  const ok = Boolean(base.ok && bboxOk && wallOk && single);
  let reason = base.reason;
  if (!single) reason = "The draft is not a single body.";
  else if (!wallOk) reason = "The draft wall is thinner than 1.2 mm.";
  else if (!bboxOk) reason = "The draft does not fit a typical home printer.";
  return {
    ok,
    watertight: Boolean(base.watertight),
    bed_fit: Boolean(base.bed_fit && bboxOk),
    single_body: single,
    min_wall_mm: Number.isFinite(wall) ? Math.round(wall * 100) / 100 : null,
    overhang: overhang > 0.18,
    overhang_share: Math.round(overhang * 1000) / 1000,
    triangles: tris.length,
    size: box.dims.map((n) => Math.round(n)),
    reason: ok ? (overhang > 0.18 ? "Closed, fits the bed, overhang flagged." : "Closed and fits a typical home printer.") : reason
  };
}
