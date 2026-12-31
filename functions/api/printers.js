import { PRINTERS, printerCard } from "../_shared/printers.js";

export const PRINTER_SEARCH_SCHEMA = {
  type: "object",
  properties: {
    q: { type: "string", description: "Brand, model, material or multi-colour unit. Leave empty to list all printers." },
    process: { type: "string", enum: ["fdm", "resin"], description: "Optional printing process." }
  }
};

export function searchPrinters(q = "", process = "") {
  const terms = q.toLowerCase().slice(0, 200).trim().split(/\s+/).filter(Boolean);
  const kind = process.toLowerCase();
  const printers = PRINTERS.map((p) => {
    const c = printerCard(p);
    return {
      ...c,
      process: p.kind === "resin" ? "Resin" : "FDM",
      enclosure: c.enclosed ? "Enclosed" : Object.hasOwn(p, "enclosed") && p.enclosed === false ? "Open frame" : "Not recorded",
      url: "https://emitrun.com/printers#" + p.id
    };
  }).filter((p) => {
    const text = [p.id, p.label, p.process, p.materials.join(" "), p.multicolor || "", p.enclosure].join(" ").toLowerCase();
    return (!kind || p.kind === kind) && terms.every((t) => text.includes(t));
  });
  return { count: printers.length, url: "https://emitrun.com/printers", printers };
}

export function onRequest({ request }) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "public, max-age=300",
    "X-Content-Type-Options": "nosniff"
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(JSON.stringify({ error: "Use GET." }), { status: 405, headers: { ...headers, Allow: "GET, HEAD" } });
  }
  const url = new URL(request.url);
  return new Response(request.method === "HEAD" ? null : JSON.stringify(searchPrinters(url.searchParams.get("q") || "", url.searchParams.get("process") || "")), { headers });
}
