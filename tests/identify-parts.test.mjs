import test from "node:test";
import assert from "node:assert/strict";
import {
  parseIdentifyResult, assignRoute, extractSpec, kitFromParts, sanitizeKitParts,
  dryRunIdentify, identifyPhoto, HIDDEN_LABEL, SCALE_LABEL, ROUTES
} from "../functions/_shared/identify-parts.js";
import { onRequest as photo } from "../functions/api/photo-match.js";
import { onRequest as identifyApi } from "../functions/api/identify-parts.js";
import { onRequest as mcp } from "../functions/mcp.js";
import { priceEstimate } from "../functions/_shared/estimate.js";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

function quotaDb() {
  return { prepare() { return { bind() { return { async first() { return { calls: 1 }; } }; } }; } };
}

test("parseIdentifyResult reads product, boxes, hidden parts and scale", () => {
  const parsed = parseIdentifyResult(JSON.stringify({
    product: { brand: "Bosch", model: "SMS", name: "dishwasher rack", confidence: 0.82 },
    parts: [
      { id: 1, label: "rack wheel", broken: true, box: { x: 0.1, y: 0.2, w: 0.2, h: 0.2 } },
      { id: 2, label: "internal axle", hidden: true, visible: false }
    ],
    damaged: { part_id: 1, kind: "broken" },
    scale: { present: true, kind: "coin", label: "quarter", known_mm: 24, box: { x: 0.7, y: 0.7, w: 0.1, h: 0.1 } },
    keywords: "dishwasher, rack wheel"
  }));
  assert.equal(parsed.from_json, true);
  assert.equal(parsed.product.brand, "Bosch");
  assert.equal(parsed.parts[0].box.w, 0.2);
  assert.equal(parsed.parts[1].hidden, true);
  assert.equal(parsed.parts[1].note, HIDDEN_LABEL);
  assert.equal(parsed.parts[1].box, null);
  assert.equal(parsed.parts[0].approx_size.label, SCALE_LABEL);
  assert.equal(parsed.parts[0].approx_size.exact, false);
  assert.equal(parsed.damaged.part_id, 1);
});

test("truncated JSON from the vision model is repaired into parts", () => {
  const parsed = parseIdentifyResult('{"product":{"brand":"Sony","model":"DualShock 4","name":"controller","confidence":0.9},"parts":[{"id":1,"label":"analog stick","box":{"x":0.2,"y":0.3,"w":0.1,"h":0.1}},{"id":2,"label":"face buttons"');
  assert.equal(parsed.from_json, true);
  assert.equal(parsed.product.brand, "Sony");
  assert.ok(parsed.parts.length >= 1);
  assert.equal(parsed.parts[0].label, "analog stick");
});

test("keyword fallback still works when vision returns the old comma list", () => {
  const parsed = parseIdentifyResult("unsafe, mains wall plug");
  assert.equal(parsed.from_json, false);
  assert.equal(parsed.unsafe, true);
  assert.match(parsed.keywords, /mains wall plug/);
});

test("route assignment covers all four next steps", () => {
  const printable = assignRoute(
    { label: "dishwasher rack wheel" },
    [{ title: "Bosch dishwasher rack wheel", url: "https://www.printables.com/model/509143-bosch-dishwasher-wheel", license: "CC BY-NC", commercial_ok: false, needs_designer_permission: true }],
    { name: "dishwasher" }
  );
  const loose = assignRoute(
    { label: "odd plastic clip" },
    [{ title: "Metric set screws, M3 x 6 mm cup point", url: "https://www.step.parts/parts/cup", license: "MIT" }],
    {}
  );
  assert.equal(loose.route, "needs_designer");
  assert.equal(printable.route, "printable_file_found");
  assert.equal(printable.route_label, ROUTES.printable_file_found);
  assert.equal(printable.file.needs_designer_permission, true);

  const shelf = assignRoute({ label: "M4x12 screw", spec: "M4x12" }, [], {});
  assert.equal(shelf.route, "buy_off_the_shelf");
  assert.equal(extractSpec({ label: "M4x12 screw" }), "M4x12 screw");
  assert.match(shelf.route_link, /duckduckgo/);
  assert.match(shelf.route_reason, /does not sell/);

  const designer = assignRoute({ label: "odd plastic drawer handle" }, [
    { title: "Search Printables", url: "https://www.printables.com/search/models?q=handle", search_link: true },
    { title: "Drawer track clip", url: "https://www.printables.com/model/357785-drawer-track-clip", license: "CC BY-NC" }
  ], {});
  assert.equal(designer.route, "needs_designer");
  assert.match(designer.route_reason, /No file yet/);

  const glass = assignRoute({ label: "glass oven door", material_hint: "glass" }, [], {});
  assert.equal(glass.route, "not_printable");
  assert.match(glass.route_reason, /Glass/);

  const metal = assignRoute({ label: "steel load-bearing hinge", material_hint: "metal" }, [], {});
  assert.equal(metal.route, "not_printable");

  const food = assignRoute({ label: "kettle spout that touches hot food" }, [], {});
  assert.equal(food.route, "not_printable");
  const plate = assignRoute({ label: "plate" }, [], {});
  assert.equal(plate.route, "not_printable");

  const electric = assignRoute({ label: "mains wall plug" }, [], {});
  assert.equal(electric.route, "not_printable");
});

test("kit totals use the pricing breakdown and allow swarm split", () => {
  const parts = [
    { id: 1, label: "clip", printable: true, route: "needs_designer", route_label: ROUTES.needs_designer, material: "PLA", estimate: priceEstimate({ slug: "drawer-shelf-clip" }) },
    { id: 2, label: "wheel", printable: true, route: "printable_file_found", route_label: ROUTES.printable_file_found, material: "PLA", file: { url: "https://www.printables.com/model/1", license: "CC BY" }, estimate: priceEstimate({ slug: "dishwasher-rack-wheel" }) },
    { id: 3, label: "M4 screw", printable: false, route: "buy_off_the_shelf" }
  ];
  const kit = kitFromParts(parts, [1, 2, 3]);
  assert.equal(kit.parts.length, 2);
  assert.equal(kit.split_allowed, true);
  assert.match(kit.swarm_note, /several makers/);
  assert.equal(kit.kit_total.low, parts[0].estimate.low + parts[1].estimate.low);
  assert.equal(kit.kit_total.high, parts[0].estimate.high + parts[1].estimate.high);
  if (kit.kit_total.low === kit.kit_total.high) assert.match(kit.kit_total.text, /minimum job price/);
  else assert.match(kit.kit_total.text, /^about \$/);
  assert.match(kit.pilot, /Estimate, not a quote/);
  const stored = sanitizeKitParts(kit.parts);
  assert.equal(stored[0].route, "needs_designer");
  assert.equal(stored[1].file_ref, "https://www.printables.com/model/1");
});

test("dry_run identify_parts returns routes without vision", async () => {
  const dry = dryRunIdentify();
  assert.equal(dry.dry_run, true);
  assert.ok(dry.parts.every((p) => p.route && p.route_label));
  const api = await identifyApi({
    request: new Request("https://emitrun.com/api/identify-parts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dry_run: true }) }),
    env: {}
  });
  assert.equal(api.status, 200);
  const body = await api.json();
  assert.equal(body.dry_run, true);
  const rpc = await mcp({
    request: new Request("https://emitrun.com/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "identify_parts", arguments: { dry_run: true } } }) }),
    env: {}
  });
  const listed = await rpc.json();
  assert.equal(listed.result.structuredContent.parts[0].route, "printable_file_found");
});

test("identifyPhoto assigns a route to every part", async () => {
  const env = {
    AI: {
      async run() {
        return { choices: [{ message: { content: JSON.stringify({
          product: { brand: "Acme", model: "Pad", name: "game controller", confidence: 0.7 },
          parts: [
            { id: 1, label: "battery cover", broken: true, box: { x: 0.2, y: 0.2, w: 0.3, h: 0.2 } },
            { id: 2, label: "M2x6 screw", spec: "M2x6", box: { x: 0.6, y: 0.6, w: 0.1, h: 0.1 } },
            { id: 3, label: "glass lens", material_hint: "glass", box: { x: 0.4, y: 0.1, w: 0.2, h: 0.1 } }
          ],
          keywords: "game controller, battery cover"
        }) } }] };
      }
    }
  };
  const fetchImpl = async () => ({ ok: true, json: async () => ({ items: [] }) });
  const result = await identifyPhoto(env, jpeg, "image/jpeg", { fetchImpl });
  assert.equal(result.parts.length, 3);
  for (const part of result.parts) {
    assert.ok(part.route, part.label);
    assert.ok(ROUTES[part.route], part.route);
    assert.ok(part.route_link);
  }
  assert.equal(result.parts.find((p) => p.id === 2).route, "buy_off_the_shelf");
  assert.equal(result.parts.find((p) => p.id === 3).route, "not_printable");
  assert.equal(result.split_allowed, true);
  assert.equal(result.stored, false);
});

test("homepage photo-match still accepts keyword vision replies", async () => {
  const env = { DB: quotaDb(), AI: { async run(model, input) {
    if (input.messages && input.messages[0] && !Array.isArray(input.messages[0])) {
      return { choices: [{ message: { content: "dishwasher, rack wheel" } }] };
    }
    throw new Error("no embedding");
  } } };
  const fd = new FormData();
  fd.append("photo", new Blob([jpeg], { type: "image/jpeg" }), "photo.jpg");
  const r = await photo({ request: new Request("https://emitrun.com/api/photo-match", { method: "POST", body: fd }), env });
  const d = await r.json();
  assert.equal(r.status, 200, JSON.stringify(d));
  assert.equal(d.ok, true);
  assert.match(d.description, /dishwasher/);
});
