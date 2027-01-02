// Recorded Grok CSG replies for tests and preview hosts with no API key.
// These are original parametric specs, not model weights or third-party CAD.

export const RECORDED_SPECS = Object.freeze({
  knob: {
    version: 1,
    part_kind: "knob",
    fit_class: "free",
    units: "mm",
    assumptions: ["Photo shows a round appliance knob about 40 mm across.", "D-shaft bore assumed 6 mm unless a ruler is visible.", "No exact OEM drawing was provided."],
    root: "knob",
    nodes: [
      { id: "body", op: "primitive", primitive: "cylinder", dims: { height: 16, radius: 20 }, transform: { translate: [0, 0, 0], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "grip", op: "primitive", primitive: "knurl", dims: { radius: 20, height: 16, count: 20, depth: 1.1 }, transform: { translate: [0, 0, 0], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "shaft", op: "primitive", primitive: "cylinder", dims: { height: 18, radius: 3.2 }, transform: { translate: [0, 0, -1], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "outer", op: "union", children: ["body", "grip"] },
      { id: "knob", op: "difference", children: ["outer", "shaft"] }
    ]
  },
  cable_clip: {
    version: 1,
    part_kind: "cable_clip",
    fit_class: "snap",
    units: "mm",
    assumptions: ["Cable diameter assumed 6 mm.", "Clip is a snap-on C shape with 1.8 mm walls and a flat mounting tab."],
    root: "clip",
    nodes: [
      { id: "outer", op: "primitive", primitive: "cylinder", dims: { height: 12, radius: 8 }, transform: { translate: [0, 0, 0], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "inner", op: "primitive", primitive: "cylinder", dims: { height: 14, radius: 3.4 }, transform: { translate: [0, 0, -1], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "mouth", op: "primitive", primitive: "box", dims: { size: [12, 6.4, 14] }, transform: { translate: [8, 0, 6], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "tab", op: "primitive", primitive: "box", dims: { size: [10, 14, 2.4] }, transform: { translate: [-10, 0, 0], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "tube", op: "difference", children: ["outer", "inner"] },
      { id: "open", op: "difference", children: ["tube", "mouth"] },
      { id: "clip", op: "union", children: ["open", "tab"] }
    ]
  },
  clip: {
    version: 1,
    part_kind: "clip",
    fit_class: "snap",
    units: "mm",
    assumptions: ["Generic snap clip, 28 mm long, 1.6 mm walls."],
    root: "clip",
    nodes: [
      { id: "spine", op: "primitive", primitive: "box", dims: { size: [28, 10, 2] }, transform: { translate: [0, 0, 0], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "jaw", op: "primitive", primitive: "box", dims: { size: [8, 10, 12] }, transform: { translate: [10, 0, 0], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "clip", op: "union", children: ["spine", "jaw"] }
    ]
  },
  spacer: {
    version: 1,
    part_kind: "spacer",
    fit_class: "slide",
    units: "mm",
    assumptions: ["Cylindrical spacer, 12 mm OD, 6.4 mm ID, 8 mm tall."],
    root: "spacer",
    nodes: [
      { id: "outer", op: "primitive", primitive: "cylinder", dims: { height: 8, radius: 6 }, transform: { translate: [0, 0, 0], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "bore", op: "primitive", primitive: "cylinder", dims: { height: 10, radius: 3.2 }, transform: { translate: [0, 0, -1], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "spacer", op: "difference", children: ["outer", "bore"] }
    ]
  },
  bracket: {
    version: 1,
    part_kind: "bracket",
    fit_class: "free",
    units: "mm",
    assumptions: ["L-bracket 40 x 24 mm, 3 mm thick, two 4.2 mm holes."],
    root: "bracket",
    nodes: [
      { id: "base", op: "primitive", primitive: "box", dims: { size: [40, 24, 3] }, transform: { translate: [0, 0, 0], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "up", op: "primitive", primitive: "box", dims: { size: [3, 24, 28] }, transform: { translate: [-18.5, 0, 0], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "hole_a", op: "primitive", primitive: "cylinder", dims: { height: 5, radius: 2.1 }, transform: { translate: [8, 0, -1], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "hole_b", op: "primitive", primitive: "cylinder", dims: { height: 5, radius: 2.1 }, transform: { translate: [-8, 0, -1], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "ell", op: "union", children: ["base", "up"] },
      { id: "cut_a", op: "difference", children: ["ell", "hole_a"] },
      { id: "bracket", op: "difference", children: ["cut_a", "hole_b"] }
    ]
  },
  cap: {
    version: 1,
    part_kind: "cap",
    fit_class: "press",
    units: "mm",
    assumptions: ["Round end cap, 22 mm OD, 18.4 mm ID, 10 mm tall."],
    root: "cap",
    nodes: [
      { id: "outer", op: "primitive", primitive: "cylinder", dims: { height: 10, radius: 11 }, transform: { translate: [0, 0, 0], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "bore", op: "primitive", primitive: "cylinder", dims: { height: 8, radius: 9.2 }, transform: { translate: [0, 0, -0.2], rotate_deg: [0, 0, 0], scale: [1, 1, 1] } },
      { id: "cap", op: "difference", children: ["outer", "bore"] }
    ]
  }
});

export function recordedSpecFor(kind) {
  return JSON.parse(JSON.stringify(RECORDED_SPECS[kind] || RECORDED_SPECS.knob));
}

export function recordedCorrection() {
  return { matches: true, notes: "Silhouettes match the photo within the recorded draft." };
}
