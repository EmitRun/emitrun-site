#!/usr/bin/env node
// Rebuilds functions/_shared/picture-index.js for the homepage photo check.
// Stores EmbeddingGemma 2 vectors (768 dims) as compact little-endian Int16 base64 (~2 KB per vector).
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { PARTS } from "../functions/_shared/parts-catalog.js";

const MODEL = "@cf/google/embeddinggemma-2";
const dir = process.argv.find((a, i) => i >= 2 && !a.startsWith("--"));
const keepMissing = process.argv.includes("--keep-missing");
const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!dir || !token || !account) {
  console.error("Usage: CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node scripts/build-picture-index.mjs <image folder> [--keep-missing]");
  process.exit(1);
}
const out = "functions/_shared/picture-index.js";

function encodeInt16Base64(v) {
  if (typeof v === "string") return v;
  const buf = new ArrayBuffer(v.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < v.length; i++) {
    const clamped = Math.max(-1, Math.min(1, v[i]));
    view.setInt16(i * 2, Math.round(clamped * 32767), true);
  }
  return Buffer.from(buf).toString("base64");
}

async function run(body) {
  const res = await fetch("https://api.cloudflare.com/client/v4/accounts/" + account + "/ai/run/" + MODEL, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const j = await res.json();
  if (!res.ok || !j.result || !Array.isArray(j.result.data)) throw new Error("Workers AI error " + res.status);
  return j.result.data.map((d) => encodeInt16Base64(d.embedding));
}

const mimeOf = (f) => (f.endsWith(".png") ? "image/png" : f.endsWith(".webp") ? "image/webp" : "image/jpeg");
const files = existsSync(dir) ? readdirSync(dir) : [];
const models = [];
const missing = [];
const seen = new Set();
for (const part of PARTS) {
  for (const m of part.models || []) {
    const id = ((m.url || "").match(/model\/(\d+)/) || [])[1];
    const key = part.slug + ":" + id;
    if (!id || seen.has(key)) continue;
    seen.add(key);
    const f = files.find((n) => n.replace(/\.[^.]+$/, "") === id);
    if (!f) { missing.push(id + " (" + part.slug + ")"); continue; }
    const b64 = readFileSync(join(dir, f)).toString("base64");
    const [v] = await run({ messages: [[{ role: "user", content: [{ type: "image_url", image_url: { url: "data:" + mimeOf(f) + ";base64," + b64 } }] }]] });
    models.push({ id, slug: part.slug, v });
  }
}
if (keepMissing && existsSync(out)) {
  const prev = (await import("../" + out + "?t=" + Date.now())).PICTURE_INDEX;
  for (const m of prev.models) if (!models.some((x) => x.slug === m.slug && x.id === m.id) && missing.some((s) => s.startsWith(m.id + " "))) {
    models.push({ id: m.id, slug: m.slug, v: encodeInt16Base64(m.v) });
  }
}
const texts = PARTS.map((p) => "title: " + p.name + " | text: " + [p.title, ...p.keywords].join(", "));
const vecs = [];
for (let i = 0; i < texts.length; i += 25) {
  vecs.push(...await run({ input: texts.slice(i, i + 25) }));
}
const parts = PARTS.map((p, i) => ({ slug: p.slug, text: texts[i], v: vecs[i] }));

const js = "// Picture index for the homepage photo check: EmbeddingGemma 2 vectors (768 dims, Int16 base64) for catalog model\n" +
  "// thumbnails and for each part page's name + keywords. Only the vectors are stored here, never the images.\n" +
  "// Rebuild with: node scripts/build-picture-index.mjs (see that script for the input it needs).\n" +
  "export const PICTURE_INDEX = " + JSON.stringify({ model: MODEL, dims: 768, encoding: "int16-base64", models, parts }) + ";\n";
writeFileSync(out, js);
console.log("Wrote", out, "(" + models.length + " model thumbnails, " + parts.length + " parts, " + Math.round(js.length / 1024) + " KB)");
if (missing.length) console.log("Skipped missing thumbnails (" + missing.length + "):", missing.join(", "));
