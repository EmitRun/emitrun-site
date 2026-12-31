// Zero-dependency Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID ES256) using Web Crypto.
// Works on Cloudflare Workers/Pages and Node 24+.
const enc = new TextEncoder();

export function b64uEncode(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < arr.length; i += 0x2000) s += String.fromCharCode(...arr.subarray(i, i + 0x2000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64uDecode(str) {
  const s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
  return Uint8Array.from(atob(s + pad), (c) => c.charCodeAt(0));
}

function concat(...arrays) {
  let len = 0;
  for (const a of arrays) len += a.length;
  const out = new Uint8Array(len);
  let off = 0;
  for (const a of arrays) { out.set(a, off); off += a.length; }
  return out;
}

async function hmacSha256(keyBytes, data) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, data));
}

// Parse VAPID_PRIVATE_KEY (JSON JWK string) and build Authorization: vapid t=..., k=...
export async function buildVapidAuth(endpoint, privateKeyJson, publicKeyB64u, subject = "mailto:hello@emitrun.com", now = Date.now()) {
  const origin = new URL(endpoint).origin;
  const jwk = typeof privateKeyJson === "string" ? JSON.parse(privateKeyJson) : privateKeyJson;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const header = b64uEncode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const exp = Math.floor(now / 1000) + 12 * 3600;
  const payload = b64uEncode(enc.encode(JSON.stringify({ aud: origin, exp, sub: subject })));
  const unsigned = header + "." + payload;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(unsigned)));
  const jwt = unsigned + "." + b64uEncode(sig);
  return "vapid t=" + jwt + ", k=" + publicKeyB64u;
}

// RFC 8291 aes128gcm payload encryption.
export async function encryptPushPayload(payloadText, p256dhB64u, authB64u) {
  const uaPublic = b64uDecode(p256dhB64u);
  const authSecret = b64uDecode(authB64u);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error("Invalid p256dh key");
  if (authSecret.length !== 16) throw new Error("Invalid auth secret");

  const asKeys = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", asKeys.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asKeys.privateKey, 256));

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concat(enc.encode("WebPush: info\0"), uaPublic, asPublic, new Uint8Array([1]));
  const ikm = await hmacSha256(prkKey, keyInfo);

  const prk = await hmacSha256(salt, ikm);
  const cek = (await hmacSha256(prk, concat(enc.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmacSha256(prk, concat(enc.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);

  const plaintext = concat(enc.encode(payloadText), new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, plaintext));

  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096, false);
  header[20] = asPublic.length; // 65
  return concat(header, asPublic, ciphertext);
}

export async function sendWebPush(sub, data, vapidPrivateJson, vapidPublicB64u) {
  const payload = typeof data === "string" ? data : JSON.stringify(data);
  const [body, auth] = await Promise.all([
    encryptPushPayload(payload, sub.p256dh, sub.auth),
    buildVapidAuth(sub.endpoint, vapidPrivateJson, vapidPublicB64u)
  ]);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      "Authorization": auth,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "TTL": "600",
      "Urgency": "high"
    },
    body,
    signal: AbortSignal.timeout(6000)
  });
  return { ok: res.ok, status: res.status, gone: res.status === 404 || res.status === 410 };
}
