import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { identifySnapObject, rankSnapMatches, catalogSizes } from "../functions/_shared/snap-object.js";
import { matchKeywords } from "../functions/api/photo-match.js";
import { linkProblem, catalogLinks } from "../scripts/check-outbound-links.mjs";
import { priceEstimate } from "../functions/_shared/estimate.js";
import "../mesh-orient.js";

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type), data])), 8 + data.length);
  return out;
}
function tubePng() {
  const w = 320, h = 180;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const tube = y > 70 && y < 110 && x > 24 && x < 296;
      const i = y * (w * 3 + 1) + 1 + x * 3;
      raw[i] = tube ? 90 : 230;
      raw[i + 1] = tube ? 90 : 230;
      raw[i + 2] = tube ? 96 : 230;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

test("vacuum extension tube fixture does not lead with nozzle, handle or clip", () => {
  mkdirSync(new URL("./fixtures/", import.meta.url), { recursive: true });
  const png = tubePng();
  writeFileSync(new URL("./fixtures/vacuum-extension-tube.png", import.meta.url), png);
  assert.ok(png.length > 100);
  const object = identifySnapObject("vacuum extension tube 32 mm", {
    product: { name: "vacuum extension tube", confidence: 0.82 },
    parts: [{ label: "extension tube" }]
  });
  assert.equal(object.label, "vacuum extension tube");
  assert.equal(object.diameter_mm, 32);
  const ranked = rankSnapMatches(matchKeywords("vacuum extension tube"), object, "vacuum extension tube");
  assert.equal(ranked[0].title, "No exact file yet");
  assert.equal(ranked[0].route, "needs_designer");
  const lead = ranked[0].title.toLowerCase();
  assert.doesNotMatch(lead, /crevice|nozzle|handle|clip/);
  for (const card of ranked.slice(1)) assert.equal(card.relation, "Related, not the same part");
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
  assert.match(photo, /Your last snap|persistSnap/);
  assert.match(photo, /noopener noreferrer/);
  assert.match(readFileSync(new URL("../hero-switch.js", import.meta.url), "utf8"), /Your last snap/);
});
