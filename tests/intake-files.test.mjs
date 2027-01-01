// Tests for the optional 3D file upload on /api/intake. Run: node tests/intake-files.test.mjs
import { onRequest } from "../functions/api/intake.js";
import { createHash } from "node:crypto";
import { sqliteDb } from "./sqlite-helper.mjs";

function assert(cond, msg) { if (!cond) throw new Error(msg); }

function mockDb(withColumns) {
  return sqliteDb({ fileColumns: withColumns });
}

function mockR2(fail) {
  const objects = new Map();
  return {
    objects,
    async put(key, value, opts) { if (fail) throw new Error("r2 down"); objects.set(key, { value: new Uint8Array(value), opts }); },
    async delete(key) { objects.delete(key); },
  };
}

const buyer = (extra) => ({
  role: "buyer",
  contact: "buyer@example.com",
  pilot_terms_accepted: true,
  data: Object.assign({ project: "Bracket", region: "Area 1234", needed_within: "24h", fulfillment: "Local pickup", design_license: "own" }, extra || {}),
});

async function postMultipart(payload, file, env) {
  const fd = new FormData();
  fd.append("payload", JSON.stringify(payload));
  if (file) fd.append("file", new Blob([file.bytes]), file.name);
  const res = await onRequest({ request: new Request("https://emitrun.com/api/intake", { method: "POST", body: fd }), env });
  return { status: res.status, json: await res.json() };
}

async function postJson(payload, env) {
  const text = JSON.stringify(payload);
  const res = await onRequest({ request: new Request("https://emitrun.com/api/intake", { method: "POST", headers: { "content-type": "application/json" }, body: text }), env });
  return { status: res.status, json: await res.json() };
}

const enc = new TextEncoder();
const stl = { name: "bracket.stl", bytes: enc.encode("solid bracket\nfacet normal 0 0 1\n outer loop\n vertex 0 0 0\n vertex 1 0 0\n vertex 0 1 0\n endloop\nendfacet\nendsolid bracket\n") };
const stlSha = createHash("sha256").update(stl.bytes).digest("hex");
const step = { name: "part.STEP", bytes: enc.encode("ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n") };
const threemf = { name: "part.3mf", bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]) };
const gcode = { name: "part.gcode", bytes: enc.encode("; generated\nG28\nG1 X10 Y10 E1\nM104 S200\n") };
const renamedGcode = { name: "part.stl", bytes: enc.encode("; generated\nG28\nG1 X10 Y10 E1\nM104 S200\n") };

// 1. JSON submissions unchanged, no binding
{
  const env = { DB: mockDb(false) };
  const r = await postJson(buyer(), env);
  assert(r.status === 201 && r.json.ok && !r.json.file, "json buyer without file still works");
}

// 2. Upload with R2 bound and migration applied
{
  const env = { DB: mockDb(true), FILES: mockR2(false) };
  const r = await postMultipart(buyer(), stl, env);
  assert(r.status === 201, "upload stored: status " + r.status + " " + JSON.stringify(r.json));
  assert(r.json.file && r.json.file.stored === true && r.json.file.sha256 === stlSha, "sha256 returned");
  assert(env.FILES.objects.size === 1, "one object in R2");
  const key = Array.from(env.FILES.objects.keys())[0];
  assert(key === "intake/" + r.json.id + "/" + stlSha + ".stl", "key format " + key);
  const row = env.DB.rows[0];
  assert(row.file_sha256 === stlSha && row.file_key === key && row.file_stored === "r2", "D1 columns recorded");
  assert(row.payload.file.sha256 === stlSha && row.payload.file.stored === "r2", "payload records file");
}

// 3. Upload with R2 bound but columns migration NOT applied: quota still applies, payload keeps sha256
{
  const env = { DB: mockDb(false), FILES: mockR2(false) };
  const r = await postMultipart(buyer(), stl, env);
  assert(r.status === 201 && r.json.file.stored === true, "fallback insert works");
  assert(env.DB.rows[0].payload.file.sha256 === stlSha, "sha256 kept in payload_json");
}

// 3b. Missing quota migration: fail closed, save the request without storing the file
{
  const env = { DB: sqliteDb({ quota: false }), FILES: mockR2(false) };
  const r = await postMultipart(buyer(), stl, env);
  assert(r.status === 503 && r.json.saved === true && r.json.file.stored === false, "missing quota migration refuses file");
  assert(env.FILES.objects.size === 0 && env.DB.rows.length === 1, "request saved without file");
}

// 4. No R2 binding: submission saved, metadata only
{
  const env = { DB: mockDb(true) };
  const r = await postMultipart(buyer(), stl, env);
  assert(r.status === 201 && r.json.ok, "no binding still saves");
  assert(r.json.file.stored === false && r.json.file.sha256 === stlSha, "reports not stored");
  assert(env.DB.rows[0].file_stored === "not_stored" && env.DB.rows[0].file_key === null, "metadata recorded");
}

// 5. R2 put fails: submission saved, metadata only, nothing lost
{
  const env = { DB: mockDb(true), FILES: mockR2(true) };
  const r = await postMultipart(buyer(), stl, env);
  assert(r.status === 503 && r.json.saved === true && r.json.file.stored === false, "r2 failure degrades gracefully");
}

// 6. STEP and 3MF accepted
{
  const env = { DB: mockDb(true), FILES: mockR2(false) };
  const a = await postMultipart(buyer(), step, env);
  const b = await postMultipart(buyer(), threemf, env);
  assert(a.status === 201 && b.status === 201, "STEP and 3MF accepted");
  const keys = Array.from(env.FILES.objects.keys());
  assert(keys.some((k) => k.endsWith(".step")) && keys.some((k) => k.endsWith(".3mf")), "extensions kept");
}

// 7. G-code refused, including renamed G-code
{
  const env = { DB: mockDb(true), FILES: mockR2(false) };
  const a = await postMultipart(buyer(), gcode, env);
  const b = await postMultipart(buyer(), renamedGcode, env);
  assert(a.status === 400 && /G-code/.test(a.json.error), "gcode rejected");
  assert(b.status === 400 && /G-code/.test(b.json.error), "renamed gcode rejected");
  assert(env.DB.rows.length === 0 && env.FILES.objects.size === 0, "nothing stored for rejected files");
}

// 8. Wrong content for extension, oversize, maker upload
{
  const env = { DB: mockDb(true), FILES: mockR2(false) };
  const fake3mf = await postMultipart(buyer(), { name: "x.3mf", bytes: enc.encode("not a zip") }, env);
  assert(fake3mf.status === 400, "fake 3mf rejected");
  const big = await postMultipart(buyer(), { name: "big.stl", bytes: new Uint8Array(25 * 1024 * 1024 + 1) }, env);
  assert(big.status === 400 && /25 MB/.test(big.json.error), "oversize rejected");
  const maker = await postMultipart({ role: "maker", contact: "m@example.com", pilot_terms_accepted: true, data: { categories: ["Home 3D Printer (FDM/SLA/SLS)"], models: "Printer", region: "Area 1234" } }, stl, env);
  assert(maker.status === 400, "maker upload rejected");
}

// 9. Multipart without a file behaves like JSON
{
  const env = { DB: mockDb(false) };
  const r = await postMultipart(buyer(), null, env);
  assert(r.status === 201 && !r.json.file, "multipart without file ok");
}

// Native no-JS form submission
{
  const env = { DB: mockDb(true), FILES: mockR2(false) };
  const fd = new FormData();
  for (const [key, value] of Object.entries({
    role: "buyer", contact: "buyer@example.com", pilot_terms_accepted: "true",
    region: "Area 1234", needed_within: "24h", fulfillment: "Local pickup", website_url: "", design_license: "own"
  })) fd.append(key, value);
  fd.append("file", new Blob([stl.bytes]), stl.name);
  const res = await onRequest({ request: new Request("https://emitrun.com/api/intake", { method: "POST", body: fd }), env });
  assert(res.status === 201 && /text\/html/.test(res.headers.get("content-type")), "plain form returns HTML success");
  assert(/Thank you/.test(await res.text()), "plain form thank-you page");
  assert(env.DB.rows.length === 1 && env.FILES.objects.size === 1, "plain form saves request and guarded upload");

}
console.log("intake file upload tests passed");
