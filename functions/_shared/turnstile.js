// Cloudflare Turnstile verification for file uploads.
// Until the free widget keys are configured, the mandatory per-visitor daily limit still applies.
// Once any key is configured, every stored upload must pass verification.
export function turnstileConfig(env) {
  const siteKey = typeof env.TURNSTILE_SITE_KEY === "string" ? env.TURNSTILE_SITE_KEY.trim() : "";
  const secret = typeof env.TURNSTILE_SECRET_KEY === "string" ? env.TURNSTILE_SECRET_KEY.trim() : "";
  return { required: Boolean(siteKey || secret), siteKey, secret };
}

export async function verifyUploadTurnstile(env, request, token) {
  const cfg = turnstileConfig(env);
  if (!cfg.required) return true;
  if (!cfg.siteKey || !cfg.secret) return false;
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const form = new URLSearchParams();
    form.set("secret", cfg.secret);
    form.set("response", token);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return false;
    const result = await res.json();
    return Boolean(result && result.success === true &&
      result.action === "intake_upload" &&
      result.hostname === new URL(request.url).hostname);
  } catch (e) {
    return false;
  }
}
