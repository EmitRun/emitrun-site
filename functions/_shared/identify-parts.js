// Identify visible parts in one photo using the existing snap vision model.
// Ideas borrowed from Unbolt (MIT, JosssphZhou/unbolt): name the product, list parts,
// search public CAD/printable files, and mark photo-derived sizes as estimates.
// No Unbolt source is copied here.
import { checkPhotoSafety, checkSafety, stripUnsafeWord } from "./safety.js";
import { searchParts, withLicenseFlags } from "./parts-catalog.js";
import { canonicalSearchText, tieBreakByTerms } from "./part-terms.js";
import { priceEstimate } from "./estimate.js";
import { applyMaterialAdvice, kitMakerRequirements, GUIDANCE_NOTE } from "./materials.js";
import { madeForYouDraft } from "./fit-model.js";

export const VISION_MODEL = "@cf/mistralai/mistral-small-3.1-24b-instruct";
export const IDENTIFY_MAX_TOKENS = 1400;
export const SCALE_LABEL = "approximate, from photo";
export const HIDDEN_LABEL = "Hidden internal part — cannot be seen in this photo";
export const PILOT_NOTE = "Early access pilot. Estimate, not a quote.";
export const SWARM_NOTE = "May be printed by several makers near you";

export const ROUTES = Object.freeze({
  printable_file_found: "Printable file found",
  buy_off_the_shelf: "Buy off the shelf",
  needs_designer: "Needs a designer",
  not_printable: "Not printable"
});

export const IDENTIFY_PROMPT = [
  "Look at this photo of a household object or broken part.",
  "Reply with JSON only, no markdown. Schema:",
  '{"unsafe":false,"product":{"brand":"","model":"","name":"","confidence":0.0},',
  '"parts":[{"id":1,"label":"","visible":true,"hidden":false,"broken":false,"missing":false,',
  '"material_hint":"","spec":"","box":{"x":0,"y":0,"w":0,"h":0}}],',
  '"damaged":{"part_id":1,"kind":"broken"},',
  '"scale":{"present":false,"kind":"","label":"","known_mm":0,"box":{"x":0,"y":0,"w":0,"h":0}},',
  '"keywords":""}',
  "Rules:",
  "- product.confidence is 0 to 1. Use empty strings when unsure.",
  "- List every distinct visible part, up to 12. box values are fractions of image width and height from 0 to 1.",
  "- If a part is inside the object and cannot be seen, set hidden true, visible false, and omit box.",
  "- If a coin or ruler is in the photo, set scale.present true and give its box. known_mm is the coin diameter or a ruler span you can see.",
  "- Never invent exact millimetres. Hidden internals have no size.",
  "- spec: standard hardware size if obvious, for example M4x12 screw, 608ZZ bearing, AA battery.",
  "- material_hint: plastic, metal, glass, rubber, electronics, or empty.",
  "- keywords: 3 to 8 English words naming the object and damaged part, comma separated.",
  "- If the photo shows a rigid vacuum wand, extension tube or pipe, set product.name to vacuum extension tube. Do not call that object a hose, handle, hair dryer or toothbrush.",
  "- If the main object carries mains wall electricity (wall plug, mains socket or breaker — not low-voltage USB or phone charging cables), handles gas, heat, flame or pressure, or is for vehicle or child safety, medical use, climbing or lifting, weapons, or contact with hot food, set unsafe true and begin keywords with unsafe followed by a comma."
].join(" ");

const jsonHeaders = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff"
};

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

function clamp01(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.min(1, Math.max(0, x));
}

function cleanText(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function cleanKeywords(text) {
  return String(text || "").replace(/```/g, " ").replace(/[\r\n]+/g, ", ").replace(/\s+/g, " ").trim().slice(0, 200);
}

function parseBox(raw) {
  if (!raw || typeof raw !== "object") return null;
  const x = clamp01(raw.x);
  const y = clamp01(raw.y);
  const w = clamp01(raw.w);
  const h = clamp01(raw.h);
  if (w < 0.01 || h < 0.01) return null;
  return { x, y, w: Math.min(w, 1 - x), h: Math.min(h, 1 - y) };
}

function repairJson(slice) {
  let s = String(slice || "");
  let inString = false;
  let escape = false;
  const stack = [];
  for (const ch of s) {
    if (inString) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === "\"") inString = false;
      continue;
    }
    if (ch === "\"") inString = true;
    else if (ch === "{") stack.push("}");
    else if (ch === "[") stack.push("]");
    else if (ch === "}" || ch === "]") stack.pop();
  }
  if (inString) s += "\"";
  s = s.replace(/,\s*$/, "");
  while (stack.length) s += stack.pop();
  try { return JSON.parse(s); } catch (e) { return null; }
}

function extractJson(text) {
  const raw = String(text || "").trim().replace(/^json\s*/i, "");
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1].trim() : raw;
  const start = body.indexOf("{");
  if (start < 0) return null;
  const slice = body.slice(start);
  const end = slice.lastIndexOf("}");
  if (end > 0) {
    try { return JSON.parse(slice.slice(0, end + 1)); } catch (e) {}
  }
  return repairJson(slice);
}

function confidenceOf(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

export function keywordsFromIdentify(identify) {
  if (!identify) return "";
  const bits = [];
  if (identify.unsafe) bits.push("unsafe");
  const product = identify.product || {};
  if (product.brand) bits.push(product.brand);
  if (product.model) bits.push(product.model);
  if (product.name) bits.push(product.name);
  for (const part of identify.parts || []) {
    if (part && part.label) bits.push(part.label);
  }
  if (identify.keywords) bits.push(identify.keywords);
  return cleanKeywords(bits.join(", "));
}

function scaleFrom(raw) {
  if (!raw || typeof raw !== "object" || !raw.present) {
    return { present: false, kind: "", label: "", known_mm: 0, box: null };
  }
  const known = Number(raw.known_mm);
  return {
    present: true,
    kind: cleanText(raw.kind, 20),
    label: cleanText(raw.label, 40),
    known_mm: Number.isFinite(known) && known > 0 && known < 2000 ? known : 0,
    box: parseBox(raw.box)
  };
}

function approxSize(partBox, scale) {
  if (!partBox || !scale || !scale.present || !scale.box || !scale.known_mm) return null;
  const ref = Math.max(scale.box.w, scale.box.h);
  if (ref < 0.01) return null;
  const mmPerUnit = scale.known_mm / ref;
  const width = Math.round(partBox.w * mmPerUnit);
  const height = Math.round(partBox.h * mmPerUnit);
  if (width < 1 || height < 1) return null;
  return {
    width_mm: width,
    height_mm: height,
    label: SCALE_LABEL,
    exact: false
  };
}

export function parseIdentifyResult(text) {
  const parsed = extractJson(text);
  if (!parsed) {
    const keywords = cleanKeywords(text);
    return {
      ok: Boolean(keywords),
      from_json: false,
      unsafe: /^unsafe\b/i.test(keywords),
      product: { brand: "", model: "", name: keywords, confidence: keywords ? 0.35 : 0 },
      parts: [],
      damaged: null,
      scale: { present: false, kind: "", label: "", known_mm: 0, box: null },
      keywords,
      hidden_note: "",
      scale_note: "For a rough size, put a coin or ruler in the photo."
    };
  }

  const productIn = parsed.product && typeof parsed.product === "object" ? parsed.product : {};
  const product = {
    brand: cleanText(productIn.brand, 60),
    model: cleanText(productIn.model, 80),
    name: cleanText(productIn.name, 80),
    confidence: confidenceOf(productIn.confidence)
  };
  const scale = scaleFrom(parsed.scale);
  const parts = [];
  const seen = new Set();
  for (const raw of Array.isArray(parsed.parts) ? parsed.parts.slice(0, 12) : []) {
    if (!raw || typeof raw !== "object") continue;
    const hidden = raw.hidden === true || raw.visible === false;
    const label = cleanText(raw.label, 80);
    if (!label) continue;
    const id = Number.isInteger(raw.id) && raw.id > 0 ? raw.id : parts.length + 1;
    if (seen.has(id)) continue;
    seen.add(id);
    const box = hidden ? null : parseBox(raw.box);
    const part = {
      id,
      label,
      visible: !hidden,
      hidden,
      broken: raw.broken === true,
      missing: raw.missing === true,
      material_hint: cleanText(raw.material_hint, 40),
      spec: cleanText(raw.spec, 60),
      box,
      note: hidden ? HIDDEN_LABEL : ""
    };
    const size = hidden ? null : approxSize(box, scale);
    if (size) part.approx_size = size;
    parts.push(part);
  }

  let damaged = null;
  if (parsed.damaged && typeof parsed.damaged === "object") {
    const partId = Number(parsed.damaged.part_id);
    const kind = cleanText(parsed.damaged.kind, 20) || "broken";
    if (parts.some((p) => p.id === partId)) damaged = { part_id: partId, kind };
  }
  if (!damaged) {
    const hit = parts.find((p) => p.broken || p.missing);
    if (hit) damaged = { part_id: hit.id, kind: hit.missing ? "missing" : "broken" };
  }

  const keywords = cleanKeywords(parsed.keywords || keywordsFromIdentify({ product, parts, unsafe: parsed.unsafe === true }));
  return {
    ok: true,
    from_json: true,
    unsafe: parsed.unsafe === true || /^unsafe\b/i.test(keywords),
    product,
    parts,
    damaged,
    scale,
    keywords,
    hidden_note: parts.some((p) => p.hidden) ? HIDDEN_LABEL : "",
    scale_note: scale.present
      ? "Sizes are " + SCALE_LABEL + ". They are not exact."
      : "For a rough size, put a coin or ruler in the photo."
  };
}

function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function runIdentifyVision(ai, bytes, mime) {
  const result = await ai.run(VISION_MODEL, {
    messages: [{ role: "user", content: [
      { type: "text", text: IDENTIFY_PROMPT },
      { type: "image_url", image_url: { url: "data:" + mime + ";base64," + toBase64(bytes) } }
    ] }],
    max_tokens: IDENTIFY_MAX_TOKENS
  });
  const text = result && result.choices && result.choices[0] && result.choices[0].message && result.choices[0].message.content;
  return parseIdentifyResult(typeof text === "string" ? text : "");
}

const OFF_SHELF = /\b(?:screws?|bolts?|nuts?|washers?|bearings?|springs?|pcb|circuit boards?|batter(?:y|ies)|aa cells?|aaa cells?|cr2032|standoffs?|dowels?|pins?)\b/i;
const GLASS = /\b(?:glass|ceramic pane|window pane)\b/i;
const METAL_LOAD = /\b(?:metal|steel|aluminium|aluminum|iron)\b.*\b(?:load|bracket|hinge|axle|shaft|spring|frame|support)\b|\b(?:load[- ]bearing|structural) (?:metal|steel|bracket|hinge)\b/i;
const FOOD_HEAT = /\b(?:food[- ]contact|touches food|hot food|kettle|oven|hob|cooker|toaster|microwave|dishwasher interior|heating element|cups?|plates?|bowls?|mugs?|spoons?|forks?|knives|knife|cutlery)\b/i;

export function extractSpec(part) {
  const text = [part && part.spec, part && part.label].filter(Boolean).join(" ");
  const metric = text.match(/\bM\s*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\b/i);
  if (metric) return "M" + metric[1] + "x" + metric[2] + " screw";
  const bearing = text.match(/\b(6\d{2}(?:ZZ|RS)?)\b/i);
  if (bearing) return bearing[1].toUpperCase() + " bearing";
  const battery = text.match(/\b(AA|AAA|CR2032|18650|9V)\b/i);
  if (battery) return battery[1].toUpperCase() + " battery";
  if (part && part.spec) return part.spec;
  return "";
}

export function notPrintableReason(part, product) {
  const text = [part && part.label, part && part.material_hint, part && part.spec, product && product.name, product && product.model].filter(Boolean).join(" ");
  if (GLASS.test(text) || /\bglass\b/i.test(part && part.material_hint || "")) {
    return "Glass cannot be 3D printed. A replacement has to come from the manufacturer or a glass supplier.";
  }
  const safety = checkSafety(text);
  if (safety) return safety.reason + " " + safety.suggestion;
  if (METAL_LOAD.test(text)) {
    return "This looks like metal under load. A printed plastic copy would not be safe for that job.";
  }
  if (FOOD_HEAT.test(text)) {
    return "This part touches food or handles heat. EmitRun does not print food-contact or heat-critical parts.";
  }
  if (/\b(?:mains|wall plug|socket|breaker|wiring)\b/i.test(text)) {
    return "This is an electrical safety part. Please contact the manufacturer or a qualified repairer.";
  }
  return "";
}

export function isOffTheShelf(part) {
  const text = [part && part.label, part && part.spec, part && part.material_hint].filter(Boolean).join(" ");
  return OFF_SHELF.test(text);
}

const MATCH_STOP = new Set(["the", "and", "for", "with", "part", "parts", "broken", "missing", "replacement", "plastic", "small"]);
const MATCH_GENERIC = new Set(["drawer", "rack", "door", "front", "cover", "panel", "body"]);

function labelTokens(text) {
  return String(text || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !MATCH_STOP.has(w));
}

function relatedMatch(part, match) {
  const want = labelTokens(part && part.label);
  if (!want.length) return false;
  const have = new Set(labelTokens((match && match.title) || ""));
  return want.every((w) => have.has(w));
}

function fileMatch(matches, part) {
  return (matches || []).find((m) => {
    if (!m || m.search_link || !relatedMatch(part, m) || !m.url) return false;
    if ((m.source === "step.parts" || /step\.parts/i.test(m.url)) && !hardwareQuery((part && part.label) + " " + (part && part.spec || ""))) return false;
    return /printables\.com\/model\/|thingiverse\.com\/thing:|step\.parts\/|\/parts\/.+\.(?:stl|step|stp)|media\.githubusercontent\.com/i.test(m.url + " " + (m.step_url || ""));
  });
}

function catalogFileMatches(query, limit = 4) {
  try {
    return searchParts(query).slice(0, limit).flatMap(({ part }) => {
      const models = withLicenseFlags(part.models || []).slice(0, 3);
      return models.map((m) => ({
        title: m.title,
        designer: m.designer,
        license: m.license,
        source: m.source || "Printables",
        url: m.url,
        commercial_ok: !!m.commercial_ok,
        needs_designer_permission: !m.commercial_ok,
        slug: part.slug
      }));
    });
  } catch (e) {
    return [];
  }
}

function searchLinks(query, brand) {
  const q = encodeURIComponent(query.slice(0, 80));
  const links = [
    { title: "Search Printables", designer: "", license: "check the model page", source: "Printables", url: "https://www.printables.com/search/models?q=" + q, commercial_ok: false, needs_designer_permission: true, search_link: true },
    { title: "Search Thingiverse", designer: "", license: "check the model page", source: "Thingiverse", url: "https://www.thingiverse.com/search?q=" + q, commercial_ok: false, needs_designer_permission: true, search_link: true }
  ];
  const maker = cleanText(brand, 40);
  if (maker) {
    links.push({
      title: maker + " spare parts",
      designer: maker,
      license: "manufacturer page",
      source: "Manufacturer",
      url: "https://duckduckgo.com/?q=" + encodeURIComponent(maker + " " + query + " spare parts"),
      commercial_ok: false,
      needs_designer_permission: false,
      search_link: true
    });
  }
  return links;
}

export async function searchStepParts(query, fetchImpl = fetch) {
  const q = cleanText(query, 80);
  if (!q) return [];
  try {
    const url = "https://api.step.parts/v1/parts?q=" + encodeURIComponent(q) + "&pageSize=5";
    const res = await fetchImpl(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(4000) });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.items || []).slice(0, 5).map((item) => ({
      title: item.name || item.id,
      designer: "step.parts",
      license: "MIT",
      source: "step.parts",
      url: item.pageUrl || ("https://www.step.parts/parts/" + item.id),
      step_url: item.stepUrl || "",
      commercial_ok: true,
      needs_designer_permission: false
    }));
  } catch (e) {
    return [];
  }
}

function hardwareQuery(query) {
  return /\b(?:screws?|bolts?|nuts?|washers?|bearings?|springs?|pcb|batter(?:y|ies)|standoffs?|dowels?)\b/i.test(query);
}

export async function suggestedMatches(query, brand, fetchImpl = fetch) {
  const q = cleanText(canonicalSearchText(query), 120) || "replacement part";
  const catalog = catalogFileMatches(q);
  const step = hardwareQuery(q) ? await searchStepParts(q, fetchImpl) : [];
  const seen = new Set();
  const out = [];
  for (const item of [...catalog, ...step, ...searchLinks(q, brand)]) {
    const key = (item.url || "") + "|" + (item.title || "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= 12) break;
  }
  return out;
}

function sizeForEstimate(part) {
  const s = part && part.approx_size;
  if (!s || !s.width_mm || !s.height_mm) return undefined;
  const depth = Math.max(4, Math.round(Math.min(s.width_mm, s.height_mm) * 0.4));
  return [s.width_mm, s.height_mm, depth];
}

export function estimateForPart(part, slug) {
  const est = priceEstimate({ slug, size: sizeForEstimate(part), material: part && part.material || "PLA" });
  return {
    low: est.low,
    high: est.high,
    text: est.text,
    grams: est.grams,
    currency: "USD",
    label: PILOT_NOTE
  };
}

export function assignRoute(part, matches, product) {
  const reason = notPrintableReason(part, product);
  if (reason) {
    return {
      route: "not_printable",
      route_label: ROUTES.not_printable,
      route_link: "https://emitrun.com/agents#what-we-cant-make",
      route_reason: reason,
      file: null,
      spec: extractSpec(part) || "",
      printable: false
    };
  }
  if (isOffTheShelf(part)) {
    const spec = extractSpec(part) || part.label;
    return {
      route: "buy_off_the_shelf",
      route_label: ROUTES.buy_off_the_shelf,
      route_link: "https://duckduckgo.com/?q=" + encodeURIComponent(spec + " buy"),
      route_reason: "This looks like standard hardware or electronics. EmitRun does not sell these. Buy the matching spec locally or online.",
      file: null,
      spec,
      printable: false
    };
  }
  const file = fileMatch(matches, part);
  if (file) {
    return {
      route: "printable_file_found",
      route_label: ROUTES.printable_file_found,
      route_link: file.url,
      route_reason: file.needs_designer_permission
        ? "A file was found, but the licence is non-commercial or unknown. Designer permission is needed before a maker can print it for a fee."
        : "A printable file was found. Check the licence on the source page.",
      file: {
        title: file.title,
        url: file.url,
        license: file.license,
        designer: file.designer,
        source: file.source,
        commercial_ok: !!file.commercial_ok,
        needs_designer_permission: !!file.needs_designer_permission
      },
      spec: extractSpec(part) || "",
      printable: true
    };
  }
  return {
    route: "needs_designer",
    route_label: ROUTES.needs_designer,
    route_link: "https://emitrun.com/?part=" + encodeURIComponent(part.label || "replacement part") + "#intake-buyer",
    route_reason: "No file yet: a designer can model it.",
    file: null,
    spec: extractSpec(part) || "",
    printable: true
  };
}

export function sanitizeKitParts(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== "object") continue;
    const route = ROUTES[item.route] ? item.route : "";
    if (!route) continue;
    const estimate = item.estimate && typeof item.estimate === "object" ? {
      low: Number(item.estimate.low) || 0,
      high: Number(item.estimate.high) || 0,
      text: cleanText(item.estimate.text, 40),
      currency: "USD",
      label: "Early access pilot / Estimate, not a quote"
    } : null;
    out.push({
      id: Number(item.id) || out.length + 1,
      label: cleanText(item.label, 80),
      route,
      file_ref: typeof item.file_ref === "string" ? item.file_ref.slice(0, 300) : null,
      material: cleanText(item.material, 20) || "PETG",
      estimate,
      license: cleanText(item.license, 40) || null,
      needs_designer_permission: item.needs_designer_permission === true,
      material_recommendation: item.material_recommendation && typeof item.material_recommendation === "object" ? {
        recommended: cleanText(item.material_recommendation.recommended, 20),
        reason: cleanText(item.material_recommendation.reason, 200),
        alternatives: Array.isArray(item.material_recommendation.alternatives) ? item.material_recommendation.alternatives.map((x) => cleanText(x, 20)).slice(0, 4) : [],
        avoid: Array.isArray(item.material_recommendation.avoid) ? item.material_recommendation.avoid.map((x) => cleanText(x, 20)).slice(0, 4) : [],
        inferred_conditions: Array.isArray(item.material_recommendation.inferred_conditions) ? item.material_recommendation.inferred_conditions.slice(0, 8).map((c) => ({
          condition: cleanText(c && c.condition || c, 80),
          source: cleanText(c && c.source, 100)
        })) : [],
        inference_source: cleanText(item.material_recommendation.inference_source, 100),
        confidence: Number(item.material_recommendation.confidence) || 0
      } : null,
      risk: item.risk && typeof item.risk === "object" ? {
        level: ["green", "amber", "red"].includes(item.risk.level) ? item.risk.level : "amber",
        reasons: Array.isArray(item.risk.reasons) ? item.risk.reasons.map((x) => cleanText(x, 160)).slice(0, 4) : []
      } : null,
      maker_requirements: item.maker_requirements && typeof item.maker_requirements === "object" ? {
        enclosure: item.maker_requirements.enclosure === true,
        hardened_nozzle: item.maker_requirements.hardened_nozzle === true
      } : null
    });
  }
  return out;
}

export function kitFromParts(parts, selectedIds) {
  const ids = new Set((selectedIds || []).map(Number));
  const chosen = (parts || []).filter((p) => ids.has(p.id) && p.printable);
  const lines = chosen.map((p) => ({
    id: p.id,
    label: p.label,
    route: p.route,
    route_label: p.route_label,
    file_ref: p.file ? p.file.url : null,
    license: p.file ? p.file.license : null,
    needs_designer_permission: !!(p.file && p.file.needs_designer_permission),
    material: p.material || "PETG",
    estimate: p.estimate || estimateForPart(p, p.file && p.file.slug),
    hidden: !!p.hidden,
    material_recommendation: p.material_recommendation || null,
    risk: p.risk || null,
    maker_requirements: p.maker_requirements || null
  }));
  const low = lines.reduce((n, line) => n + (line.estimate && line.estimate.low || 0), 0);
  const high = lines.reduce((n, line) => n + (line.estimate && line.estimate.high || 0), 0);
  return {
    parts: lines,
    split_allowed: true,
    swarm_note: SWARM_NOTE,
    kit_total: {
      low,
      high,
      text: !lines.length ? "about $0" : (low === high ? "$" + low + " minimum job price" : "about $" + low + "–" + high),
      currency: "USD",
      label: "Early access pilot / Estimate, not a quote"
    },
    maker_requirements: kitMakerRequirements(lines),
    enclosed: kitMakerRequirements(lines).enclosure,
    hardened_nozzle: kitMakerRequirements(lines).hardened_nozzle,
    guidance: GUIDANCE_NOTE,
    pilot: "Early access pilot / Estimate, not a quote"
  };
}

function withAdvice(part, product, slug) {
  const next = { ...part, ...applyMaterialAdvice(part, product) };
  if (next.printable) next.estimate = estimateForPart(next, slug);
  else next.estimate = null;
  return next;
}

export async function routeParts(identify, fetchImpl = fetch) {
  const product = identify.product || {};
  const brand = product.brand;
  const routed = [];
  for (const part of identify.parts || []) {
    const query = [product.brand, product.model, part.label].filter(Boolean).join(" ");
    const rankedLabels = tieBreakByTerms([part.label, query], [product.name, part.label, part.spec].filter(Boolean).join(" "));
    const chosen = (rankedLabels[0] && rankedLabels[0].label) || query;
    const matches = await suggestedMatches(chosen || part.label, brand, fetchImpl);
    const route = assignRoute(part, matches, product);
    const next = withAdvice({
      ...part,
      ...route,
      matches
    }, product, matches[0] && matches[0].slug);
    routed.push(next);
  }
  return routed;
}

export function publicIdentify(identify, parts) {
  const product = identify.product || {};
  const name = [product.brand, product.model, product.name].filter(Boolean).join(" ") || "this object";
  return {
    product,
    parts: parts || identify.parts || [],
    damaged: identify.damaged,
    scale: identify.scale,
    confidence: product.confidence || 0,
    summary: "We think this is " + name + ".",
    hidden_note: identify.hidden_note || "",
    scale_note: identify.scale_note || "",
    pilot: PILOT_NOTE,
    privacy: "AI checks your photo. It's only saved if you send a request, then deleted after 30 days. Location data is removed."
  };
}

export function dryRunIdentify() {
  const product = { brand: "Example", model: "Demo", name: "dishwasher rack", confidence: 0.5 };
  const parts = [
    withAdvice({
      id: 1, label: "rack wheel", visible: true, hidden: false, broken: true, missing: false,
      box: { x: 0.2, y: 0.4, w: 0.15, h: 0.15 }, note: "",
      route: "printable_file_found", route_label: ROUTES.printable_file_found,
      route_link: "https://www.printables.com/model/509143-bosch-dishwasher-wheel",
      route_reason: "A file was found, but the licence is non-commercial or unknown. Designer permission is needed before a maker can print it for a fee.",
      file: { title: "Bosch Dishwasher Wheel", url: "https://www.printables.com/model/509143-bosch-dishwasher-wheel", license: "CC BY-NC", commercial_ok: false, needs_designer_permission: true },
      printable: true
    }, product, "dishwasher-rack-wheel"),
    withAdvice({
      id: 2, label: "M4x12 screw", spec: "M4x12 screw", visible: true, hidden: false, broken: false, missing: false,
      box: { x: 0.5, y: 0.5, w: 0.08, h: 0.08 }, note: "",
      route: "buy_off_the_shelf", route_label: ROUTES.buy_off_the_shelf,
      route_link: "https://duckduckgo.com/?q=M4x12%20screw%20buy",
      route_reason: "This looks like standard hardware or electronics. EmitRun does not sell these. Buy the matching spec locally or online.",
      file: null, printable: false
    }, product),
    withAdvice({
      id: 3, label: "internal axle", visible: false, hidden: true, broken: false, missing: false, box: null, note: HIDDEN_LABEL,
      route: "needs_designer", route_label: ROUTES.needs_designer,
      route_link: "https://emitrun.com/?part=internal%20axle#intake-buyer",
      route_reason: "No file yet: a designer can model it.",
      file: null, printable: true
    }, product)
  ];
  return {
    ok: true,
    dry_run: true,
    product,
    parts,
    suggested_matches: [],
    confidence: 0.5,
    summary: "We think this is Example Demo dishwasher rack.",
    hidden_note: HIDDEN_LABEL,
    scale_note: "For a rough size, put a coin or ruler in the photo.",
    kit: kitFromParts(parts, [1, 3]),
    split_allowed: true,
    swarm_note: SWARM_NOTE,
    pilot: PILOT_NOTE,
    stored: false
  };
}

const idempotencyMemory = new Map();

export async function readIdempotent(key) {
  if (!key) return null;
  if (idempotencyMemory.has(key)) return idempotencyMemory.get(key);
  try {
    const cache = caches.default;
    const hit = await cache.match("https://emitrun.com/idempotency/identify_parts/" + encodeURIComponent(key));
    if (!hit) return null;
    return await hit.json();
  } catch (e) {
    return null;
  }
}

export async function writeIdempotent(key, body) {
  if (!key) return;
  idempotencyMemory.set(key, body);
  try {
    const cache = caches.default;
    await cache.put(
      "https://emitrun.com/idempotency/identify_parts/" + encodeURIComponent(key),
      new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=3600" } })
    );
  } catch (e) {}
}

export function sniffImage(bytes) {
  if (!bytes || bytes.length < 12) return null;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45;
  if (!isJpeg && !isPng && !isWebp) return null;
  return isJpeg ? "image/jpeg" : isPng ? "image/png" : "image/webp";
}

export async function identifyPhoto(env, bytes, mime, options = {}) {
  const identify = await runIdentifyVision(env.AI, bytes, mime);
  const keywords = stripUnsafeWord(identify.keywords || keywordsFromIdentify(identify));
  const unsafe = identify.unsafe ? checkPhotoSafety(identify.keywords || keywords) : checkPhotoSafety(keywords);
  const brand = identify.product && identify.product.brand;
  const query = options.part_query || (identify.damaged && (identify.parts.find((p) => p.id === identify.damaged.part_id) || {}).label) || keywords;
  const matches = unsafe ? [] : await suggestedMatches(query, brand, options.fetchImpl);
  const parts = unsafe ? (identify.parts || []).map((p) => withAdvice({
    ...p,
    ...assignRoute(p, [], identify.product),
    matches: []
  }, identify.product)) : await routeParts(identify, options.fetchImpl);
  const kit = kitFromParts(parts, parts.filter((p) => p.printable && (p.broken || p.missing)).map((p) => p.id));
  return {
    ok: true,
    stored: false,
    identify: publicIdentify(identify, parts),
    product: identify.product,
    parts,
    suggested_matches: matches,
    confidence: identify.product.confidence,
    keywords,
    unsafe: unsafe || null,
    damaged: identify.damaged,
    scale: identify.scale,
    hidden_note: identify.hidden_note,
    scale_note: identify.scale_note,
    kit,
    split_allowed: true,
    swarm_note: SWARM_NOTE,
    pilot: PILOT_NOTE,
    none_yet: matches.filter((m) => !m.search_link).length === 0,
    made_for_you: parts.filter((p) => p.route === "needs_designer").slice(0, 4).map((p) => madeForYouDraft({
      label: p.label,
      objectType: (identify.product && (identify.product.name || identify.product.model)) || p.label,
      diameter_mm: options.diameter_mm
    }))
  };
}
