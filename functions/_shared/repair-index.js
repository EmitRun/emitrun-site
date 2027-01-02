// Repair Index v1: public product -> spare part -> what you can do.
// Serves the bundled seed. D1 is optional until the owner applies 0017 and the seed.
import { REPAIR_INDEX } from "./repair-index-data.js";
import { bestPartTerm } from "./part-terms.js";

export const REPAIR_ROUTES = Object.freeze({
  printable_file_found: "Printable file found",
  buy_off_the_shelf: "Buy off the shelf",
  needs_designer: "Needs a designer",
  not_printable: "Not printable"
});

export const DATASET_LICENCE = "CC BY 4.0";
export const LICENCE_NOTE = REPAIR_INDEX.licence_note;

const SAFETY_LABELS = Object.freeze({
  printable: "Printable",
  caution: "Caution",
  not_printable: "Not printable"
});

function safetyLabel(value) {
  return SAFETY_LABELS[value] || value;
}

export function normalizePartNumber(value) {
  const raw = String(value || "").toUpperCase().replace(/[\s\-_./]/g, "");
  if (/^\d+$/.test(raw)) return raw.replace(/^0+(?=\d)/, "");
  return raw;
}

function looksLikePartNumber(token) {
  const normalized = normalizePartNumber(token);
  return normalized.length >= 5 && /\d/.test(normalized);
}

function queryIsPartNumber(q) {
  const words = String(q || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.some((w) => !/\d/.test(w))) return false;
  return looksLikePartNumber(q);
}

function partNumberMatch(part, token) {
  const want = normalizePartNumber(token);
  return (part.part_numbers || []).some((pn) => normalizePartNumber(pn) === want);
}

function textWords(part) {
  return haystack(part).split(/[^a-z0-9]+/).filter(Boolean);
}

function tokenMatches(part, token) {
  const lower = token.toLowerCase();
  if (looksLikePartNumber(token)) {
    if (partNumberMatch(part, token)) return true;
    const want = normalizePartNumber(token);
    return textWords(part).some((word) => word === lower || normalizePartNumber(word) === want);
  }
  return haystack(part).includes(lower);
}

const productsById = Object.fromEntries(REPAIR_INDEX.products.map((p) => [p.id, p]));

export function repairIndex() {
  return REPAIR_INDEX;
}

export function productFor(part) {
  return productsById[part.product_id] || null;
}

export function publicPart(part) {
  const product = productFor(part);
  const file = (part.printable_files && part.printable_files[0]) || null;
  const commercial = file ? !!file.commercial_ok : null;
  let cta = null;
  if (part.route === "printable_file_found" && file) {
    cta = commercial
      ? { label: "Get it printed nearby", href: "/print?model=" + encodeURIComponent(file.url) }
      : { label: "Request designer permission", href: "/print?model=" + encodeURIComponent(file.url) };
  } else if (part.route === "needs_designer") {
    cta = { label: "Request a design", href: "/?part=" + encodeURIComponent(part.name) + "#intake-buyer" };
  } else if (part.route === "buy_off_the_shelf" && part.availability.oem_url) {
    cta = { label: "See the listed spare part", href: part.availability.oem_url };
  } else if (part.route === "not_printable") {
    cta = { label: "See what we can't make", href: "/agents#what-we-cant-make" };
  }
  return {
    id: part.id,
    name: part.name,
    part_type: part.part_type,
    part_numbers: part.part_numbers || null,
    material_hint: part.material_hint,
    safety_class: part.safety_class,
    safety_reason: part.safety_reason,
    route: part.route,
    route_label: REPAIR_ROUTES[part.route],
    product: product ? { id: product.id, brand: product.brand, model: product.model, category: product.category, annex_ii: product.annex_ii } : null,
    answers: {
      can_you_buy_it: buyAnswer(part),
      can_you_print_it: printAnswer(part),
      proven_by_makers: "No maker fit confirmations yet. Part Passport links are empty in this pilot.",
      is_it_safe: safetyLabel(part.safety_class) + ": " + part.safety_reason
    },
    availability: part.availability,
    printable_files: part.printable_files,
    proofs: part.proofs,
    sources: part.sources,
    cta,
    page_url: "https://emitrun.com/repair/" + part.id,
    json_url: "https://emitrun.com/api/repair/parts/" + part.id + ".json",
    licence: DATASET_LICENCE,
    licence_note: LICENCE_NOTE,
    pilot: "Early access pilot. Estimate, not a quote. Information, not legal advice."
  };
}

function buyAnswer(part) {
  const a = part.availability || {};
  if (a.oem_sells === true) {
    const price = a.oem_price != null && a.oem_currency ? a.oem_price + " " + a.oem_currency : "price not recorded";
    return "A spare-part listing was checked (" + price + "). Confirm fit for your model.";
  }
  if (a.oem_sells === false) return "No OEM listing was found when this record was checked.";
  return "OEM availability was not confirmed. Unknown is stored as empty, not guessed.";
}

function printAnswer(part) {
  if (part.safety_class === "not_printable") return "Not printable: " + part.safety_reason;
  const file = part.printable_files && part.printable_files[0];
  if (!file) return "No verified printable file is indexed yet. A designer can model it.";
  if (!file.commercial_ok) return "A file was found, but the licence is non-commercial or otherwise restricted. Designer permission is needed before a maker prints it for someone else.";
  return "A printable file is indexed. The linked file keeps its own licence: " + file.licence + ".";
}

function haystack(part) {
  const product = productFor(part) || {};
  return [part.id, part.name, part.part_type, part.material_hint, product.brand, product.model, product.category, part.route, part.safety_class]
    .concat(part.part_numbers || [])
    .concat((part.printable_files || []).map((f) => f.file_material_hint))
    .concat((part.sources || []).map((s) => s.title))
    .join(" ")
    .toLowerCase();
}

function searchRepairIndexOnce(params = {}) {
  const q = String(params.q || "").trim().toLowerCase().slice(0, 200);
  const brand = String(params.brand || "").trim().toLowerCase();
  const model = String(params.model || "").trim().toLowerCase();
  const category = String(params.category || "").trim().toLowerCase();
  const route = String(params.route || "").trim();
  const safety = String(params.safety || "").trim();
  const commercial = params.commercial_ok;
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 25));
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const matches = [];
  for (const part of REPAIR_INDEX.parts) {
    const product = productFor(part) || {};
    if (brand && !String(product.brand || "").toLowerCase().includes(brand)) continue;
    if (model && !String(product.model || "").toLowerCase().includes(model)) continue;
    if (category && String(product.category || "").toLowerCase() !== category && !String(product.category || "").toLowerCase().includes(category)) continue;
    if (route && part.route !== route) continue;
    if (safety && part.safety_class !== safety) continue;
    if (commercial === true || commercial === "true" || commercial === "1") {
      if (!(part.printable_files || []).some((f) => f.commercial_ok)) continue;
    }
    if (commercial === false || commercial === "false" || commercial === "0") {
      if (!(part.printable_files || []).some((f) => f.commercial_ok === false)) continue;
    }
    if (queryIsPartNumber(params.q)) {
      if (!partNumberMatch(part, params.q) && !tokenMatches(part, String(params.q).trim())) continue;
    } else if (tokens.length && !tokens.every((t) => tokenMatches(part, t))) continue;
    matches.push(publicPart(part));
  }
  return {
    ok: true,
    query: q,
    count: Math.min(matches.length, limit),
    total: matches.length,
    licence: DATASET_LICENCE,
    licence_note: LICENCE_NOTE,
    pilot: "Early access pilot. Estimate, not a quote.",
    legal: "Information, not legal advice. Directive (EU) 2024/1799, applied from 31 July 2026.",
    matches: matches.slice(0, limit)
  };
}

export function searchRepairIndex(params = {}) {
  const originalQ = String(params.q || "");
  const first = searchRepairIndexOnce(params);
  if (first.total > 0 || !originalQ.trim() || queryIsPartNumber(originalQ)) return first;
  const hit = bestPartTerm(originalQ);
  if (!hit || hit.confidence < 0.7) return first;
  const brand = (originalQ.match(/\b(bosch|miele|siemens|samsung|lg|beko|whirlpool|electrolux|aeg|dyson|hoover)\b/i) || [])[0] || "";
  const expanded = [brand, hit.canonical].filter(Boolean).join(" ");
  if (!expanded || expanded.trim().toLowerCase() === originalQ.trim().toLowerCase()) return first;
  const second = searchRepairIndexOnce({ ...params, q: expanded });
  if (!second.total) return first;
  return { ...second, query: first.query };
}

export function getRepairPart(id) {
  const clean = String(id || "").replace(/\.json$/i, "");
  const part = REPAIR_INDEX.parts.find((p) => p.id === clean);
  return part ? publicPart(part) : null;
}

export function repairCounts() {
  const counts = { category: {}, route: {}, safety: {}, with_file: 0, with_part_numbers: 0, parts: REPAIR_INDEX.parts.length };
  for (const part of REPAIR_INDEX.parts) {
    const cat = (productFor(part) || {}).category || "unknown";
    counts.category[cat] = (counts.category[cat] || 0) + 1;
    counts.route[part.route] = (counts.route[part.route] || 0) + 1;
    counts.safety[part.safety_class] = (counts.safety[part.safety_class] || 0) + 1;
    if (part.printable_files && part.printable_files.length) counts.with_file++;
    if (part.part_numbers && part.part_numbers.length) counts.with_part_numbers++;
  }
  return counts;
}
