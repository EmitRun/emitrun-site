// Rank snap matches by the photographed object, not nearby accessories.
import { PARTS } from "./parts-catalog.js";
import { partCard } from "./picture-match.js";

const TUBE = /\b(?:vacuum\s+)?(?:extension\s+)?(?:tube|wand|pipe|extension)\b/i;
const WAND = /\b(?:extension\s+tube|vacuum\s+(?:extension\s+)?(?:tube|wand|pipe)|(?:metal|plastic)\s+tube|wand)\b/i;
const DIAMETER = /\b(32|35)\s*mm\b/i;

export function identifySnapObject(text, identify) {
  const bits = [
    text,
    identify && identify.product && [identify.product.brand, identify.product.model, identify.product.name].filter(Boolean).join(" "),
    identify && identify.parts && identify.parts.map((p) => p.label).join(" "),
    identify && identify.keywords
  ].filter(Boolean).join(" ");
  const diameter = DIAMETER.exec(bits);
  const vacuum = /\b(vacuum|hoover|dyson|miele|henry|cleaner)\b/i.test(bits);
  const hoseWand = vacuum && /\bhose\b/i.test(bits) && /\b(pipe|wand|tube|extension)\b/i.test(bits);
  if (WAND.test(bits) || hoseWand || (TUBE.test(bits) && (vacuum || /\b(extension|wand|tube|pipe)\b/i.test(bits)))) {
    return {
      type: "vacuum extension tube",
      label: "vacuum extension tube",
      diameter_mm: diameter ? Number(diameter[1]) : null,
      confidence: identify && identify.product && identify.product.confidence >= 0.55 ? identify.product.confidence : 0.74
    };
  }
  const name = identify && identify.product && (identify.product.name || identify.product.model);
  return {
    type: name || String(text || "part").slice(0, 80),
    label: name || String(text || "part").slice(0, 80),
    diameter_mm: diameter ? Number(diameter[1]) : null,
    confidence: identify && identify.product && typeof identify.product.confidence === "number" ? identify.product.confidence : 0.5
  };
}

function objectWords(object) {
  if (object && object.type === "vacuum extension tube") return ["tube", "wand", "extension", "adapter", "adaptor"];
  return String(object && object.type || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
}

function cardText(card) {
  return [card && card.slug, card && card.title, card && card.name, card && card.model && card.model.title].filter(Boolean).join(" ").toLowerCase();
}

export function matchesObject(card, object) {
  const words = objectWords(object);
  const text = cardText(card);
  if (!words.length) return false;
  if (object && object.type === "vacuum extension tube") {
    if (/\b(crevice|nozzle|handle|clip|brush|end cap|plug|cap)\b/.test(text)) return false;
    if (!/\b(vacuum|hoover|dyson|miele)\b/.test(text) && !/\b(wand|extension)\b/.test(text)) return false;
    return /\b(tube|wand|extension)\b/.test(text);
  }
  return words.every((w) => text.includes(w));
}

function cableLike(object) {
  return /\b(cable|cord|wire|charger|earphone|earbud|headphone|lightning|usb)\b/i.test(String(object && (object.type || object.label) || ""));
}

function cableHelper(card) {
  return /\b(cable|cord|protector|strain|relief|sleeve|clip|organiser|organizer)\b/.test(cardText(card));
}

export function closeMatch(card, object) {
  if (!card || card.slug === "no-exact-file") return false;
  if (matchesObject(card, object)) return true;
  const text = cardText(card);
  if (cableLike(object) && cableHelper(card)) return true;
  if (object && object.type === "vacuum extension tube") {
    if (/\b(crevice|nozzle|handle|clip|brush|end cap|plug|cap|wheel|dock|filter|squeezer|latch|twin)\b/.test(text)) return false;
    return /\b(vacuum|hoover)\b/.test(text) && /\b(adapter|adaptor|hose|wand|tube|extension|coupler|reducer|pipe)\b/.test(text);
  }
  const words = objectWords(object);
  if (!words.length) return false;
  const hits = words.filter((w) => text.includes(w)).length;
  return hits >= Math.max(1, Math.ceil(words.length * 0.6));
}

export function noExactFileCard(object, description) {
  const label = object && object.label ? object.label : "this part";
  return {
    slug: "no-exact-file",
    title: "No exact file yet",
    name: "No exact file yet",
    url: "https://emitrun.com/#intake-buyer",
    model: null,
    route: "needs_designer",
    related: false,
    exact: false,
    summary: "We'll have it designed for you. A local maker can make " + label + " from the photo and a measurement.",
    description: description || label,
    licence: "",
    estimate_route: "needs_designer"
  };
}

export function rankSnapMatches(cards, object, description) {
  const list = [];
  const seen = new Set();
  for (const card of cards || []) {
    if (!card || !card.slug || seen.has(card.slug)) continue;
    seen.add(card.slug);
    list.push(card);
  }
  for (const part of PARTS) {
    if (seen.has(part.slug)) continue;
    const card = partCard(part);
    if (matchesObject(card, object) || closeMatch(card, object)) {
      seen.add(part.slug);
      list.push(card);
    }
  }
  const exact = [];
  const related = [];
  for (const card of list) {
    if (!card || card.slug === "no-exact-file") continue;
    if (matchesObject(card, object) && (card.score == null || card.score >= 0.68)) exact.push({ ...card, exact: true, related: false });
    else if (closeMatch(card, object)) related.push({ ...card, exact: false, related: true, relation: "Related, not the same part" });
  }
  if (!exact.length) return [noExactFileCard(object, description), ...related.slice(0, 3)];
  return exact.concat(related).slice(0, 4);
}

export function listedSizeMm(part) {
  if (part && Array.isArray(part.size_mm) && part.size_mm.length === 3) return part.size_mm.slice();
  const slug = part && part.slug || "";
  const table = {
    "vacuum-crevice-nozzle": [32, 32, 140],
    "vacuum-hose-adapter": [40, 40, 50],
    "dyson-vacuum-clip": [28, 18, 36],
    "official-miele-3d4u-micro-handle": [47, 47, 90],
    "appliance-knob": [40, 40, 25],
    "dishwasher-rack-wheel": [40, 40, 12],
    "drawer-shelf-clip": [30, 12, 18],
    "battery-cover": [50, 30, 8],
    "cable-hose-clip": [25, 15, 12]
  };
  if (table[slug]) return table[slug].slice();
  const category = String(part && part.category || "");
  if (/vacuum/i.test(category)) return [36, 36, 48];
  if (/dishwasher/i.test(category)) return [40, 40, 14];
  return [40, 30, 20];
}

export function catalogSizes() {
  return PARTS.map((part) => ({ slug: part.slug, size_mm: listedSizeMm(part) }));
}
