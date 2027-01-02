import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { identifySnapObject, rankSnapMatches, catalogSizes } from "../functions/_shared/snap-object.js";
import { matchKeywords } from "../functions/api/photo-match.js";
import { linkProblem, catalogLinks } from "../scripts/check-outbound-links.mjs";
import { priceEstimate } from "../functions/_shared/estimate.js";
import "../mesh-orient.js";

test("vacuum extension tube fixture does not lead with nozzle, handle or clip", async () => {
  // Crop from Wikimedia Commons File:Staubsauger Zubehoer.jpg by Markus Schweiss, CC BY-SA 3.0.
  const fixture = readFileSync(new URL("./fixtures/vacuum-extension-tube.png", import.meta.url));
  assert.ok(fixture.length > 10000, "fixture should be a real tube photo, not a generated bar");
  assert.equal(fixture[0], 0x89);
  const object = identifySnapObject("vacuum extension tube 32 mm", {
    product: { name: "vacuum extension tube", confidence: 0.82 },
    parts: [{ label: "extension tube" }]
  });
  assert.equal(object.label, "vacuum extension tube");
  assert.equal(object.diameter_mm, 32);
  const fromTubeParts = identifySnapObject("hair dryer", {
    product: { name: "hair dryer", confidence: 0.8 },
    parts: [{ label: "handle" }, { label: "metal tube" }]
  });
  assert.equal(fromTubeParts.label, "vacuum extension tube");
  const fromHosePipe = identifySnapObject("vacuum cleaner hose", {
    product: { name: "vacuum cleaner hose", confidence: 0.8 },
    parts: [{ label: "hose" }, { label: "pipe" }]
  });
  assert.equal(fromHosePipe.label, "vacuum extension tube");
  const ranked = rankSnapMatches(matchKeywords("vacuum extension tube"), object, "vacuum extension tube");
  assert.equal(ranked[0].title, "No exact file yet");
  assert.equal(ranked[0].route, "needs_designer");
  const lead = ranked[0].title.toLowerCase();
  assert.doesNotMatch(lead, /crevice|nozzle|handle|clip/);
  for (const card of ranked.slice(1)) {
    assert.equal(card.relation, "Related, not the same part");
    assert.doesNotMatch(String(card.title || "").toLowerCase(), /toothpaste|end cap|cable or hose clip|crevice|nozzle|wand clip/);
  }
  const { buildSnapOptions } = await import("../functions/_shared/snap-options.js");
  const options = buildSnapOptions(ranked, object, "vacuum extension tube", 0.9);
  assert.equal(options[0].title, "Made for you");
  assert.equal(options[0].summary, "We'll have it designed for you");
  assert.ok(options.length >= 1 && options.length <= 4);
  assert.ok(options.every((card) => card.mesh_url || card.thumbnail));
  assert.match(options[0].size_line, /32 mm tube/);
  if (options[1]) assert.match(options[1].size_line, /adapter/i);
});

test("every catalog part orients upright and matches listed dimensions within 5%", () => {
  const orient = globalThis.EmitRunMeshOrient;
  for (const row of catalogSizes()) {
    const [x, y, z] = row.size_mm;
    const box = [
      [[0, 0, 0], [x, 0, 0], [x, y, 0]],
      [[0, 0, z], [x, y, z], [0, y, z]]
    ];
    // Start on its side, then auto-orient.
    const sideways = { rawTris: box.map((t) => t.map((p) => [p[2], p[0], p[1]])) };
    const upright = orient.orientMesh(sideways);
    assert.ok(upright.dims[2] > 0, row.slug);
    assert.equal(Math.round(upright.min[2]), 0, row.slug);
    assert.ok(orient.bboxMatches(upright.dims, row.size_mm, 0.05), row.slug + " " + upright.dims.join("x"));
  }
});

test("outbound link check flags homepage and country redirects", () => {
  assert.match(linkProblem("https://www.printables.com/model/663699-3d4u-by-miele-micro-handle-small-hose", "https://www.miele.com/", 200), /homepage|path/);
  assert.match(linkProblem("https://www.miele.com/en/com/3d4u-3d-printing-instructions-6343.htm", "https://www.miele.com/en/com/", 200), /path|homepage/);
  assert.equal(linkProblem("https://www.printables.com/model/115293-vacuum-crevice-tool-for-32mm-tube", "https://www.printables.com/model/115293-vacuum-crevice-tool-for-32mm-tube", 200), "");
  const links = catalogLinks();
  assert.ok(links.some((u) => u.includes("/model/663699-3d4u-by-miele-micro-handle-small-hose")));
  assert.ok(links.every((u) => !/^https:\/\/www\.miele\.com\/?$/.test(u)));
});

test("geometry changes grams and the minimum job price is explicit", () => {
  const small = priceEstimate({ size: [32, 32, 140] });
  const tube = priceEstimate({ size: [32, 32, 450] });
  assert.ok(tube.grams > small.grams);
  if (small.minimumApplied) assert.match(small.text, /minimum job price/);
  const photo = readFileSync(new URL("../photo-match.js", import.meta.url), "utf8");
  assert.doesNotMatch(photo, /Shape preview/);
  assert.doesNotMatch(photo, /Which is closest/);
  assert.doesNotMatch(photo, /Is it this one\?/);
  assert.match(photo, /Best match/);
  assert.match(photo, /Compare with my photo/);
  assert.match(photo, /snap-view-pill/);
  assert.match(photo, /heldMeshUrl/);
  assert.match(photo, /prefers-reduced-motion/);
  assert.doesNotMatch(photo, /files\.printables\.com|getDownloadLink/);
  assert.match(photo, /Help improve EmitRun/);
  assert.match(photo, /We'll have it designed for you/);
  assert.match(photo, /m\.made_for_you && m\.mesh_url\) return "Yes, this one"/);
  assert.match(photo, /searching: function \(text\) \{[\s\S]*photoUrl = null/);
  assert.match(photo, /localStorage/);
  assert.match(photo, /persistSnap/);
  assert.doesNotMatch(photo, /Ask a designer/);
  assert.doesNotMatch(photo, /We think this is/);
  assert.match(photo, /We can't print the/);
  assert.match(photo, /noopener noreferrer/);
  const sheet = readFileSync(new URL("../hero-switch.js", import.meta.url), "utf8");
  assert.match(sheet, /Your part:/);
  assert.doesNotMatch(sheet, /results\.innerHTML = ""/);
  const css = readFileSync(new URL("../hero-switch.css", import.meta.url), "utf8");
  assert.match(css, /buyer-sheet-open \.snap-preview-stage\{[^}]*flex:1 1 auto/);
  assert.match(css, /buyer-sheet-open \.snap-preview-stage:has\(\.buyer-source-thumb\)\{[^}]*aspect-ratio:auto/);
  assert.doesNotMatch(css, /buyer-sheet-open \.snap-preview-stage:has\(\.buyer-source-thumb\)\{[^}]*aspect-ratio:1200\/630/);
  assert.match(css, /buyer-sheet-open \.snap-sticky-bar/);
});
