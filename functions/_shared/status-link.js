// Signed links for the buyer's live status screen. The token is an HMAC of the reference with JOB_LINK_SECRET,
// so knowing or guessing a reference alone does not open the status.
const enc = new TextEncoder();

async function hmacHex(secret, data) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  return Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export const isReference = (r) => typeof r === "string" && /^ER-(BUY|AGT)-[A-Z0-9]{8}$/.test(r);

export async function statusToken(env, id) {
  if (!env || !env.JOB_LINK_SECRET || !isReference(id)) return null;
  return hmacHex(env.JOB_LINK_SECRET, "status|" + id);
}

export async function checkStatusToken(env, id, token) {
  if (!isReference(id) || typeof token !== "string" || !/^[0-9a-f]{32}$/.test(token)) return false;
  const want = await statusToken(env, id);
  if (!want) return false;
  let d = 0;
  for (let i = 0; i < 32; i++) d |= want.charCodeAt(i) ^ token.charCodeAt(i);
  return d === 0;
}
