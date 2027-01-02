// Photo-to-3D drafts. Provider-agnostic. Production stays off unless AI_DESIGN=on.
// Preview hosts use recorded Grok CSG replies when no key is set.
import { isPreviewHost } from "./printer-fleet.js";
import { bounds, dfmCheck, encodeStl, parseStl } from "./mesh-preview.js";
import { readJobFile, writeJobFile } from "./job-file-store.js";
import { functionalKind, isFunctionalPart, isOrganicLabel, validateSpec } from "./ai-design-spec.js";
import { inferFitClass } from "./fit-model.js";
import { evaluateSpec } from "./ai-design-manifold.js";
import { exportPrintFiles } from "./ai-design-export.js";
import { renderSilhouettes } from "./ai-design-raster.js";
import { gateGenerated } from "./ai-design-dfm.js";
import { MAX_ROUNDS, liveGrokAllowed, requestCorrection, requestSpec, useRecordedProvider } from "./ai-design-grok.js";

export const AI_DESIGN_PROVIDERS = Object.freeze({
  mock: { id: "mock", label: "Preview mock" },
  recorded: { id: "recorded", label: "Recorded Grok CSG" },
  grok: { id: "grok", label: "Grok vision CSG" },
  trellis: { id: "trellis", label: "Self-hosted TRELLIS" },
  meshy: { id: "meshy", label: "Meshy" },
  tripo: { id: "tripo", label: "Tripo" }
});

export function aiDesignEnabled(env, request) {
  const flag = String((env && env.AI_DESIGN) || "").toLowerCase();
  if (flag === "off" || flag === "0" || flag === "false") return false;
  if (flag === "on" || flag === "1" || flag === "true") return providerId(env, request) !== "";
  return Boolean(request && isPreviewHost(request));
}

export function providerId(env, request) {
  const named = String((env && env.AI_DESIGN_PROVIDER) || "").toLowerCase();
  if (named && AI_DESIGN_PROVIDERS[named]) {
    if (named === "mock" || named === "recorded") return named;
    if (named === "grok") return liveGrokAllowed(env, request) || useRecordedProvider(env, request) ? (liveGrokAllowed(env, request) ? "grok" : "recorded") : "";
    if (!(env && env.AI_DESIGN_ENDPOINT)) return "";
    return named;
  }
  if (request && isPreviewHost(request)) return useRecordedProvider(env, request) || !liveGrokAllowed(env, request) ? "recorded" : "grok";
  if (liveGrokAllowed(env, request) && String((env && env.AI_DESIGN) || "").toLowerCase() === "on") return "grok";
  return "";
}

export function designHintsFrom(input) {
  const src = input || {};
  const label = String(src.label || src.description || src.kind || "").slice(0, 160);
  return {
    label,
    kind: functionalKind(label) || String(src.kind || ""),
    fit_class: String(src.fit_class || inferFitClass(label) || "").slice(0, 40),
    synonyms: String(src.synonyms || "").slice(0, 160),
    scale_hint: String(src.scale_hint || src.ruler || "").slice(0, 80),
    description: String(src.description || "").slice(0, 160)
  };
}

export async function runProvider(env, request, photoBytes, hints) {
  const id = providerId(env, request);
  const info = designHintsFrom(hints);
  if (isOrganicLabel(info.label) && !isFunctionalPart(info)) {
    return { pending: true, provider: id || "off", reason: "Print file coming" };
  }
  if (id === "mock") {
    return { pending: true, provider: "mock", reason: "Print file coming" };
  }
  if (id === "recorded" || id === "grok") {
    if (!isFunctionalPart(info) && id === "recorded") {
      // Preview with no label still shows a knob so the carousel can render a real mesh.
      if (!(request && isPreviewHost(request) && !info.label)) {
        return { pending: true, provider: id, reason: "Print file coming" };
      }
      info.kind = "knob";
      info.label = info.label || "knob";
    }
    if (id === "grok" && !liveGrokAllowed(env, request)) throw new Error("AI design key is missing.");
    let usd = 0;
    let specWrap = await requestSpec(env, request, photoBytes, info, info.kind || "knob");
    usd += specWrap.usd || 0;
    let checked = validateSpec(specWrap.spec);
    if (!checked.ok) throw new Error(checked.reason);
    let spec = checked.spec;
    let evaluated = await evaluateSpec(spec);
    let rounds = 1;
    while (rounds < MAX_ROUNDS) {
      const silhouettes = renderSilhouettes(evaluated.tris);
      const corr = await requestCorrection(env, request, photoBytes, silhouettes, spec, info);
      usd += corr.usd || 0;
      rounds += 1;
      if (corr.matches) break;
      spec = corr.spec;
      evaluated = await evaluateSpec(spec);
    }
    const files = exportPrintFiles(evaluated.tris);
    return {
      provider: specWrap.recorded ? "recorded" : "grok",
      tris: evaluated.tris,
      stl: files.stl,
      threemf: files.threemf,
      spec,
      dfm: gateGenerated(evaluated.tris, spec, evaluated),
      usd,
      rounds,
      model: specWrap.model
    };
  }
  if (!id || !env.AI_DESIGN_ENDPOINT) throw new Error("AI design provider is not configured.");
  const res = await fetch(env.AI_DESIGN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", "X-EmitRun-Provider": id },
    body: photoBytes,
    signal: AbortSignal.timeout(25000)
  });
  if (!res.ok) throw new Error("AI design provider failed.");
  const buf = new Uint8Array(await res.arrayBuffer());
  const tris = parseStl(buf);
  return { provider: id, tris, stl: buf };
}

export function designId() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return "AI" + s;
}

export async function saveDesign(env, request, id, record, stl, threemf) {
  const meta = new TextEncoder().encode(JSON.stringify(record));
  if (!(await writeJobFile(env, request, "ai-design/" + id + "/meta.json", meta, { httpMetadata: { contentType: "application/json", cacheControl: "private, no-store" } }))) return false;
  if (stl && !(await writeJobFile(env, request, "ai-design/" + id + "/model.stl", stl, { httpMetadata: { contentType: "model/stl", cacheControl: "private, no-store" } }))) return false;
  if (threemf && !(await writeJobFile(env, request, "ai-design/" + id + "/model.3mf", threemf, { httpMetadata: { contentType: "model/3mf", cacheControl: "private, no-store" } }))) return false;
  return true;
}

export async function loadDesign(env, id) {
  if (!/^AI[A-Z0-9]{10}$/.test(id || "")) return null;
  const meta = await readJobFile(env, "ai-design/" + id + "/meta.json", "design|" + id);
  if (!meta) return null;
  try { return JSON.parse(await meta.text()); } catch (e) { return null; }
}

export async function loadDesignStl(env, id) {
  if (!/^AI[A-Z0-9]{10}$/.test(id || "")) return null;
  const obj = await readJobFile(env, "ai-design/" + id + "/model.stl", "stl|" + id);
  if (!obj) return null;
  return new Uint8Array(await obj.arrayBuffer());
}

export async function loadDesign3mf(env, id) {
  if (!/^AI[A-Z0-9]{10}$/.test(id || "")) return null;
  const obj = await readJobFile(env, "ai-design/" + id + "/model.3mf", "3mf|" + id);
  if (!obj) return null;
  return new Uint8Array(await obj.arrayBuffer());
}

export function checkGenerated(tris) {
  const dfm = dfmCheck(tris);
  const box = bounds(tris);
  return { ...dfm, triangles: tris.length, size: box.dims.map((n) => Math.round(n)) };
}
