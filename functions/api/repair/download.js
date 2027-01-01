import { jsonResponse, preflight } from "../../_shared/agent.js";
import { repairIndex } from "../../_shared/repair-index.js";

function csvEscape(v) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function toCsv(index) {
  const rows = [["id", "brand", "model", "category", "name", "part_type", "part_numbers", "safety_class", "route", "oem_sells", "oem_price", "oem_currency", "oem_url", "printable_url", "licence", "commercial_ok", "material_hint", "file_material_hint", "source_url"]];
  const products = Object.fromEntries(index.products.map((p) => [p.id, p]));
  for (const part of index.parts) {
    const prod = products[part.product_id] || {};
    const file = (part.printable_files && part.printable_files[0]) || {};
    rows.push([part.id, prod.brand, prod.model, prod.category, part.name, part.part_type, (part.part_numbers || []).join(" "), part.safety_class, part.route, part.availability.oem_sells, part.availability.oem_price, part.availability.oem_currency, part.availability.oem_url, file.url || "", file.licence || "", file.commercial_ok == null ? "" : file.commercial_ok, part.material_hint || "", file.file_material_hint || "", part.sources[0] && part.sources[0].url]);
  }
  return rows.map((r) => r.map(csvEscape).join(",")).join("\n") + "\n";
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse({ ok: false, error: "Use GET." }, 405, { Allow: "GET, HEAD, OPTIONS" });
  }
  const format = (new URL(request.url).searchParams.get("format") || "json").toLowerCase();
  const index = repairIndex();
  if (format === "csv") {
    return new Response(toCsv(index), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": "attachment; filename=emitrun-repair-index.csv",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store"
      }
    });
  }
  return jsonResponse(index);
}
