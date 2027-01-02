// Best-effort request emails through Resend's free tier. Never affects the saved request.
export const MAIL_LIMITS = Object.freeze({ daily: 90, monthly: 2900, confirmationDaily: 70 });

const EMAIL = /^[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;

import { makerPageUrl } from "./jobs.js";

export function isEmail(v) {
  if (typeof v !== "string") return false;
  const email = v.trim();
  return email.length <= 254 && email.split("@")[0].length <= 64 && EMAIL.test(email);
}

const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[c]);

const line = (v) => String(Array.isArray(v) ? v.join(", ") : v).replace(/[\r\n\t]+/g, " ");

async function reserve(db, confirmation) {
  const day = new Date().toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  const daily = confirmation ? MAIL_LIMITS.confirmationDaily : MAIL_LIMITS.daily;
  try {
    // One atomic statement; the triggers update the monthly counter in the same transaction.
    const row = await db.prepare(
      "INSERT INTO mail_daily (day, month, attempts) " +
      "SELECT ?1, ?2, 1 WHERE ?3 > 0 AND COALESCE((SELECT attempts FROM mail_monthly WHERE month = ?2), 0) < ?4 " +
      "ON CONFLICT(day) DO UPDATE SET attempts = attempts + 1 " +
      "WHERE attempts < ?3 AND COALESCE((SELECT attempts FROM mail_monthly WHERE month = ?2), 0) < ?4 " +
      "RETURNING attempts"
    ).bind(day, month, daily, MAIL_LIMITS.monthly).first();
    return Boolean(row && Number(row.attempts) > 0);
  } catch (e) {
    return false; // missing table or D1 error: fail closed
  }
}

export async function sendMail(env, confirmation, message) {
  try {
    await sendMailNow(env, confirmation, message);
  } catch (e) {
    // The request is already saved. Do not log personal data or retry and risk duplicates.
  }
}

// Same quota as sendMail, but reports whether Resend accepted the message.
// Magic-link login fails closed when this returns false.
export async function sendMailNow(env, confirmation, message) {
  try {
    if (!env || !env.RESEND_API_KEY || !env.DB) return false;
    if (!(await reserve(env.DB, confirmation))) return false;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + env.RESEND_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: env.MAIL_FROM || "EmitRun <hello@emitrun.com>",
        reply_to: env.MAIL_REPLY_TO || "hello@emitrun.com",
        ...message
      }),
      signal: AbortSignal.timeout(5000)
    });
    return Boolean(res && res.ok);
  } catch (e) {
    return false;
  }
}

async function notify(env, { id, role, createdAt, payload, area, contact }) {
  const p = payload || {};
  const lines = [
    "Reference: " + id,
    "Role: " + role,
    "Created (UTC): " + new Date(createdAt).toISOString()
  ];
  const fields = role === "maker"
    ? [["categories", "Machine categories"], ["models", "Machines"], ["materials", "Materials"],
       ["hourly_rate", "Hourly rate"], ["local_pickup", "Pickup"], ["turnaround", "Turnaround"]]
    : [["project", "Part"], ["part_number", "Part number"], ["model_number", "Model number"],
       ["quantity", "Quantity"], ["model_url", "Model link"], ["model_license", "Model license"],
       ["design_license", "Design licence"], ["needs_designer_permission", "Needs designer permission"],
       ["permission_claimed", "Permission claimed"], ["permission_note", "Permission note"],
       ["designer_ask_url", "Designer page"],
       ["measurements_mm", "Measurements (mm)"], ["photo_description", "Photo description"], ["needed_by", "Needed by"],
       ["process", "Process"], ["timeline", "Timeline"],
       ["fulfillment", "Fulfilment"], ["buyer_type", "Buyer type"], ["file_details", "File details"]];
  for (const [key, label] of fields) {
    if (p[key] !== undefined && p[key] !== null && p[key] !== "") lines.push(label + ": " + line(p[key]));
  }
  lines.push("Area: " + line(area || ""));
  if (p.file) {
    lines.push("File: " + line(p.file.name) + "; size: " + p.file.size_bytes + " bytes; format: " +
      line(p.file.format) + "; stored: " + (p.file.stored === "r2" ? "yes" : "no"));
  }
  if (p.photo) {
    lines.push("Photo: " + line(p.photo.name) + "; size: " + p.photo.size_bytes + " bytes; format: " +
      line(p.photo.type) + "; stored: no");
  }
  lines.push("Contact: " + (contact ? line(contact) : "none provided"));

  await sendMail(env, false, {
    to: [env.ALERT_TO || "hello@emitrun.com"],
    subject: "New EmitRun request " + id + " (" + role + ")",
    text: lines.join("\n")
  });

  if (!isEmail(contact)) return;
  const mUrl = role === "maker" ? await makerPageUrl(env, id) : null;
  const paragraphs = [
    "We received your EmitRun request. Your reference is " + id + ".",
    "A person will review your request, and we reply from hello@emitrun.com.",
    "EmitRun is an Early access pilot. Nothing has been ordered and you have not been charged.",
    "If you did not submit this request, you can ignore this email."
  ];
  if (mUrl) paragraphs.splice(1, 0, "Open your personal Maker page to turn on instant phone pop-ups and switch online when your printer is free: " + mUrl);
  await sendMail(env, true, {
    to: [contact.trim()],
    subject: "We got your EmitRun request " + id,
    text: paragraphs.join("\n\n") + "\n\nPilot terms: https://emitrun.com/terms\n\nEmitRun",
    html: (role === "buyer" ? "<h2>Request received</h2><p>We are asking nearby makers. You do not need to do anything else.</p>" : "") +
      paragraphs.map((t) => "<p>" + escapeHtml(t) + "</p>").join("") +
      (mUrl ? '<p><a href="' + escapeHtml(mUrl) + '">Open your Maker page</a></p>' : "") +
      '<p><a href="https://emitrun.com/terms">https://emitrun.com/terms</a></p><p>EmitRun</p>'
  });
}

export function notifyLater(context, entry) {
  try {
    const env = context && context.env;
    if (!env || !env.RESEND_API_KEY) return;
    const task = notify(env, entry).catch(() => {});
    if (typeof context.waitUntil === "function") context.waitUntil(task);
  } catch (e) {
    // Never throw into the request path.
  }
}
