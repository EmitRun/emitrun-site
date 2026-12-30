// Picture-based ranking for the homepage photo check.
// The photo's EmbeddingGemma 2 vector is compared (cosine) with stored vectors of catalog model thumbnails
// and part-page texts. That picture score is blended with the existing keyword score, and only matches
// above MATCH_THRESHOLD are shown.
import { PARTS, searchParts } from "./parts-catalog.js";
import { PICTURE_INDEX } from "./picture-index.js";

export const EMBED_MODEL = "@cf/google/embeddinggemma-2";
export const PICTURE_WEIGHT = 0.75;
export const MATCH_THRESHOLD = 0.68;
const TEXT_SCORE_CAP = 6;

export function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Returns the photo's embedding, or null if the model fails.
export async function embedPhoto(ai, bytes, mime) {
  try {
    const result = await ai.run(EMBED_MODEL, {
      messages: [[{ role: "user", content: [{ type: "image_url", image_url: { url: "data:" + mime + ";base64," + toBase64(bytes) } }] }]]
    });
    const e = result && result.data && result.data[0] && result.data[0].embedding;
    return Array.isArray(e) && e.length ? e : null;
  } catch (err) {
    return null;
  }
}

function card(part) {
  const m = (part.models || [])[0];
  return {
    slug: part.slug, title: part.title, url: "https://emitrun.com/parts/" + part.slug,
    model: m ? { title: m.title, designer: m.designer, license: m.license, url: m.url, commercial_ok: !!m.commercial_ok } : null,
    stl: null
  };
}

// Ranks parts by picture similarity blended with the keyword score. Returns up to "limit" cards above the threshold.
export function rankByPicture(photoVec, keywords, limit = 3, index = PICTURE_INDEX) {
  const pic = new Map();
  const bump = (slug, s) => { if (!pic.has(slug) || s > pic.get(slug)) pic.set(slug, s); };
  for (const m of index.models) bump(m.slug, cosine(photoVec, m.v));
  for (const p of index.parts) bump(p.slug, cosine(photoVec, p.v));
  const text = new Map();
  if (keywords) for (const { part, score } of searchParts(keywords)) if (score > 0) text.set(part.slug, Math.min(score, TEXT_SCORE_CAP) / TEXT_SCORE_CAP);
  const ranked = [];
  for (const part of PARTS) {
    if (!pic.has(part.slug)) continue;
    const picture = pic.get(part.slug);
    const t = text.get(part.slug) || 0;
    const score = PICTURE_WEIGHT * picture + (1 - PICTURE_WEIGHT) * t;
    ranked.push({ part, picture, text: t, score });
  }
  ranked.sort((a, b) => b.score - a.score);
  return ranked.slice(0, limit).filter((r) => r.score >= MATCH_THRESHOLD)
    .map((r) => ({ ...card(r.part), score: Math.round(r.score * 1000) / 1000 }));
}
