import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { draftMesh, encodeGlb, decodeGlb, licensePolicy, orientTris, sizeLine, draftKind } from "../functions/_shared/mesh-preview.js";
import { PARTS } from "../functions/_shared/parts-catalog.js";
import { modelThumb } from "../functions/_shared/model-thumbs.js";
import { buildSnapOptions } from "../functions/_shared/snap-options.js";
import { identifySnapObject, rankSnapMatches } from "../functions/_shared/snap-object.js";
import { matchKeywords } from "../functions/api/photo-match.js";
import { onRequest as meshApi } from "../functions/api/part-mesh.js";
import { onRequest as eventApi } from "../functions/api/snap-match-event.js";
import "../mesh-orient.js";

test("draft tube is Z-up, true 32 mm scale, and stays under 300 KB as GLB", () => {
  const mesh = draftMesh("tube", { diameter: 32, length: 180 });
  assert.ok(Math.abs(mesh.dims[0] - 32) < 1.5, mesh.dims.join("x"));
  assert.ok(Math.abs(mesh.dims[2] - 180) < 1.5, mesh.dims.join("x"));
  assert.equal(Math.round(mesh.min[2]), 0);
  assert.equal(mesh.size_line, "32 mm tube, 180 mm long");
  assert.equal(draftKind("metal connector"), "block");
  assert.equal(draftKind("vacuum extension tube"), "tube");
  assert.equal(draftKind("USB or Lightning cable protector"), "sleeve");
  const glb = encodeGlb(mesh.rawTris);
  assert.ok(glb.bytes.byteLength < 300 * 1024, String(glb.bytes.byteLength));
  const back = decodeGlb(glb.bytes.buffer);
  assert.ok(back.rawTris.length > 20);
  const sideways = mesh.rawTris.map((t) => t.map((p) => [p[2], p[0], p[1]]));
  const upright = globalThis.EmitRunMeshOrient.orientMesh({ rawTris: sideways });
  assert.equal(Math.round(upright.min[2]), 0);
  assert.ok(upright.dims[2] > upright.dims[0]);
});

test("licence gate allows CC BY display and blocks home-only and ND files", () => {
  assert.equal(licensePolicy("CC BY").display, true);
  assert.equal(licensePolicy("CC BY-SA").maker_print, true);
  assert.equal(licensePolicy("CC BY-NC").display, true);
  assert.equal(licensePolicy("CC BY-NC").maker_print, false);
  assert.equal(licensePolicy("CC BY-NC-ND").display, false);
  assert.equal(licensePolicy("CC BY", { homeOnly: true }).display, false);
  assert.equal(licensePolicy("GNU General Public License v2.0").display, false);
});

test("describe search for a dishwasher rack wheel keeps the Printables thumbnail", async () => {
  const { onRequest } = await import("../functions/api/transcribe.js");
  const res = await onRequest({
    request: new Request("https://emitrun.com/api/transcribe", { method: "POST", body: (() => { const fd = new FormData(); fd.append("text", "dishwasher rack wheel"); return fd; })() }),
    env: {}
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  const lead = (body.options || body.matches || [])[0];
  assert.ok(lead, "describe search should return a preview option");
  assert.match(String(lead.model && lead.model.designer || ""), /cedarrapidsboy/);
  assert.ok(lead.thumbnail || lead.mesh_url, "Printables match must carry a thumbnail or mesh");
  assert.doesNotMatch(String(lead.mesh_url || ""), /draft=block/);
  const photo = readFileSync(new URL("../photo-match.js", import.meta.url), "utf8");
  assert.match(photo, /No exact file yet/);
  assert.match(photo, /buyer-source-thumb/);
});

test("earphone cable options show a real protector preview, not a generic box", () => {
  const object = identifySnapObject("earphone cable", { product: { name: "earphone cable", confidence: 0.9 }, parts: [{ label: "cable" }] });
  const ranked = rankSnapMatches(matchKeywords("earphone cable"), object, "earphone cable");
  const options = buildSnapOptions(ranked, object, "earphone cable", 0.9);
  assert.ok(options.length >= 1 && options.length <= 4);
  assert.equal(options[0].slug, "usb-lightning-cable-protector");
  assert.ok(options[0].thumbnail || options[0].mesh_url);
  assert.ok(options.every((card) => !card.mesh_url || !/[?&]draft=block(?:&|$)/.test(card.mesh_url)));
  assert.ok(options.every((card) => card.thumbnail || (card.mesh_url && !/draft=block/.test(card.mesh_url)) || card.slug === "no-exact-file"));
  const sleeve = options.find((card) => card.made_for_you);
  if (sleeve) assert.match(sleeve.mesh_url, /draft=sleeve/);
  const viewer = readFileSync(new URL("../viewer3d.js", import.meta.url), "utf8");
  assert.match(viewer, /modelR \* 2\.35/);
  assert.match(viewer, /!opts\.cardPreview/);
});

test("vacuum options lead with Made for you and the carousel labels stay quiet", () => {
  const object = identifySnapObject("vacuum extension tube", { product: { name: "vacuum extension tube", confidence: 0.9 }, parts: [{ label: "extension tube" }] });
  const ranked = rankSnapMatches(matchKeywords("vacuum extension tube"), object, "vacuum extension tube");
  const options = buildSnapOptions(ranked, object, "vacuum extension tube", 0.9);
  assert.equal(options[0].slug, "made-for-you");
  assert.ok(options[0].mesh_url.includes("draft=tube"));
  if (options[1]) assert.match(options[1].size_line, /adapter/i);
  assert.ok(options.length >= 1 && options.length <= 4);
  assert.ok(options.every((card) => card.mesh_url || card.thumbnail));
  assert.ok(options.slice(1).every((card) => card.related && card.relation === "Related, not the same part"));
  for (const part of PARTS) for (const model of part.models || []) {
    const id = ((model.url || "").match(/printables\.com\/model\/(\d+)/i) || [])[1];
    if (id) assert.match(modelThumb(id), /^https:\/\/media\.printables\.com\//);
  }
  assert.ok(options.every((card) => !/toothpaste|end cap|cable or hose clip|crevice|nozzle|wand clip/i.test(card.title)));
  const meshApi = readFileSync(new URL("../functions/api/part-mesh.js", import.meta.url), "utf8");
  assert.doesNotMatch(meshApi, /files\.printables\.com|filePreviewPath|getDownloadLink|api\.printables\.com/);
  const photo = readFileSync(new URL("../photo-match.js", import.meta.url), "utf8");
  assert.match(photo, /Best match/);
  assert.match(photo, /Other options/);
  assert.doesNotMatch(photo, /Which is closest/);
  assert.doesNotMatch(photo, /Shape preview/);
  assert.match(readFileSync(new URL("../privacy.html", import.meta.url), "utf8"), /Help improve EmitRun/);
});

test("draft mesh endpoint returns a GLB and missing match table fails soft", async () => {
  const res = await meshApi({ request: new Request("https://emitrun.com/api/part-mesh?draft=tube&d=32"), env: {} });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "model/gltf-binary");
  const buf = await res.arrayBuffer();
  assert.ok(buf.byteLength < 300 * 1024);
  const event = await eventApi({
    request: new Request("https://emitrun.com/api/snap-match-event", {
      method: "POST",
      headers: { "content-type": "application/json", Origin: "https://emitrun.com" },
      body: JSON.stringify({ snap_id: "stest1", identified_type: "vacuum extension tube", confidence: 0.9, options: [{ id: "made-for-you:1", rank: 1 }], chosen: "none", dwell_ms: 1200 })
    }),
    env: { DB: { prepare() { return { bind() { return { async run() { throw new Error("no such table: snap_match_events"); } }; } }; } } }
  });
  assert.equal(event.status, 200);
  const body = await event.json();
  assert.equal(body.ok, true);
  assert.equal(body.stored, false);
});

test("size line names a tube in millimetres", () => {
  assert.equal(sizeLine("tube", [32, 32, 180], 32), "32 mm tube, 180 mm long");
  const oriented = orientTris(draftMesh("knob").rawTris);
  assert.equal(Math.round(oriented.min[2]), 0);
});
