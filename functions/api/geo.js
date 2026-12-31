// Returns Cloudflare's approximate postal code and country for prefilling the buyer's postal field.
// Editable by the buyer; nothing is stored by this endpoint.
export async function onRequestGet(context) {
  const cf = (context.request && context.request.cf) || {};
  const postal = typeof cf.postalCode === "string" ? cf.postalCode.trim().slice(0, 20) : "";
  const country = typeof cf.country === "string" && /^[A-Z]{2}$/.test(cf.country) ? cf.country : "";
  const area = postal && country ? postal + " " + country : postal;
  return new Response(JSON.stringify({ ok: true, postal, country, area }), {
    status: 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
  });
}
