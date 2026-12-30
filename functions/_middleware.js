// Counts page visits that came from an AI assistant (referrer host or utm_source only).
// Aggregate daily counts only: no cookies, no personal data, no raw IP addresses.
import { aiReferralSource, countAiReferral } from "./_shared/agent.js";

function isPage(pathname) {
  if (pathname.startsWith("/api/") || pathname.startsWith("/vendor/")) return false;
  return !/\.[a-z0-9]+$/i.test(pathname) || /\.html$/i.test(pathname);
}

export async function onRequest(context) {
  const { request } = context;
  const response = await context.next();
  try {
    if (request.method === "GET" && response.status === 200 && /text\/html/i.test(response.headers.get("content-type") || "")) {
      const url = new URL(request.url);
      if (isPage(url.pathname)) {
        const source = aiReferralSource(request.url, request.headers.get("referer"));
        if (source) {
          const p = countAiReferral(context.env, source);
          if (typeof context.waitUntil === "function") context.waitUntil(p); else await p;
        }
      }
    }
  } catch (e) {}
  return response;
}
