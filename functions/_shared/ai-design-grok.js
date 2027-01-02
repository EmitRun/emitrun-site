// xAI Grok vision client for functional CSG specs. Fail closed without a key or when the daily cap is hit.
import { CSG_JSON_SCHEMA, CORRECTION_JSON_SCHEMA, validateSpec } from "./ai-design-spec.js";
import { recordedCorrection, recordedSpecFor } from "./ai-design-fixtures.js";
import { bytesToBase64 } from "./ai-design-raster.js";
import { isPreviewHost } from "./printer-fleet.js";
import { readJobFile, writeJobFile } from "./job-file-store.js";

export const DEFAULT_MODEL = "grok-4.3";
export const DEFAULT_API_BASE = "https://api.grok.com/v1";
export const MAX_ROUNDS = 3;
export const MODEL_PRICES = Object.freeze({
  "grok-4.3": { input: 1.25, output: 2.50 },
  "grok-4.20-0309-non-reasoning": { input: 1.25, output: 2.50 },
  "grok-4.20-0309-reasoning": { input: 1.25, output: 2.50 },
  "grok-4.5": { input: 2.00, output: 6.00 },
  "grok-4.6": { input: 2.00, output: 6.00 },
  "grok-4.7": { input: 2.00, output: 6.00 }
});

export function designModel(env) {
  const named = String((env && env.AI_DESIGN_MODEL) || DEFAULT_MODEL).trim();
  return named || DEFAULT_MODEL;
}

export function dailyCapUsd(env) {
  const n = Number((env && env.AI_DESIGN_DAILY_USD) || "1");
  return Number.isFinite(n) && n >= 0 ? n : 1;
}

export function estimateUsd(model, usage) {
  const price = MODEL_PRICES[model] || MODEL_PRICES[DEFAULT_MODEL];
  const input = Number(usage && (usage.input_tokens || usage.prompt_tokens) || 0);
  const output = Number(usage && (usage.output_tokens || usage.completion_tokens) || 0);
  return (input * price.input + output * price.output) / 1e6;
}

function spendKey() {
  return "ai-design/spend/" + new Date().toISOString().slice(0, 10) + ".json";
}

export async function readDailySpend(env) {
  if (!env || !env.FILES || !env.DB) return { usd: 0, calls: 0, missing: true };
  try {
    const obj = await readJobFile(env, spendKey(), "ai-spend|" + new Date().toISOString().slice(0, 10));
    if (!obj) return { usd: 0, calls: 0 };
    const data = JSON.parse(await obj.text());
    return { usd: Number(data.usd) || 0, calls: Number(data.calls) || 0 };
  } catch (e) {
    return { usd: 0, calls: 0, error: true };
  }
}

export async function addDailySpend(env, request, usd) {
  if (!env || !env.FILES) return false;
  const cur = await readDailySpend(env);
  if (cur.error) return false;
  const next = { usd: Math.round((cur.usd + usd) * 1e6) / 1e6, calls: cur.calls + 1, day: new Date().toISOString().slice(0, 10) };
  const bytes = new TextEncoder().encode(JSON.stringify(next));
  return writeJobFile(env, request, spendKey(), bytes, { httpMetadata: { contentType: "application/json", cacheControl: "private, no-store" } });
}

export function liveGrokAllowed(env, request) {
  if (!env || !env.XAI_API_KEY) return false;
  return true;
}

export function useRecordedProvider(env, request) {
  if (env && env.XAI_API_KEY && String(env.AI_DESIGN_PROVIDER || "").toLowerCase() === "grok") return false;
  if (env && env.XAI_API_KEY && String((env && env.AI_DESIGN) || "").toLowerCase() === "on") return false;
  return Boolean(request && isPreviewHost(request) && !(env && env.XAI_API_KEY));
}

function photoMime(bytes) {
  if (bytes && bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes && bytes[0] === 0x52 && bytes[1] === 0x49) return "image/webp";
  return "image/jpeg";
}

function extractText(payload) {
  if (!payload) return "";
  if (typeof payload.output_text === "string") return payload.output_text;
  const output = payload.output || payload.choices;
  if (Array.isArray(payload.output)) {
    const bits = [];
    for (const item of payload.output) {
      if (item && typeof item.content === "string") bits.push(item.content);
      if (item && Array.isArray(item.content)) for (const c of item.content) if (c && (c.text || c.output_text)) bits.push(c.text || c.output_text);
    }
    if (bits.length) return bits.join("");
  }
  if (payload.choices && payload.choices[0] && payload.choices[0].message) return payload.choices[0].message.content || "";
  return "";
}

function parseJson(text) {
  const raw = String(text || "").trim();
  try { return JSON.parse(raw); } catch (e) {}
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (e) { return null; }
}

async function grokCall(env, body) {
  const base = String((env && env.AI_DESIGN_API_BASE) || DEFAULT_API_BASE).replace(/\/$/, "");
  const res = await fetch(base + "/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.XAI_API_KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000)
  });
  if (!res.ok) throw new Error("Grok request failed.");
  return res.json();
}

function hintText(hints) {
  const h = hints || {};
  return [
    "Matched label: " + (h.label || "unknown functional part"),
    "Kind hint: " + (h.kind || ""),
    "Synonym / fit-class hints: " + (h.fit_class || "") + " " + (h.synonyms || ""),
    "Ruler or scale hint: " + (h.scale_hint || "none"),
    "Return only a parametric CSG JSON spec. Do not return OpenSCAD, JavaScript, or any executable code.",
    "Units are millimetres. Keep the bounding box at most 256 mm. Minimum wall 1.2 mm.",
    "Primitives allowed: cylinder, box, sphere, torus, extruded_polygon, thread, knurl.",
    "Boolean ops: union, difference, intersection. Include assumptions."
  ].join("\n");
}

export async function requestSpec(env, request, photoBytes, hints, recordedKind) {
  if (useRecordedProvider(env, request)) {
    const spec = recordedSpecFor(recordedKind);
    return { spec, usage: { input_tokens: 0, output_tokens: 0 }, usd: 0, recorded: true, model: "recorded" };
  }
  if (!liveGrokAllowed(env, request)) throw new Error("AI design key is missing.");
  const cap = dailyCapUsd(env);
  const spent = await readDailySpend(env);
  if (spent.error || spent.missing || spent.usd >= cap) throw new Error("AI design daily cap reached.");
  const model = designModel(env);
  const image = "data:" + photoMime(photoBytes) + ";base64," + bytesToBase64(photoBytes);
  const payload = await grokCall(env, {
    model,
    reasoning: { effort: String((env && env.AI_DESIGN_REASONING) || "low") },
    input: [{
      role: "user",
      content: [
        { type: "input_image", image_url: image, detail: "high" },
        { type: "input_text", text: hintText(hints) }
      ]
    }],
    text: { format: { type: "json_schema", name: "emitrun_csg_spec", schema: CSG_JSON_SCHEMA, strict: true } }
  });
  const parsed = parseJson(extractText(payload));
  const checked = validateSpec(parsed);
  if (!checked.ok) throw new Error(checked.reason);
  const usage = payload.usage || {};
  const usd = estimateUsd(model, usage);
  console.log(JSON.stringify({ event: "ai_design_grok", model, round: "spec", usd, input_tokens: usage.input_tokens || usage.prompt_tokens || 0, output_tokens: usage.output_tokens || usage.completion_tokens || 0 }));
  await addDailySpend(env, request, usd);
  return { spec: checked.spec, usage, usd, recorded: false, model };
}

export async function requestCorrection(env, request, photoBytes, silhouettes, spec, hints) {
  if (useRecordedProvider(env, request)) return { ...recordedCorrection(), spec, usd: 0, recorded: true };
  if (!liveGrokAllowed(env, request)) throw new Error("AI design key is missing.");
  const cap = dailyCapUsd(env);
  const spent = await readDailySpend(env);
  if (spent.error || spent.missing || spent.usd >= cap) throw new Error("AI design daily cap reached.");
  const model = designModel(env);
  const content = [
    { type: "input_image", image_url: "data:" + photoMime(photoBytes) + ";base64," + bytesToBase64(photoBytes), detail: "high" }
  ];
  for (const view of ["front", "side", "top"]) {
    content.push({ type: "input_image", image_url: "data:image/png;base64," + bytesToBase64(silhouettes[view]), detail: "low" });
  }
  content.push({ type: "input_text", text: hintText(hints) + "\nCurrent spec: " + JSON.stringify(spec) + "\nIf the silhouettes match the photo, set matches=true. Otherwise return a corrected spec." });
  const payload = await grokCall(env, {
    model,
    reasoning: { effort: String((env && env.AI_DESIGN_REASONING) || "low") },
    input: [{ role: "user", content }],
    text: { format: { type: "json_schema", name: "emitrun_csg_correction", schema: CORRECTION_JSON_SCHEMA, strict: true } }
  });
  const parsed = parseJson(extractText(payload)) || {};
  const usage = payload.usage || {};
  const usd = estimateUsd(model, usage);
  console.log(JSON.stringify({ event: "ai_design_grok", model, round: "correct", usd, input_tokens: usage.input_tokens || 0, output_tokens: usage.output_tokens || 0 }));
  await addDailySpend(env, request, usd);
  if (parsed.matches) return { matches: true, notes: String(parsed.notes || ""), spec, usd, recorded: false };
  const checked = validateSpec(parsed.spec || parsed);
  if (!checked.ok) return { matches: true, notes: "Correction was invalid; keeping the last valid spec.", spec, usd, recorded: false };
  return { matches: false, notes: String(parsed.notes || ""), spec: checked.spec, usd, recorded: false };
}
