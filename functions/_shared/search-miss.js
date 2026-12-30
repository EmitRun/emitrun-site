// Anonymous counting of part searches with no catalog match (demand data).
// Stores only: UTC day, cleaned search words (max 80 chars), source (web|agent), count.
// No IP addresses, cookies, visitor hashes or personal data.
// Fail open for the visitor (never throws), fail closed for writes (missing table = no write).

export const MISS_LIMITS = Object.freeze({ maxQueryChars: 80, maxDistinctPerDay: 2000, minQueryChars: 2 });

const STREET_WORDS = "street|st|avenue|ave|road|rd|lane|ln|drive|dr|boulevard|blvd|way|court|ct|place|square|straat|laan|weg|plein|gracht|kade|dijk|singel|hof|gasse|strasse|straße|rue|calle|via";
const STREET_SUFFIX = "straat|laan|gracht|kade|dijk|singel|strasse|straße|weg|plein";
const POSTCODE = "(?:\\d{4}\\s?[a-z]{2}|\\d{4,6}|[a-z]{1,2}\\d[a-z\\d]?\\s?\\d[a-z]{2})";

const STRIP = [
  // Email addresses (also without a dot in the domain, e.g. "me@localhost").
  /[^\s@]+@[^\s@]+/g,
  // Links and @handles.
  /\b(?:https?:\/\/|www\.)\S+/g,
  /(^|\s)@\S+/g,
  // Phone numbers: 7+ digits, allowing spaces, dots, dashes, slashes and brackets.
  /\+?\(?\d(?:[\s().\/-]*\d){6,}/g,
  // Street addresses: number + street word, street word + number, joined street names.
  new RegExp("\\b\\d{1,5}\\s*[a-z]?\\s+(?:[a-z.'-]+\\s+){0,3}(?:" + STREET_WORDS + ")\\b", "g"),
  new RegExp("\\b(?:" + STREET_WORDS + ")\\s+\\d{1,5}[a-z]?\\b", "g"),
  new RegExp("\\b[a-z]+(?:" + STREET_SUFFIX + ")\\s+\\d{1,5}\\s*[a-z]?\\b", "g"),
  new RegExp("\\b\\d{1,5}\\s*[a-z]?\\s+[a-z]+(?:" + STREET_SUFFIX + ")\\b", "g"),
  /\b(?:street address|house number|apartment|apt\.?\s*\d+)\b/g,
  // Postcode next to a street-like word, in either order.
  new RegExp("\\b" + POSTCODE + "\\s+(?:[a-z.'-]+\\s+){0,3}(?:" + STREET_WORDS + ")\\b", "g"),
  new RegExp("\\b(?:" + STREET_WORDS + ")\\s+" + POSTCODE + "\\b", "g"),
  // Postcode with a street name (4-digit-plus-2-letter postcode, 4 digits + 2 letters), either order.
  /\b[a-z][a-z'-]*\s+\d{4}\s?[a-z]{2}\b/g,
  /\b\d{4}\s?[a-z]{2}\s+[a-z][a-z'-]*/g,
  // 4-digit-plus-2-letter postcode anywhere.
  /\b\d{4}\s?[a-z]{2}\b/g
];

// Returns the cleaned query, or "" when nothing usable is left.
export function normalizeMissQuery(raw) {
  if (typeof raw !== "string") return "";
  let s = raw.slice(0, 500).toLowerCase().normalize("NFKC");
  s = s.replace(/[\u0000-\u001f\u007f]/g, " ");
  for (const re of STRIP) s = s.replace(re, " ");
  s = s.replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim();
  if (s.length > MISS_LIMITS.maxQueryChars) s = s.slice(0, MISS_LIMITS.maxQueryChars).trim();
  if (s.replace(/[^\p{L}\p{N}]/gu, "").length < MISS_LIMITS.minQueryChars) return "";
  return s;
}

const dayOf = (now) => new Date(now).toISOString().slice(0, 10);

// Logs one miss. Returns true only if a row was written or incremented. Never throws.
export async function logSearchMiss(env, rawQuery, source, now = Date.now()) {
  try {
    const db = env && env.DB;
    if (!db) return false;
    const query = normalizeMissQuery(rawQuery);
    if (!query) return false;
    const src = source === "agent" ? "agent" : "web";
    const day = dayOf(now);
    await db.prepare("DELETE FROM part_search_misses WHERE day < ?1").bind(dayOf(now - 365 * 86400000)).run();
    const r = await db.prepare(
      "INSERT INTO part_search_misses (day, query, source, count) " +
      "SELECT ?1, ?2, ?3, 1 WHERE EXISTS (SELECT 1 FROM part_search_misses WHERE day = ?1 AND query = ?2 AND source = ?3) " +
      "OR (SELECT COUNT(*) FROM part_search_misses WHERE day = ?1) < ?4 " +
      "ON CONFLICT(day, query, source) DO UPDATE SET count = count + 1"
    ).bind(day, query, src, MISS_LIMITS.maxDistinctPerDay).run();
    return !!(r && r.meta && Number(r.meta.changes) > 0);
  } catch (e) {
    return false;
  }
}

// Runs the log in the background when the platform allows it.
export function logSearchMissLater(context, rawQuery, source) {
  const p = logSearchMiss(context && context.env, rawQuery, source);
  if (context && typeof context.waitUntil === "function") {
    try { context.waitUntil(p); return Promise.resolve(false); } catch (e) {}
  }
  return p;
}
