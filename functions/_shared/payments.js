// Claimed-job price details. During the invite-only pilot nothing is charged yet.
// At launch, EmitRun takes a platform fee and pays the rest to the maker.
// Any payment handle a maker records is shown only to the buyer of that job.
import { priceEstimate } from "./estimate.js";
import { requestNeeds } from "./printers.js";

export const PAYMENT_METHODS = Object.freeze([
  ["cash", "Cash"],
  ["venmo", "Venmo"],
  ["zelle", "Zelle"],
  ["cashapp", "Cash App"],
  ["paypal", "PayPal"],
  ["other", "Other"]
]);
const METHOD_IDS = new Set(PAYMENT_METHODS.map((m) => m[0]));

const CREATE = "CREATE TABLE IF NOT EXISTS job_payments (" +
  "request_id TEXT PRIMARY KEY, maker_id TEXT NOT NULL, price_cents INTEGER NOT NULL, currency TEXT NOT NULL, " +
  "methods TEXT NOT NULL, handle TEXT NOT NULL, updated_at TEXT NOT NULL)";

export function defaultPriceUsd(payload) {
  const p = payload || {};
  const needs = requestNeeds(p);
  const est = priceEstimate({ slug: p.chosen_part, size: needs.size, meshGrams: needs.meshGrams, material: needs.material, quantity: p.quantity });
  return Math.round(((est.low + est.high) / 2) * 100) / 100;
}

export function cleanPrice(raw) {
  const s = String(raw == null ? "" : raw).trim().replace(",", ".").replace(/^\$/, "");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  if (!(n >= 0) || n > 10000) return null;
  return Math.round(n * 100);
}

export function cleanMethods(raw) {
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return Array.from(new Set(list.map((x) => String(x).toLowerCase()).filter((x) => METHOD_IDS.has(x))));
}

export function cleanHandle(raw) {
  return String(raw == null ? "" : raw).replace(/[\r\n\t]+/g, " ").replace(/[<>]/g, "").trim().slice(0, 80);
}

export function methodLabels(ids) {
  return (ids || []).map((id) => (PAYMENT_METHODS.find((m) => m[0] === id) || [id, id])[1]);
}

export function formatPrice(cents, currency = "USD") {
  const n = (Number(cents) / 100).toFixed(2);
  return (currency === "USD" ? "$" : currency + " ") + n;
}

async function ensure(db) {
  await db.prepare(CREATE).bind().run();
}

export async function savePayment(db, requestId, makerId, input) {
  const cents = cleanPrice(input.price);
  const methods = cleanMethods(input.methods);
  const handle = cleanHandle(input.handle);
  if (cents == null) return { ok: false, error: "Enter a price in dollars, for example 12.50." };
  if (!methods.length) return { ok: false, error: "Choose at least one way the buyer can pay you." };
  await ensure(db);
  await db.prepare(
    "INSERT INTO job_payments (request_id, maker_id, price_cents, currency, methods, handle, updated_at) VALUES (?1, ?2, ?3, 'USD', ?4, ?5, ?6) " +
    "ON CONFLICT(request_id) DO UPDATE SET price_cents = ?3, methods = ?4, handle = ?5, updated_at = ?6 WHERE job_payments.maker_id = ?2"
  ).bind(requestId, makerId, cents, JSON.stringify(methods), handle, new Date().toISOString()).run();
  return { ok: true };
}

export async function loadPayment(db, requestId) {
  try {
    const row = await db.prepare("SELECT maker_id, price_cents, currency, methods, handle FROM job_payments WHERE request_id = ?1").bind(requestId).first();
    if (!row) return null;
    let methods = [];
    try { methods = JSON.parse(row.methods); } catch (e) {}
    return { maker_id: row.maker_id, price_cents: row.price_cents, currency: row.currency || "USD", methods, handle: row.handle || "" };
  } catch (e) {
    return null;
  }
}

export function paymentLines(pay, { includeHandle = true } = {}) {
  if (!pay) return [];
  const lines = ["Final price: " + formatPrice(pay.price_cents, pay.currency) + ". The buyer sees the full price upfront."];
  const labels = methodLabels(pay.methods);
  if (labels.length) lines.push("Payment methods: " + labels.join(", ") + ".");
  if (includeHandle && pay.handle) lines.push("Payment details from the maker: " + pay.handle);
  lines.push("EmitRun takes a percentage platform fee; the rest goes to the maker. Card via Stripe, Apple Pay, Google Pay and PayPal open at launch. During the invite-only pilot nothing is charged yet.");
  return lines;
}
