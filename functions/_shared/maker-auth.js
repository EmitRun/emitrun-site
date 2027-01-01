// Passwordless maker login. Tokens are stored hashed. Fail closed without email.
import { isEmail, sendMailNow } from "./notify.js";
import { sha256Hex, randomToken, clientIp, hmacHex } from "./hash.js";

export const MAGIC_TTL_MS = 15 * 60 * 1000;
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const COOKIE = "er_maker";

async function emailHash(env, email) {
  const secret = env.JOB_LINK_SECRET || env.ADMIN_TOKEN || "emitrun-email-hash";
  return hmacHex(secret, "email|" + String(email).trim().toLowerCase());
}

async function rateOk(db, bucket, limit, now) {
  const windowStart = new Date(now - 60 * 60 * 1000).toISOString();
  try {
    const row = await db.prepare("SELECT attempts, window_start FROM maker_login_rate WHERE bucket = ?1").bind(bucket).first();
    if (!row || row.window_start < windowStart) {
      await db.prepare(
        "INSERT INTO maker_login_rate (bucket, attempts, window_start) VALUES (?1, 1, ?2) ON CONFLICT(bucket) DO UPDATE SET attempts = 1, window_start = ?2"
      ).bind(bucket, new Date(now).toISOString()).run();
      return true;
    }
    if (Number(row.attempts) >= limit) return false;
    await db.prepare("UPDATE maker_login_rate SET attempts = attempts + 1 WHERE bucket = ?1").bind(bucket).run();
    return true;
  } catch (e) {
    return false;
  }
}

export function readSessionCookie(request) {
  const raw = request.headers.get("Cookie") || "";
  const m = /(?:^|;\s*)er_maker=([^;]+)/.exec(raw);
  return m ? decodeURIComponent(m[1]) : "";
}

export function sessionCookie(token, maxAgeSec) {
  return COOKIE + "=" + encodeURIComponent(token) + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + maxAgeSec;
}

export function clearSessionCookie() {
  return COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}

export async function makerFromSession(env, request, now = Date.now()) {
  if (!env || !env.DB) return null;
  const token = readSessionCookie(request);
  if (!token) return null;
  try {
    const hash = await sha256Hex(token);
    const row = await env.DB.prepare("SELECT maker_id, expires_at FROM maker_sessions WHERE session_hash = ?1").bind(hash).first();
    if (!row || Date.parse(row.expires_at) <= now) return null;
    return { makerId: row.maker_id };
  } catch (e) {
    return null;
  }
}

export async function requestMagicLink(env, request, email, now = Date.now()) {
  if (!env || !env.DB) return { ok: false, status: 503, error: "Maker login is not available." };
  if (!env.RESEND_API_KEY) {
    return { ok: false, status: 503, error: "Maker login needs RESEND_API_KEY (and MAIL_FROM) so a sign-in email can be sent. Nothing was sent." };
  }
  if (!isEmail(email)) return { ok: false, status: 400, error: "Enter the email address you used when you registered as a maker." };
  const ip = clientIp(request);
  const ipKey = "ip|" + (await sha256Hex(ip));
  const mailKey = "em|" + (await sha256Hex(email.trim().toLowerCase()));
  if (!(await rateOk(env.DB, ipKey, 8, now)) || !(await rateOk(env.DB, mailKey, 5, now))) {
    return { ok: false, status: 429, error: "Too many sign-in emails. Try again later." };
  }
  const hash = await emailHash(env, email);
  let maker = null;
  try {
    maker = await env.DB.prepare(
      "SELECT s.id, s.contact FROM submissions s WHERE s.role = 'maker' AND lower(s.contact) = ?1 LIMIT 1"
    ).bind(email.trim().toLowerCase()).first();
  } catch (e) {
    return { ok: false, status: 503, error: "Maker login is not available." };
  }
  // Always look successful to the browser when the email is well formed, but only send for a real maker.
  if (!maker) return { ok: true, status: 200, sent: false };
  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  const expires = new Date(now + MAGIC_TTL_MS).toISOString();
  try {
    await env.DB.prepare(
      "INSERT INTO maker_magic_links (token_hash, maker_id, email_hash, expires_at, used_at, created_at) VALUES (?1, ?2, ?3, ?4, NULL, ?5)"
    ).bind(tokenHash, maker.id, hash, expires, new Date(now).toISOString()).run();
  } catch (e) {
    return { ok: false, status: 503, error: "Maker login is not available until the fulfilment migration is applied." };
  }
  const origin = new URL(request.url).origin;
  const link = origin + "/maker/login?token=" + encodeURIComponent(token);
  const sent = await sendMailNow(env, true, {
    to: [email.trim()],
    subject: "Your EmitRun maker sign-in link",
    text: "Open this link to sign in to your EmitRun maker dashboard. It expires in 15 minutes and can be used once.\n\n" + link + "\n\nIf you did not ask for this, ignore this email.\n\nEmitRun",
    html: "<p>Open this link to sign in to your EmitRun maker dashboard. It expires in 15 minutes and can be used once.</p><p><a href=\"" + link + "\">Sign in to EmitRun</a></p><p>If you did not ask for this, ignore this email.</p><p>EmitRun</p>"
  });
  if (!sent) return { ok: false, status: 503, error: "The sign-in email could not be sent. Try again later." };
  return { ok: true, status: 200, sent: true };
}

export async function consumeMagicLink(env, token, now = Date.now()) {
  if (!env || !env.DB || typeof token !== "string" || token.length < 20 || token.length > 200) return null;
  const tokenHash = await sha256Hex(token);
  let row;
  try {
    row = await env.DB.prepare(
      "SELECT maker_id, expires_at, used_at FROM maker_magic_links WHERE token_hash = ?1"
    ).bind(tokenHash).first();
  } catch (e) { return null; }
  if (!row || row.used_at || Date.parse(row.expires_at) <= now) return null;
  const used = await env.DB.prepare(
    "UPDATE maker_magic_links SET used_at = ?2 WHERE token_hash = ?1 AND used_at IS NULL"
  ).bind(tokenHash, new Date(now).toISOString()).run();
  if (Number(used.meta && used.meta.changes) !== 1) return null;
  const session = randomToken(32);
  const sessionHash = await sha256Hex(session);
  await env.DB.prepare(
    "INSERT INTO maker_sessions (session_hash, maker_id, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)"
  ).bind(sessionHash, row.maker_id, new Date(now + SESSION_TTL_MS).toISOString(), new Date(now).toISOString()).run();
  return { makerId: row.maker_id, session };
}

export async function destroySession(env, request) {
  const token = readSessionCookie(request);
  if (!token || !env.DB) return;
  try {
    await env.DB.prepare("DELETE FROM maker_sessions WHERE session_hash = ?1").bind(await sha256Hex(token)).run();
  } catch (e) {}
}

export function originOk(request) {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  if (origin) return origin === url.origin;
  const referer = request.headers.get("Referer");
  if (!referer) return request.method === "GET";
  try { return new URL(referer).origin === url.origin; } catch (e) { return false; }
}
