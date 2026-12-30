// Learned picture fingerprints: when someone confirms a suggested part with "Make this part" and sends the request,
// the photo's fingerprint (not the photo) is stored for that part, so later photos of the same part match better.
import { PARTS } from "./parts-catalog.js";
import { PICTURE_INDEX } from "./picture-index.js";
import { decodeVec, cosine } from "./picture-match.js";

export const LEARN_LIMITS = Object.freeze({ dims: 768, perPart: 20, total: 2000, keepDays: 30, minSimilarity: 0.5, candidateParts: 12 });
const B64_LEN = 2048; // 768 Int16 values = 1536 bytes = 2048 base64 chars

function fromBase64(s) {
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function encodeInt16(vec) {
  const bytes = new Uint8Array(vec.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < vec.length; i++) {
    const x = Math.max(-1, Math.min(1, vec[i]));
    view.setInt16(i * 2, Math.round(x * 32767), true);
  }
  return toBase64(bytes);
}

// Accepts the carried fingerprint: an Int16 base64 string of exactly 768 values, or an array of 768 finite numbers.
// Returns the canonical Int16 base64 string, or null.
export function validateLearnedVector(raw) {
  let vec = null;
  if (typeof raw === "string") {
    if (raw.length !== B64_LEN || !/^[A-Za-z0-9+/]{2048}$/.test(raw)) return null;
    try {
      const bytes = fromBase64(raw);
      if (bytes.length !== LEARN_LIMITS.dims * 2) return null;
      vec = decodeVec({ v: raw });
    } catch (e) { return null; }
  } else if (Array.isArray(raw)) {
    if (raw.length !== LEARN_LIMITS.dims) return null;
    if (!raw.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
    return validateLearnedVector(encodeInt16(raw));
  } else {
    return null;
  }
  let norm = 0;
  for (let i = 0; i < vec.length; i++) { if (!Number.isFinite(vec[i])) return null; norm += vec[i] * vec[i]; }
  if (!(norm > 0.01)) return null;
  return typeof raw === "string" ? raw : encodeInt16(vec);
}

export function knownPart(slug) {
  return typeof slug === "string" && /^[a-z0-9-]{1,80}$/.test(slug) && PARTS.some((p) => p.slug === slug);
}

// Poisoning guard: a carried fingerprint is only learned if it looks like the part it claims to be,
// i.e. it is reasonably close to one of that part's catalog pictures or texts.
export function plausibleForPart(encoded, slug, index = PICTURE_INDEX) {
  const v = decodeVec({ v: encoded });
  let best = 0;
  for (const m of index.models) if (m.slug === slug) best = Math.max(best, cosine(v, decodeVec(m)));
  for (const p of index.parts) if (p.slug === slug) best = Math.max(best, cosine(v, decodeVec(p)));
  return best >= LEARN_LIMITS.minSimilarity;
}

const cutoff = (now) => new Date(now - LEARN_LIMITS.keepDays * 86400000).toISOString();

// Stores one learned fingerprint within the caps. Never throws.
export async function saveLearnedVector(db, slug, encoded, requestId, now = Date.now()) {
  try {
    if (!db || !knownPart(slug) || !encoded) return false;
    const at = new Date(now).toISOString();
    await db.prepare("DELETE FROM learned_vectors WHERE created_at < ?1").bind(cutoff(now)).run();
    await db.prepare(
      "INSERT INTO learned_vectors (part_slug, vector, created_at, source_request_id) " +
      "SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM learned_vectors) < ?5"
    ).bind(slug, encoded, at, requestId || null, LEARN_LIMITS.total).run();
    await db.prepare(
      "DELETE FROM learned_vectors WHERE part_slug = ?1 AND id NOT IN " +
      "(SELECT id FROM learned_vectors WHERE part_slug = ?1 ORDER BY id DESC LIMIT ?2)"
    ).bind(slug, LEARN_LIMITS.perPart).run();
    return true;
  } catch (e) {
    return false;
  }
}

// Loads learned fingerprints for a few candidate parts only (small read).
export async function loadLearnedVectors(db, slugs, now = Date.now()) {
  try {
    if (!db || !slugs.length) return [];
    const list = slugs.slice(0, LEARN_LIMITS.candidateParts);
    const marks = list.map((_, i) => "?" + (i + 2)).join(", ");
    const r = await db.prepare(
      "SELECT part_slug, vector FROM learned_vectors WHERE created_at >= ?1 AND part_slug IN (" + marks + ") LIMIT " +
      (list.length * LEARN_LIMITS.perPart)
    ).bind(cutoff(now), ...list).all();
    return ((r && r.results) || []).map((row) => ({ slug: row.part_slug, v: row.vector }));
  } catch (e) {
    return [];
  }
}
