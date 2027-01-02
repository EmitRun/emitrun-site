// Build the snap option list: best match first, Made for you when needed, at most 4 honest options.
import { PARTS } from "./parts-catalog.js";
import { priceEstimate } from "./estimate.js";
import { licensePolicy, madeForYouCard, modelId, draftKind, sizeLine } from "./mesh-preview.js";
import { listedSizeMm, closeMatch, matchesObject } from "./snap-object.js";
import { modelThumb } from "./model-thumbs.js";

function displayModel(card) {
  const part = PARTS.find((p) => p.slug === card.slug);
  const models = (part && part.models) || [];
  const preferred = models.find((m) => licensePolicy(m.license, { licence: card.licence }).display) || card.model;
  return preferred || null;
}

function publicMeshUrl(model) {
  const link = String(model && (model.file_url || model.mesh_url || model.stl) || "");
  if (!/^https:\/\//i.test(link) || /printables\.com/i.test(link)) return "";
  return link;
}

export function decorateOption(card, object) {
  const part = PARTS.find((p) => p.slug === card.slug);
  const model = card.made_for_you ? null : displayModel(card);
  const policy = model ? licensePolicy(model.license, { licence: card.licence, homeOnly: card.licence === "home-print-only" }) : { display: false, display_only: false, maker_print: false };
  const size = card.size_mm || (part ? listedSizeMm(part) : (object && object.type === "vacuum extension tube" ? [object.diameter_mm || 32, object.diameter_mm || 32, 180] : [40, 30, 20]));
  const kind = draftKind([card.title, card.slug, card.name, card.made_for_you && object && object.label].filter(Boolean).join(" "));
  const id = model ? modelId(model.url) : "";
  const publicFile = publicMeshUrl(model);
  const thumb = card.thumbnail || (model && model.thumbnail) || (id ? modelThumb(id) : "");
  const nc = card.licence === "home-print-only" || (model && model.commercial_ok === false) || policy.display_only;
  const priced = priceEstimate({ slug: card.slug === "made-for-you" ? "" : card.slug, size });
  const canMesh = !!(policy.display && id && publicFile);
  return {
    ...card,
    model: model ? { title: model.title, designer: model.designer, license: model.license, url: model.url, commercial_ok: !!model.commercial_ok, source: model.source || "Printables", thumbnail: thumb || undefined } : card.model,
    size_mm: size,
    size_line: card.size_line || sizeLine(kind, size, object && object.diameter_mm),
    mesh_url: card.made_for_you ? card.mesh_url : (canMesh ? "/api/part-mesh?model=" + id : null),
    thumbnail: thumb || null,
    preview: card.made_for_you ? "draft" : (canMesh ? "mesh" : "thumb"),
    display_only: !!policy.display_only || card.licence === "home-print-only",
    estimate: nc && !card.made_for_you ? null : {
      low: priced.low, high: priced.high, grams: priced.grams,
      hours: priced.breakdown && priced.breakdown.machine_time && priced.breakdown.machine_time.hours,
      minimumApplied: !!priced.minimumApplied,
      text: priced.minimumApplied ? "$" + priced.low + " minimum job price" : priced.text,
      label: "Estimate, not a quote"
    },
    price_label: card.made_for_you ? null : (nc ? "Free to print yourself" : null)
  };
}

function honestCard(card, object) {
  if (!card || card.slug === "no-exact-file") return false;
  if (card.made_for_you || card.exact) return true;
  return closeMatch(card, object) || matchesObject(card, object);
}

function realPreview(card) {
  if (!card) return false;
  if (card.mesh_url && /[?&]draft=block(?:&|$)/.test(card.mesh_url)) return false;
  if (card.made_for_you) return !!(card.mesh_url || card.thumbnail);
  return !!(card.mesh_url || card.thumbnail);
}

export function buildSnapOptions(ranked, object, description, confidence) {
  const list = (ranked || []).filter((card) => honestCard(card, object));
  const exact = list.filter((card) => card.exact);
  const needDraft = !(confidence >= 0.8) || !exact.length;
  const options = [];
  if (needDraft && !exact.length) options.push(madeForYouCard(object, description));
  for (const card of list) {
    if (options.length >= 4) break;
    if (options.some((o) => o.slug === card.slug)) continue;
    options.push(card);
  }
  if (needDraft && exact.length && !options.some((o) => o.made_for_you)) {
    if (options.length < 4) options.push(madeForYouCard(object, description));
    else options.splice(Math.min(3, options.length), 1, madeForYouCard(object, description));
  }
  const decorated = options.slice(0, 4).map((card) => decorateOption(card, object)).filter(realPreview);
  const cable = /\b(cable|cord|earphone|earbud|headphone|charger)\b/i.test(String((object && (object.label || object.type)) || description || ""));
  const ready = cable ? decorated.filter((card) => !card.made_for_you).concat(decorated.filter((card) => card.made_for_you)).slice(0, 4) : decorated;
  if (!ready.length) {
    const honest = decorateOption({
      slug: "no-exact-file",
      title: "No exact file yet",
      name: "No exact file yet",
      url: "https://emitrun.com/#intake-buyer",
      model: null,
      related: false,
      exact: false,
      summary: "We'll have it designed for you",
      description: description || (object && object.label) || "this part"
    }, object);
    honest.mesh_url = null;
    honest.preview = "none";
    return [{ ...honest, rank: 1, option_id: "no-exact-file:1" }];
  }
  return ready.map((card, index) => ({ ...card, rank: index + 1, option_id: card.slug + ":" + (index + 1) }));
}
