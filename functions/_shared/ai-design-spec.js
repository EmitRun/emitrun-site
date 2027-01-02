// Parametric CSG spec for functional AI drafts. JSON only: never executable code.
import { FIT_CLASSES } from "./fit-model.js";

export const CSG_LIMITS = Object.freeze({
  bbox_mm: 256,
  max_nodes: 48,
  min_wall_mm: 1.2,
  min_feature_mm: 0.8,
  max_polygon: 32,
  max_assumptions: 12
});

export const FUNCTIONAL_KINDS = Object.freeze(["knob", "clip", "cable_clip", "bracket", "cap", "spacer"]);
export const PRIMITIVES = Object.freeze(["cylinder", "box", "sphere", "torus", "extruded_polygon", "thread", "knurl"]);
export const BOOL_OPS = Object.freeze(["union", "difference", "intersection"]);

const ORGANIC = /\b(figurine|statue|toy|organic|sculpture|bust|doll|animal|character|miniature figure)\b/i;
const FUNCTIONAL = /\b(knob|dial|clip|clamp|cable[- ]?clip|bracket|cap|lid|spacer|washer|bushing|standoff)\b/i;

export function isOrganicLabel(text) {
  return ORGANIC.test(String(text || ""));
}

export function functionalKind(text) {
  const t = String(text || "").toLowerCase();
  if (isOrganicLabel(t) && !FUNCTIONAL.test(t)) return "";
  if (/\bcable[- ]?clip\b/.test(t) || (/\bcable\b/.test(t) && /\bclip\b/.test(t))) return "cable_clip";
  if (/\b(knob|dial)\b/.test(t)) return "knob";
  if (/\b(clip|clamp|latch)\b/.test(t)) return "clip";
  if (/\bbracket\b/.test(t)) return "bracket";
  if (/\b(spacer|washer|standoff|bushing)\b/.test(t)) return "spacer";
  if (/\b(cap|lid|end[- ]?cap)\b/.test(t)) return "cap";
  return FUNCTIONAL.test(t) ? "knob" : "";
}

export function isFunctionalPart(hints) {
  const text = [hints && hints.label, hints && hints.kind, hints && hints.synonyms, hints && hints.description].filter(Boolean).join(" ");
  if (isOrganicLabel(text) && !functionalKind(text)) return false;
  return Boolean(functionalKind(text) || (hints && FUNCTIONAL_KINDS.includes(hints.kind)));
}

function num(v, min, max) {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function vec3(v, min, max) {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const out = v.map((n) => num(n, min, max));
  return out.every((n) => n != null) ? out : null;
}

function fail(reason) {
  return { ok: false, reason };
}

function checkPrimitive(node) {
  const p = node.primitive;
  const d = node.dims && typeof node.dims === "object" ? node.dims : {};
  if (p === "box") {
    const size = vec3(d.size || [d.x, d.y, d.z], CSG_LIMITS.min_feature_mm, CSG_LIMITS.bbox_mm);
    if (!size) return "Box needs size [x,y,z] in mm.";
    node.dims = { size };
  } else if (p === "cylinder") {
    const height = num(d.height, CSG_LIMITS.min_feature_mm, CSG_LIMITS.bbox_mm);
    const radius = num(d.radius != null ? d.radius : (d.diameter != null ? d.diameter / 2 : null), CSG_LIMITS.min_feature_mm / 2, CSG_LIMITS.bbox_mm / 2);
    const radius_top = d.radius_top == null ? radius : num(d.radius_top, 0, CSG_LIMITS.bbox_mm / 2);
    if (height == null || radius == null || radius_top == null) return "Cylinder needs height and radius in mm.";
    node.dims = { height, radius, radius_top };
  } else if (p === "sphere") {
    const radius = num(d.radius, CSG_LIMITS.min_feature_mm / 2, CSG_LIMITS.bbox_mm / 2);
    if (radius == null) return "Sphere needs radius in mm.";
    node.dims = { radius };
  } else if (p === "torus") {
    const major = num(d.major_radius, CSG_LIMITS.min_wall_mm, CSG_LIMITS.bbox_mm / 2);
    const minor = num(d.minor_radius, CSG_LIMITS.min_feature_mm / 2, CSG_LIMITS.bbox_mm / 4);
    if (major == null || minor == null || minor >= major) return "Torus needs major_radius > minor_radius.";
    node.dims = { major_radius: major, minor_radius: minor };
  } else if (p === "extruded_polygon") {
    const height = num(d.height, CSG_LIMITS.min_feature_mm, CSG_LIMITS.bbox_mm);
    const poly = Array.isArray(node.polygon) ? node.polygon : d.polygon;
    if (height == null || !Array.isArray(poly) || poly.length < 3 || poly.length > CSG_LIMITS.max_polygon) return "Extruded polygon needs 3–32 points and a height.";
    const polygon = [];
    for (const pt of poly) {
      const xy = Array.isArray(pt) ? [num(pt[0], -CSG_LIMITS.bbox_mm, CSG_LIMITS.bbox_mm), num(pt[1], -CSG_LIMITS.bbox_mm, CSG_LIMITS.bbox_mm)] : null;
      if (!xy || xy[0] == null || xy[1] == null) return "Polygon points must be [x,y] in mm.";
      polygon.push(xy);
    }
    node.dims = { height };
    node.polygon = polygon;
  } else if (p === "thread") {
    const radius = num(d.radius, CSG_LIMITS.min_wall_mm, CSG_LIMITS.bbox_mm / 2);
    const pitch = num(d.pitch, 0.6, 8);
    const height = num(d.height, CSG_LIMITS.min_feature_mm, 80);
    if (radius == null || pitch == null || height == null) return "Thread approximation needs radius, pitch and height.";
    node.dims = { radius, pitch, height, depth: num(d.depth, 0.4, 3) || Math.min(1.2, pitch * 0.4) };
  } else if (p === "knurl") {
    const radius = num(d.radius, CSG_LIMITS.min_wall_mm, CSG_LIMITS.bbox_mm / 2);
    const height = num(d.height, CSG_LIMITS.min_feature_mm, CSG_LIMITS.bbox_mm);
    const count = Math.round(num(d.count, 8, 48) || 16);
    const depth = num(d.depth, 0.3, 2) || 0.6;
    if (radius == null || height == null) return "Knurl needs radius and height.";
    node.dims = { radius, height, count, depth };
  } else {
    return "Unknown primitive.";
  }
  return "";
}

export function validateSpec(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail("Spec must be a JSON object.");
  raw = JSON.parse(JSON.stringify(raw));
  if (raw.code || raw.scad || raw.openscad || raw.javascript) return fail("Executable code is not accepted.");
  const kind = FUNCTIONAL_KINDS.includes(raw.part_kind) ? raw.part_kind : "";
  if (!kind) return fail("Only functional parts are in scope.");
  const fit = FIT_CLASSES.includes(raw.fit_class) ? raw.fit_class : "free";
  const nodesIn = Array.isArray(raw.nodes) ? raw.nodes : [];
  if (!nodesIn.length || nodesIn.length > CSG_LIMITS.max_nodes) return fail("Node count is outside the allowed range.");
  const ids = new Set();
  const nodes = [];
  for (const src of nodesIn) {
    if (!src || typeof src !== "object") return fail("Each node must be an object.");
    const id = String(src.id || "").slice(0, 40);
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(id) || ids.has(id)) return fail("Each node needs a unique id.");
    ids.add(id);
    const node = { id, op: src.op === "boolean" || BOOL_OPS.includes(src.op) ? (BOOL_OPS.includes(src.boolean) ? src.boolean : src.op) : "primitive" };
    if (BOOL_OPS.includes(node.op)) {
      const children = Array.isArray(src.children) ? src.children.map(String) : [];
      if (children.length < 2 || children.length > 8) return fail("Boolean nodes need 2–8 children.");
      node.children = children;
    } else {
      node.op = "primitive";
      node.primitive = PRIMITIVES.includes(src.primitive) ? src.primitive : "";
      if (!node.primitive) return fail("Unknown primitive.");
      node.dims = src.dims || {};
      node.polygon = src.polygon;
      const err = checkPrimitive(node);
      if (err) return fail(err);
    }
    const t = src.transform && typeof src.transform === "object" ? src.transform : {};
    node.transform = {
      translate: vec3(t.translate || [0, 0, 0], -CSG_LIMITS.bbox_mm, CSG_LIMITS.bbox_mm) || [0, 0, 0],
      rotate_deg: vec3(t.rotate_deg || [0, 0, 0], -360, 360) || [0, 0, 0],
      scale: vec3(t.scale || [1, 1, 1], 0.05, 8) || [1, 1, 1]
    };
    nodes.push(node);
  }
  for (const node of nodes) {
    if (node.children) for (const child of node.children) if (!ids.has(child)) return fail("Boolean child id is missing.");
  }
  const root = String(raw.root || nodes[nodes.length - 1].id);
  if (!ids.has(root)) return fail("Root node is missing.");
  const assumptions = Array.isArray(raw.assumptions) ? raw.assumptions.map((s) => String(s).slice(0, 160)).slice(0, CSG_LIMITS.max_assumptions) : [];
  return {
    ok: true,
    spec: {
      version: 1,
      part_kind: kind,
      fit_class: fit,
      units: "mm",
      assumptions,
      nodes,
      root
    }
  };
}

export const CSG_JSON_SCHEMA = Object.freeze({
  type: "object",
  additionalProperties: false,
  required: ["part_kind", "fit_class", "nodes", "root", "assumptions"],
  properties: {
    version: { type: "integer" },
    part_kind: { type: "string", enum: FUNCTIONAL_KINDS.slice() },
    fit_class: { type: "string", enum: FIT_CLASSES.slice() },
    units: { type: "string" },
    assumptions: { type: "array", items: { type: "string" }, maxItems: 12 },
    root: { type: "string" },
    nodes: {
      type: "array",
      minItems: 1,
      maxItems: 48,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "op"],
        properties: {
          id: { type: "string" },
          op: { type: "string", enum: ["primitive", "union", "difference", "intersection"] },
          primitive: { type: "string", enum: PRIMITIVES.slice() },
          children: { type: "array", items: { type: "string" } },
          polygon: { type: "array", items: { type: "array", items: { type: "number" } } },
          dims: { type: "object" },
          transform: {
            type: "object",
            additionalProperties: false,
            properties: {
              translate: { type: "array", items: { type: "number" } },
              rotate_deg: { type: "array", items: { type: "number" } },
              scale: { type: "array", items: { type: "number" } }
            }
          }
        }
      }
    }
  }
});

export const CORRECTION_JSON_SCHEMA = Object.freeze({
  type: "object",
  additionalProperties: false,
  required: ["matches", "notes"],
  properties: {
    matches: { type: "boolean" },
    notes: { type: "string" },
    spec: CSG_JSON_SCHEMA
  }
});
