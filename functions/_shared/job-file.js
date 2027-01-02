// Every maker job needs a human part name and a way to get a printable file.
import { PARTS, partUrl } from "./parts-catalog.js";
import { draftKind, modelId } from "./mesh-preview.js";
import { modelThumb } from "./model-thumbs.js";
import { requestNeeds } from "./printers.js";
import { priceEstimate } from "./estimate.js";

const GENERIC = new Set(["toy", "object", "thing", "item", "product", "photo", "image", "picture", "part"]);

export function humanPartName(payload) {
  const p = payload || {};
  const part = typeof p.chosen_part === "string" ? PARTS.find((x) => x.slug === p.chosen_part) : null;
  if (p.ai_design && p.ai_design.status === "ready" && !p.chosen_part) return "AI design draft";
  const raw = String(p.project || p.part_description || p.photo_description || "").replace(/\s+/g, " ").trim();
  if (raw && !raw.includes(",")) return raw.slice(0, 80);
  if (part && (part.title || part.name)) return part.title || part.name;
  if (!raw) return "Requested part";
  if (!raw.includes(",")) return raw.slice(0, 80);
  const bits = raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const kept = bits.filter((bit) => !GENERIC.has(bit));
  const use = (kept.length ? kept : bits).slice(0, 3);
  const phrase = use.join(" ");
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

function printables(text) {
  const m = /https:\/\/(?:www\.)?printables\.com\/model\/\d+[a-z0-9-]*/i.exec(String(text || ""));
  return m ? m[0].replace(/^https:\/\/(?:www\.)?/, "https://www.") : null;
}

export function jobFile(payload, opts = {}) {
  const p = payload || {};
  const origin = opts.origin || "https://emitrun.com";
  const token = opts.claimToken ? encodeURIComponent(opts.claimToken) : "";
  const part = typeof p.chosen_part === "string" ? PARTS.find((x) => x.slug === p.chosen_part) : null;
  const model = printables(p.model_url) || printables(p.file_details) || (part && (part.models || []).find((x) => /printables\.com\/model\//.test(x.url)) || {}).url || null;
  const uploaded = p.file && /^(STL|3MF)$/i.test(p.file.format || "") && p.file.stored === "r2";
  const aiReady = p.ai_design && p.ai_design.id && p.ai_design.status === "ready";
  const photoStored = Boolean((p.file && p.file.stored === "r2" && /jpe?g|png|webp/i.test(p.file.format || "")) || (p.photo && p.photo.stored));
  const kindName = draftKind([p.project, p.file_details, p.draft_kind].filter(Boolean).join(" "));
  const draftUrl = origin + "/api/part-mesh?draft=" + encodeURIComponent(p.draft_kind || kindName) + "&d=" + (p.draft_diameter === 35 ? "35" : "32") + "&format=stl";
  const fileUrl = token ? origin + "/jobs/file?t=" + token : null;
  const photoUrl = token && photoStored ? origin + "/jobs/photo?t=" + token : null;
  const thumb = model ? modelThumb(modelId(model)) : "";
  const thumbUrl = thumb ? origin + "/api/part-thumb?u=" + encodeURIComponent(thumb) : null;
  const threeMf = Boolean((p.file && /^3MF$/i.test(p.file.format || "")) || p.draft_3mf || aiReady || (!uploaded && !model));
  const downloadLabel = threeMf ? "Download print file (.3mf)" : "Download print file";

  if (uploaded || aiReady) {
    return {
      kind: aiReady && !uploaded ? "ai" : "exact",
      title: humanPartName(p),
      summary: aiReady && !uploaded ? "AI design draft. Download the file and open it in Bambu Studio." : "The printable file is ready. Download it and open it in Bambu Studio.",
      download: fileUrl,
      downloadLabel: uploaded && /^3MF$/i.test(p.file.format || "") ? "Download print file (.3mf)" : "Download print file",
      printables: null,
      partPage: part ? partUrl(part) : null,
      photoUrl,
      thumbUrl: null,
      draftUrl: null
    };
  }
  if (model) {
    return {
      kind: "exact",
      title: humanPartName(p),
      summary: "Open the matched model, then choose Open in Bambu Studio. Printables may ask you to log in.",
      download: fileUrl,
      downloadLabel: "Download print file",
      printables: model,
      partPage: part ? partUrl(part) : null,
      photoUrl,
      thumbUrl,
      draftUrl: null
    };
  }
  if (p.made_for_you || p.draft_kind || (!part && (photoStored || p.draft))) {
    return {
      kind: photoStored || p.draft ? "photo" : "draft",
      title: humanPartName(p),
      summary: photoStored
        ? "Photo-only job: see the buyer photo and draft. Download the draft and open it in Bambu Studio."
        : "Photo-only job: the buyer photo arrives when they finish the request. A draft file is ready to download.",
      download: fileUrl || (draftUrl + "&format=3mf"),
      downloadLabel,
      printables: null,
      partPage: null,
      photoUrl,
      thumbUrl: null,
      draftUrl
    };
  }
  return {
    kind: "draft",
    title: humanPartName(p),
    summary: "Download the draft file and open it in Bambu Studio.",
    download: fileUrl || (draftUrl + "&format=3mf"),
    downloadLabel,
    printables: null,
    partPage: part ? partUrl(part) : null,
    photoUrl,
    thumbUrl: null,
    draftUrl
  };
}

export function jobFacts(payload) {
  const p = payload || {};
  const needs = requestNeeds(p);
  const text = [p.project, p.part_description, p.file_details, p.material, needs.material].filter(Boolean).join(" ");
  let material = needs.material || p.material || "";
  if (!material || /^plastic$/i.test(material)) {
    material = /\b(figurine|toy|decor|statue)\b/i.test(text) || /\bplastic\b/i.test(text) ? "PLA" : "PLA";
  }
  const est = priceEstimate({ slug: p.chosen_part, size: needs.size, meshGrams: needs.meshGrams, material, quantity: p.quantity });
  const grams = needs.meshGrams || needs.grams || est.grams;
  const hours = est.breakdown && est.breakdown.machine_time && est.breakdown.machine_time.hours;
  const minutes = hours != null ? Math.max(1, Math.round(hours * 60)) : Math.max(1, Math.round((grams || 20) / 21.47 * 60));
  const pay = est.minimumApplied && est.low === est.high
    ? "Estimated maker pay about $" + est.low
    : "about $" + est.low + "–" + est.high + " job value";
  return {
    name: humanPartName(p),
    material,
    grams,
    minutes,
    pay,
    estimate: est,
    meta: material + " · about " + grams + " g · about " + minutes + " min print"
  };
}

export function fileEmailLines(file) {
  const lines = [file.summary];
  if (file.partPage) lines.push("Part page: " + file.partPage);
  if (file.printables) lines.push("Matched model: " + file.printables);
  if (file.download) lines.push((file.downloadLabel || "Download print file") + ": " + file.download);
  if (file.photoUrl) lines.push("Buyer photo: " + file.photoUrl);
  lines.push("Open in Bambu Studio: download the file, then open it in Bambu Studio.");
  return lines;
}
