// Anonymous phrase-to-term log. Uses snap_match_events when 0020 is applied.
// Extra columns from 0022 are optional. Never apply migrations from this module.
import { bestPartTerm, detectLanguage } from "./part-terms.js";

function clean(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

export async function logPhraseTermMatch(env, { phrase, source, snapId } = {}) {
  const text = clean(phrase, 200);
  const hit = bestPartTerm(text);
  if (!hit || !env || !env.DB) return { stored: false, reason: hit ? "no_db" : "no_match" };
  const id = clean(snapId, 40) || ("t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  const now = new Date().toISOString();
  const language = detectLanguage(text);
  const options = [{ id: hit.id, rank: 1, confidence: hit.confidence, language, source: clean(source, 40) }];
  try {
    await env.DB.prepare(
      `INSERT INTO snap_match_events (snap_id, identified_type, confidence, options_json, chosen, dwell_ms, outcome, help_improve, crop_key, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6, 0, NULL, ?7, ?7)
       ON CONFLICT(snap_id) DO UPDATE SET
         identified_type = COALESCE(?2, identified_type),
         confidence = COALESCE(?3, confidence),
         options_json = COALESCE(?4, options_json),
         outcome = COALESCE(?6, outcome),
         updated_at = ?7`
    ).bind(id, hit.id, hit.confidence, JSON.stringify(options), hit.canonical, "phrase_term", now).run();
  } catch (e) {
    return { stored: false, reason: "not_migrated", term_id: hit.id };
  }
  try {
    await env.DB.prepare(
      `UPDATE snap_match_events SET phrase = ?2, term_id = ?3, language = ?4, term_confidence = ?5, updated_at = ?6 WHERE snap_id = ?1`
    ).bind(id, text, hit.id, language, hit.confidence, now).run();
  } catch (e) {
    // 0022 not applied. 0020 columns already stored the term id in identified_type.
  }
  return { stored: true, snap_id: id, term_id: hit.id, language };
}

export function logPhraseTermMatchLater(context, payload) {
  const task = logPhraseTermMatch(context && context.env, payload).catch(() => {});
  if (context && typeof context.waitUntil === "function") context.waitUntil(task);
  return task;
}
