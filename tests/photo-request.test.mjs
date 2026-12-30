// Photo-to-request flow: a homepage photo request stores the re-drawn JPEG privately, and rejects photos with hidden metadata.
import { onRequest, jpegHasMetadata } from "../functions/api/intake.js";
import { matchKeywords } from "../functions/api/photo-match.js";
import { sqliteDb } from "./sqlite-helper.mjs";

function assert(cond, msg) { if (!cond) throw new Error(msg); }

// Minimal JPEG: SOI, optional APP1 EXIF segment, SOS, data, EOI.
function jpeg(withExif) {
  const parts = [[0xff, 0xd8]];
  if (withExif) parts.push([0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00]);
  parts.push([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9]);
  return new Uint8Array(parts.flat());
}

async function post(photo, env) {
  const fd = new FormData();
  fd.append("payload", JSON.stringify({
    role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: true,
    data: { project: "Dishwasher rack wheel", region: "1234 AB", needed_within: "asap", file_details: "Photo request from the homepage." }
  }));
  fd.append("photo", new Blob([photo], { type: "image/jpeg" }), "photo.jpg");
  const res = await onRequest({ request: new Request("https://emitrun.com/api/intake", { method: "POST", body: fd }), env });
  return { status: res.status, json: await res.json() };
}

assert(!jpegHasMetadata(jpeg(false)) && jpegHasMetadata(jpeg(true)), "EXIF detection");

const objects = new Map();
const env = { DB: sqliteDb({ fileColumns: true }), FILES: {
  async put(k, v) { objects.set(k, v); return {}; },
  async delete(k) { objects.delete(k); }
} };
const ok = await post(jpeg(false), env);
assert(ok.status === 201 && /^ER-BUY-/.test(ok.json.id), "photo request saved: " + JSON.stringify(ok));
assert(objects.size === 1 && [...objects.keys()][0].endsWith(".jpg"), "photo stored privately in R2");
const row = env.DB.rows[0];
assert(row.payload.needed_within === "asap" && row.payload.file.format === "JPEG", "asap and JPEG recorded");

const bad = await post(jpeg(true), { DB: sqliteDb({ fileColumns: true }) });
assert(bad.status === 400, "photo with EXIF rejected");

const m = matchKeywords("dishwasher rack wheel");
assert(m.length && m[0].model && typeof m[0].model.commercial_ok === "boolean" && m[0].stl === null, "matches carry model info");
console.log("photo-request tests passed");
