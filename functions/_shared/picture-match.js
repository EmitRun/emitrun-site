// Picture-based ranking for the homepage photo check.
// The photo's EmbeddingGemma 2 vector is compared (cosine) with stored vectors of catalog model thumbnails
// and part-page texts. That picture score is blended with the existing keyword score, and matches above
// MATCH_THRESHOLD are shown (with the top closest parts returned when nothing clears the threshold).
import { PARTS, searchParts, printYourself } from "./parts-catalog.js";
import { PICTURE_INDEX } from "./picture-index.js";

export const EMBED_MODEL = "@cf/google/embeddinggemma-2";
export const PICTURE_WEIGHT = 0.75;
export const MATCH_THRESHOLD = 0.68;
const TEXT_SCORE_CAP = 6;

const decodedCache = new WeakMap();

export function decodeVec(entry) {
  if (Array.isArray(entry)) return entry;
  const v = entry && entry.v;
  if (Array.isArray(v) || v instanceof Float32Array) return v;
  if (typeof v !== "string") return [];
  const cached = decodedCache.get(entry);
  if (cached) return cached;
  const bin = atob(v);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const n = bytes.length >> 1;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = view.getInt16(i * 2, true) / 32767;
  decodedCache.set(entry, out);
  return out;
}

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

export function partCard(part) {
  const m = (part.models || [])[0];
  return {
    slug: part.slug, title: part.title, url: "https://emitrun.com/parts/" + part.slug,
    model: m ? { title: m.title, designer: m.designer, license: m.license, url: m.url, commercial_ok: !!m.commercial_ok } : null,
    stl: null,
    ...(printYourself(part) || {})
  };
}

// Candidate parts for learned fingerprints: the best `n` parts by catalog picture score plus keyword hits.
export function candidateSlugs(photoVec, keywords, n = 10, index = PICTURE_INDEX) {
  const pic = new Map();
  const bump = (slug, s) => { if (!pic.has(slug) || s > pic.get(slug)) pic.set(slug, s); };
  for (const m of index.models) bump(m.slug, cosine(photoVec, decodeVec(m)));
  for (const p of index.parts) bump(p.slug, cosine(photoVec, decodeVec(p)));
  const out = [...pic.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([slug]) => slug);
  if (keywords) for (const { part, score } of searchParts(keywords).slice(0, 2)) if (score > 0 && !out.includes(part.slug)) out.push(part.slug);
  return out;
}

// Ranks parts by picture similarity blended with keyword score.
// Returns { matches, closest } where matches clear MATCH_THRESHOLD and closest are the top "limit" overall.
export function rankByPictureDetailed(photoVec, keywords, limit = 3, index = PICTURE_INDEX, learned = []) {
  const pic = new Map();
  const bump = (slug, s) => { if (!pic.has(slug) || s > pic.get(slug)) pic.set(slug, s); };
  for (const m of index.models) bump(m.slug, cosine(photoVec, decodeVec(m)));
  for (const p of index.parts) bump(p.slug, cosine(photoVec, decodeVec(p)));
  // Confirmed photos from earlier requests can only raise a part's picture score, never lower it.
  for (const l of learned || []) if (l && l.slug) bump(l.slug, cosine(photoVec, decodeVec(l)));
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
  const format = (r) => ({ ...partCard(r.part), score: Math.round(r.score * 1000) / 1000 });
  const top = ranked.slice(0, limit);
  const matches = top.filter((r) => r.score >= MATCH_THRESHOLD).map(format);
  const closest = top.map(format);
  return { matches, closest };
}

export function rankByPicture(photoVec, keywords, limit = 3, index = PICTURE_INDEX) {
  return rankByPictureDetailed(photoVec, keywords, limit, index).matches;
}
