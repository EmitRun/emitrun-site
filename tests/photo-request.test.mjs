// Photo-to-request flow: a homepage photo request stores the photo privately, with hidden metadata stripped on the server.
import { onRequest, stripJpegMetadata, cleanPhoto } from "../functions/api/intake.js";
import { matchKeywords } from "../functions/api/photo-match.js";
import { rankByPictureDetailed } from "../functions/_shared/picture-match.js";
import { sqliteDb } from "./sqlite-helper.mjs";

function assert(cond, msg) { if (!cond) throw new Error(msg); }

// Minimal JPEG: SOI, APP0 JFIF, optional APP1 EXIF, APP2 ICC and COM segments, SOS, data, EOI.
function jpeg(withMeta) {
  const parts = [[0xff, 0xd8], [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]];
  if (withMeta) parts.push(
    [0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00],
    [0xff, 0xe2, 0x00, 0x06, 0x49, 0x43, 0x43, 0x00],
    [0xff, 0xfe, 0x00, 0x04, 0x68, 0x69]
  );
  parts.push([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0x00, 0x33, 0xff, 0xd9]);
  return new Uint8Array(parts.flat());
}
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
function hasMetaMarker(b) {
  for (let i = 2; i + 1 < b.length; i++) if (b[i] === 0xff && ((b[i + 1] >= 0xe1 && b[i + 1] <= 0xef) || b[i + 1] === 0xfe)) return true;
  return false;
}

async function post(photo, env, type = "image/jpeg") {
  const fd = new FormData();
  fd.append("payload", JSON.stringify({
    role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: true,
    data: { project: "Dishwasher rack wheel", region: "1234 AB", needed_within: "asap", file_details: "Photo request from the homepage." }
  }));
  fd.append("photo", new Blob([photo], { type }), "photo.jpg");
  const res = await onRequest({ request: new Request("https://emitrun.com/api/intake", { method: "POST", body: fd }), env });
  return { status: res.status, json: await res.json() };
}

assert(eq(stripJpegMetadata(jpeg(true)), jpeg(false)), "APP1, APP2 and COM stripped, APP0 and scan kept");
assert(stripJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x40, 0x00])) === null, "truncated JPEG is invalid");

function fakeEnv() {
  const objects = new Map();
  return { objects, env: { DB: sqliteDb({ fileColumns: true }), FILES: {
    async put(k, v) { objects.set(k, v); return {}; },
    async delete(k) { objects.delete(k); }
  } } };
}

const a = fakeEnv();
const ok = await post(jpeg(false), a.env);
assert(ok.status === 201 && /^ER-BUY-/.test(ok.json.id), "photo request saved: " + JSON.stringify(ok));
assert(a.objects.size === 1 && [...a.objects.keys()][0].endsWith(".jpg"), "photo stored privately in R2");
const row = a.env.DB.rows[0];
assert(row.payload.needed_within === "asap" && row.payload.file.format === "JPEG", "asap and JPEG recorded");

const b = fakeEnv();
const exif = await post(jpeg(true), b.env);
assert(exif.status === 201 && /^ER-BUY-/.test(exif.json.id), "photo with EXIF accepted: " + JSON.stringify(exif));
const stored = [...b.objects.values()][0];
const storedBytes = new Uint8Array(stored instanceof ArrayBuffer ? stored : stored.buffer ? stored.buffer.slice(stored.byteOffset, stored.byteOffset + stored.byteLength) : stored);
assert(b.objects.size === 1 && eq(storedBytes, jpeg(false)) && !hasMetaMarker(storedBytes), "photo with EXIF stored stripped");

const bad = await post(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]), fakeEnv().env, "image/gif");
assert(bad.status === 400, "non-photo rejected");
const broken = await post(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x40, 0x00]), fakeEnv().env);
assert(broken.status === 400, "broken JPEG rejected");

const m = matchKeywords("dishwasher rack wheel");
assert(m.length && m[0].model && typeof m[0].model.commercial_ok === "boolean" && m[0].stl === null, "matches carry model info");
const zeroVec = new Array(768).fill(0);
const detailed = rankByPictureDetailed(zeroVec, "frayed iphone cable");
assert(detailed.matches.length === 0 && detailed.closest.length === 3, "never-dead-end returns 3 closest parts even below threshold");
console.log("photo-request tests passed");
