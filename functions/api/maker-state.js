// Maker online switch and Web Push subscription management (authenticated by signed maker token).
import { verifyMakerToken, setMakerOnline, getMakerPresence } from "../_shared/jobs.js";
import { makerFromSession } from "../_shared/maker-auth.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
});

export async function onRequest(context) {
  const env = context.env || {};
  if (!env.DB || !env.JOB_LINK_SECRET) return json({ ok: false, error: "Not available." }, 503);

  if (context.request.method === "GET") {
    const url = new URL(context.request.url);
    const v = (await verifyMakerToken(env.JOB_LINK_SECRET, url.searchParams.get("t") || "")) || await makerFromSession(env, context.request);
    if (!v) return json({ ok: false, error: "Invalid link." }, 401);
    const p = await getMakerPresence(env.DB, v.makerId);
    const subs = await env.DB.prepare("SELECT COUNT(*) AS n FROM maker_push_subs WHERE maker_id = ?1").bind(v.makerId).first().catch(() => ({ n: 0 }));
    return json({ ok: true, maker_id: v.makerId, online: p.online, online_until: p.onlineUntil, push_enabled: Number(subs && subs.n) > 0, vapid_public_key: env.VAPID_PUBLIC_KEY || null });
  }

  if (context.request.method !== "POST") return json({ ok: false, error: "Use GET or POST." }, 405);
  let body;
  try { body = await context.request.json(); } catch (e) { return json({ ok: false, error: "Invalid JSON." }, 400); }
  const v = (await verifyMakerToken(env.JOB_LINK_SECRET, body && body.t)) || await makerFromSession(env, context.request);
  if (!v) return json({ ok: false, error: "Invalid link." }, 401);

  const maker = await env.DB.prepare("SELECT id FROM submissions WHERE id = ?1 AND role = 'maker'").bind(v.makerId).first().catch(() => null);
  if (!maker) return json({ ok: false, error: "Maker not found." }, 404);

  if (body.action === "online") {
    const on = Boolean(body.online);
    const until = await setMakerOnline(env.DB, v.makerId, on);
    return json({ ok: true, online: on, online_until: until });
  }

  if (body.action === "subscribe") {
    const sub = body.subscription || {};
    const ep = typeof sub.endpoint === "string" ? sub.endpoint.trim() : "";
    const p256dh = sub.keys && typeof sub.keys.p256dh === "string" ? sub.keys.p256dh.trim() : "";
    const auth = sub.keys && typeof sub.keys.auth === "string" ? sub.keys.auth.trim() : "";
    if (!ep.startsWith("https://") || ep.length > 2000 || !p256dh || p256dh.length > 200 || !auth || auth.length > 100) {
      return json({ ok: false, error: "Invalid push subscription." }, 400);
    }
    await env.DB.prepare(
      "INSERT INTO maker_push_subs (maker_id, endpoint, p256dh, auth, created_at) VALUES (?1, ?2, ?3, ?4, ?5) " +
      "ON CONFLICT(endpoint) DO UPDATE SET maker_id = ?1, p256dh = ?3, auth = ?4, created_at = ?5"
    ).bind(v.makerId, ep, p256dh, auth, new Date().toISOString()).run();
    return json({ ok: true, push_enabled: true });
  }

  if (body.action === "unsubscribe") {
    const ep = typeof body.endpoint === "string" ? body.endpoint.trim() : "";
    if (ep) await env.DB.prepare("DELETE FROM maker_push_subs WHERE maker_id = ?1 AND endpoint = ?2").bind(v.makerId, ep).run();
    else await env.DB.prepare("DELETE FROM maker_push_subs WHERE maker_id = ?1").bind(v.makerId).run();
    return json({ ok: true, push_enabled: false });
  }

  return json({ ok: false, error: "Unknown action." }, 400);
}
