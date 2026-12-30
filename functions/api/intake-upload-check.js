import { turnstileConfig } from "../_shared/turnstile.js";

// Public browser configuration only. Never returns the secret key.
export async function onRequest({ request, env }) {
  if (request.method !== "GET") {
    return new Response(null, { status: 405, headers: { Allow: "GET", "Strict-Transport-Security": "max-age=31536000; includeSubDomains", "Permissions-Policy": "camera=(), microphone=(), geolocation=()" } });
  }
  const cfg = turnstileConfig(env);
  const body = {
    required: Boolean(env.FILES) && cfg.required,
    siteKey: env.FILES && cfg.required ? cfg.siteKey : null
  };
  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Content-Security-Policy": "default-src 'none'"
    }
  });
}
