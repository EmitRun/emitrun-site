import { escapeHtml, page } from "../_shared/jobs.js";
import { loadFleet, makerFleetPublic } from "../_shared/printer-fleet.js";

export async function onRequestGet(context) {
  const env = context.env || {};
  const handle = String((context.params && context.params.handle) || "").toLowerCase();
  if (!/^maker-[a-z0-9]{4,12}$/.test(handle)) {
    return page("Maker not found", "<p>No public maker profile with that handle.</p>", 404);
  }
  if (!env.DB) return page("Maker not found", "<p>No public maker profile with that handle.</p>", 404);
  let row = null;
  try {
    row = await env.DB.prepare("SELECT maker_id, handle, country, coarse_region, status FROM maker_profiles WHERE handle = ?1 AND status = 'approved'").bind(handle).first();
  } catch (e) {
    row = null;
  }
  if (!row) return page("Maker not found", "<p>No public maker profile with that handle.</p>", 404);
  const fleet = await loadFleet(env.DB, row.maker_id);
  const cap = makerFleetPublic(fleet.printers);
  const summary = fleet.ready ? cap.capability_summary : "Printer capability will appear here in early access.";
  const html =
    "<p>Early access pilot. This page shows coarse capability only.</p>" +
    "<p><strong>Handle:</strong> " + escapeHtml(row.handle) +
    "<br><strong>Area:</strong> " + escapeHtml(row.coarse_region || "") +
    (row.country ? ", " + escapeHtml(row.country) : "") + "</p>" +
    "<p><strong>Capability:</strong> " + escapeHtml(summary) + "</p>" +
    "<p>Filament grams and live printer status are not shown.</p>";
  return page("Maker " + row.handle, html);
}
