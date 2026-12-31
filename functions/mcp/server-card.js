// PulseMCP and SEP-2127 server card at https://emitrun.com/mcp/server-card
const card = {
  "$schema": "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
  "name": "com.emitrun/emitrun",
  "title": "EmitRun",
  "description": "Find broken household parts, get price estimates, and request 3D prints from nearby makers.",
  "version": "1.0.0",
  "websiteUrl": "https://emitrun.com/connect",
  "remotes": [
    {
      "type": "streamable-http",
      "url": "https://emitrun.com/mcp",
      "supportedProtocolVersions": [
        "2025-11-25",
        "2025-06-18",
        "2025-03-26",
        "2024-11-05"
      ]
    }
  ],
  "icons": [
    {
      "src": "https://emitrun.com/assets/emitrun-icon.png",
      "mimeType": "image/png",
      "sizes": [
        "512x512"
      ]
    },
    {
      "src": "https://emitrun.com/assets/emitrun-icon.svg",
      "mimeType": "image/svg+xml",
      "sizes": [
        "any"
      ]
    }
  ],
  "repository": {
    "url": "https://github.com/EmitRun/emitrun-site",
    "source": "github",
    "id": "1515647420"
  }
};

const headers = {
  "Content-Type": "application/mcp-server-card+json; charset=utf-8",
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public, max-age=300",
  "X-Content-Type-Options": "nosniff",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy": "default-src 'none'"
};

export function onRequest({ request }) {
  if (request.method !== "GET" && request.method !== "HEAD" && request.method !== "OPTIONS") {
    return new Response("Method not allowed", { status: 405, headers: { ...headers, Allow: "GET, HEAD, OPTIONS" } });
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS" } });
  return new Response(request.method === "HEAD" ? null : JSON.stringify(card), { status: 200, headers });
}
