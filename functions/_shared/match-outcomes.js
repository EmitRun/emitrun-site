// Anonymous match-quality counters for the weekly miss report.
// Stores only: day, kind, source, and a short cleaned label. No photos, audio, IP, email or free text beyond the label.
import { wantedLabel, labelAllowed } from "./wanted.js";

export const OUTCOME_KINDS = Object.freeze(["miss", "not_a_part", "unsafe", "clarify_asked", "clarify_chosen", "clarify_none"]);
export const OUTCOME_SOURCES = Object.freeze(["photo", "voice", "typed"]);

const CREATE = "CREATE TABLE IF NOT EXISTS match_outcomes (day TEXT NOT NULL, kind TEXT NOT NULL, source TEXT NOT NULL, label TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, kind, source, label))";

export async function logOutcome(env, kind, source, rawLabel, now = Date.now()) {
  try {
    const db = env && env.DB;
    if (!db || !OUTCOME_KINDS.includes(kind) || !OUTCOME_SOURCES.includes(source)) return false;
    let label = wantedLabel(String(rawLabel || ""));
    if (!label) label = kind;
    // Unsafe labels are stored as the safety category only, never the wording.
    if (kind === "unsafe") label = String(rawLabel || "unsafe").slice(0, 32).replace(/[^a-z_]/g, "") || "unsafe";
    else if (!labelAllowed(label) && kind !== "not_a_part") return false;
    const day = new Date(now).toISOString().slice(0, 10);
    await db.prepare(CREATE).run();
    const cutoff = new Date(now - 365 * 86400000).toISOString().slice(0, 10);
    await db.prepare("DELETE FROM match_outcomes WHERE day < ?1").bind(cutoff).run();
    await db.prepare(
      "INSERT INTO match_outcomes (day, kind, source, label, count) VALUES (?1, ?2, ?3, ?4, 1) " +
      "ON CONFLICT(day, kind, source, label) DO UPDATE SET count = count + 1"
    ).bind(day, kind, source, label).run();
    return true;
  } catch (e) {
    return false;
  }
}

export function logOutcomeLater(context, kind, source, label) {
  const p = logOutcome(context && context.env, kind, source, label);
  if (context && typeof context.waitUntil === "function") {
    try { context.waitUntil(p); return; } catch (e) {}
  }
  return p;
}

export async function readOutcomes(db, sinceDay) {
  await db.prepare(CREATE).run();
  const r = await db.prepare(
    "SELECT day, kind, source, label, count FROM match_outcomes WHERE day >= ?1 ORDER BY day DESC, kind, count DESC LIMIT 500"
  ).bind(sinceDay || "0000-00-00").all();
  return (r && r.results) || [];
}
