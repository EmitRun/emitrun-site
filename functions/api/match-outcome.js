// POST /api/match-outcome: records what happened after the one clarifying question.
// Body: kind=clarify_chosen|clarify_none, source=photo|voice|typed, label=short part label.
import { logOutcome, OUTCOME_SOURCES } from "../_shared/match-outcomes.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
});

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return json({ ok: false }, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false }, 403);
  let form;
  try { form = await request.formData(); } catch (e) { return json({ ok: false }, 400); }
  const kind = String(form.get("kind") || "");
  const source = String(form.get("source") || "");
  const label = String(form.get("label") || "").slice(0, 80);
  if (!["clarify_chosen", "clarify_none"].includes(kind) || !OUTCOME_SOURCES.includes(source)) return json({ ok: false }, 400);
  await logOutcome(env, kind, source, label);
  return json({ ok: true });
}
