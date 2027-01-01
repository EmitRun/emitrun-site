import { requestMagicLink, originOk } from "../../_shared/maker-auth.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

export async function onRequestPost(context) {
  if (!originOk(context.request) && context.request.headers.get("Origin")) {
    return json({ ok: false, error: "Invalid origin." }, 403);
  }
  let email = "";
  const type = context.request.headers.get("content-type") || "";
  if (/json/i.test(type)) {
    try { email = String((await context.request.json()).email || ""); } catch (e) { return json({ ok: false, error: "Invalid JSON." }, 400); }
  } else {
    const form = await context.request.formData();
    email = String(form.get("email") || "");
  }
  const result = await requestMagicLink(context.env || {}, context.request, email);
  return json({ ok: result.ok, error: result.error, message: result.ok ? "If that email belongs to a registered maker, a sign-in link is on its way. It expires in 15 minutes." : undefined }, result.status);
}
