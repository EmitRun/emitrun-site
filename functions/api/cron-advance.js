// Invoked every minute by the free emitrun-search-widener Cloudflare Worker Cron Trigger.
// Authenticated by CRON_SECRET (constant-time check). Advances widening searches and cancels abandoned drafts.
import { advanceSearches } from "../_shared/jobs.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
});

function eq(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function onRequestPost(context) {
  const env = context.env || {};
  if (!env.CRON_SECRET) return json({ ok: false }, 503);
  const given = context.request.headers.get("X-Cron-Secret") || "";
  if (!eq(given, env.CRON_SECRET)) return json({ ok: false }, 401);
  const res = await advanceSearches(env);
  return json({ ok: true, ...res });
}
