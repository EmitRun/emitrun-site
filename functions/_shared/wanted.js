// Wanted-parts labels: short, normalized part names built from AI photo keywords or cleaned search words.
// Only aggregated labels are ever shown, and only after the same label was seen at least twice.
import { checkSafety } from "./safety.js";
import { normalizeMissQuery } from "./search-miss.js";

export const WANTED_LIMITS = Object.freeze({ minCount: 2, maxItems: 50, maxLabelChars: 48, maxWords: 5, maxDistinct: 2000 });

const GENERIC = new Set([
  "unsafe", "safe", "unknown", "object", "objects", "item", "items", "thing", "things", "part", "parts", "photo", "image",
  "picture", "broken", "plastic", "white", "black", "gray", "grey", "close", "closeup", "close-up", "background", "table",
  "hand", "none", "other", "small", "large", "piece", "product", "device"
]);

// Small banned-word list (English profanity, slurs and sexual terms). Matched on whole words.
const BANNED = /\b(?:fuck\w*|shit\w*|bitch\w*|cunt\w*|dick\w*|cock|cocks|pussy|porn\w*|sex|sexy|sexual|nude\w*|naked|xxx|boobs?|tits|penis|vagina|ass|asshole\w*|bastard\w*|slut\w*|whore\w*|nigg\w*|fag\w*|retard\w*|nazi\w*|hitler|rape\w*|kill|suicide|drugs?|cocaine|weed)\b/;

// Builds a short label: lowercase words, no contact details, at most 5 words / 48 chars, generic words dropped.
export function wantedLabel(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = normalizeMissQuery(raw.replace(/[,;:/|]+/g, " "));
  if (!cleaned) return "";
  const words = [];
  for (const w of cleaned.split(" ")) {
    if (!w || GENERIC.has(w) || words.includes(w)) continue;
    words.push(w);
    if (words.length >= WANTED_LIMITS.maxWords) break;
  }
  let label = words.join(" ");
  if (label.length > WANTED_LIMITS.maxLabelChars) label = label.slice(0, WANTED_LIMITS.maxLabelChars).replace(/\s+\S*$/, "").trim();
  if (label.replace(/[^\p{L}]/gu, "").length < 3) return "";
  return label;
}

// True when a label may be shown publicly.
export function labelAllowed(label) {
  if (typeof label !== "string" || !label) return false;
  if (BANNED.test(label)) return false;
  if (checkSafety(label)) return false;
  if (/\d{3,}/.test(label)) return false;
  return true;
}

// Logs one photo miss. Never throws.
export async function logPhotoMiss(env, keywords, now = Date.now()) {
  try {
    const db = env && env.DB;
    if (!db) return false;
    const label = wantedLabel(keywords);
    if (!label || !labelAllowed(label)) return false;
    const at = new Date(now).toISOString();
    const cutoff = new Date(now - 365 * 86400000).toISOString();
    await db.prepare("DELETE FROM photo_misses WHERE last_seen < ?1").bind(cutoff).run();
    const r = await db.prepare(
      "INSERT INTO photo_misses (label, count, first_seen, last_seen) " +
      "SELECT ?1, 1, ?2, ?2 WHERE EXISTS (SELECT 1 FROM photo_misses WHERE label = ?1) " +
      "OR (SELECT COUNT(*) FROM photo_misses) < ?3 " +
      "ON CONFLICT(label) DO UPDATE SET count = count + 1, last_seen = ?2"
    ).bind(label, at, WANTED_LIMITS.maxDistinct).run();
    return !!(r && r.meta && Number(r.meta.changes) > 0);
  } catch (e) {
    return false;
  }
}

export function logPhotoMissLater(context, keywords) {
  const p = logPhotoMiss(context && context.env, keywords);
  if (context && typeof context.waitUntil === "function") {
    try { context.waitUntil(p); return; } catch (e) {}
  }
  return p;
}

// Merges photo misses and text-search misses into the public list.
export function mergeWanted(photoRows, searchRows) {
  const totals = new Map();
  const add = (raw, n) => {
    const label = wantedLabel(raw);
    if (!label || !labelAllowed(label)) return;
    totals.set(label, (totals.get(label) || 0) + (Number(n) || 0));
  };
  for (const r of photoRows || []) add(r.label, r.count);
  for (const r of searchRows || []) add(r.query, r.count);
  return [...totals.entries()]
    .filter(([, n]) => n >= WANTED_LIMITS.minCount)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, WANTED_LIMITS.maxItems)
    .map(([label, count]) => ({ label, count }));
}

// Reads the board. Missing tables simply give an empty list. Two small reads.
export async function loadWanted(db) {
  if (!db) return [];
  let photo = [], search = [];
  try {
    const r = await db.prepare("SELECT label, count FROM photo_misses WHERE count >= 1 ORDER BY count DESC LIMIT 300").bind().all();
    photo = (r && r.results) || [];
  } catch (e) {}
  try {
    const r = await db.prepare("SELECT query, SUM(count) AS count FROM part_search_misses GROUP BY query ORDER BY count DESC LIMIT 300").bind().all();
    search = (r && r.results) || [];
  } catch (e) {}
  return mergeWanted(photo, search);
}
