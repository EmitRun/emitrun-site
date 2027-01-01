import { consumeMagicLink, sessionCookie, SESSION_TTL_MS } from "../_shared/maker-auth.js";
import { page } from "../_shared/jobs.js";

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const token = url.searchParams.get("token") || "";
  const result = await consumeMagicLink(context.env || {}, token);
  if (!result) {
    return page("Sign-in link not valid", "<p>This sign-in link is not valid, has expired, or was already used. Request a new link from the maker dashboard.</p><p><a href=\"/maker\">Back to maker sign-in</a></p>", 400);
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: "/maker",
      "Set-Cookie": sessionCookie(result.session, Math.floor(SESSION_TTL_MS / 1000)),
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer"
    }
  });
}
