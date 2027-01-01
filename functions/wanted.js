// GET /wanted: public "Wanted parts" board. Shows aggregated part labels only (seen at least twice),
// never photos, user-typed text, emails or anything identifying.
import { loadWanted } from "./_shared/wanted.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function renderWanted(items) {
  const list = items.length
    ? '  <ol class="wanted-list">\n' + items.map((i) =>
        '    <li><span class="wanted-label">Wanted: ' + esc(i.label) + '</span> <span class="wanted-count">&mdash; ' + i.count + (i.count === 1 ? " request" : " requests") + "</span></li>"
      ).join("\n") + "\n  </ol>"
    : '  <div class="wanted-empty"><p><strong>No wanted parts yet.</strong></p><p>When several people look for the same part that we don\'t have yet, it shows up here. Try a photo of your broken part on the <a href="/#photoMatch">homepage</a>.</p></div>';
  return '<!doctype html>\n<html lang="en">\n<head>\n' +
'<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />\n' +
'<title>Wanted Parts: What People Are Looking For — EmitRun Local Manufacturing</title>\n' +
'<meta name="description" content="Wanted parts on EmitRun local manufacturing: the replacement parts people looked for but could not find yet, counted anonymously. Designers can help fill the list." />\n' +
'<meta property="og:title" content="Wanted Parts: What People Are Looking For — EmitRun Local Manufacturing" />\n' +
'<meta property="og:description" content="Wanted parts on EmitRun local manufacturing: the replacement parts people looked for but could not find yet, counted anonymously. Designers can help fill the list." />\n' +
'<meta property="og:url" content="https://emitrun.com/wanted" />\n' +
'<meta property="og:type" content="website" />\n' +
'<meta property="og:image" content="https://emitrun.com/og-preview.png?v=20261230-20" />\n' +
'<meta name="twitter:card" content="summary_large_image" />\n' +
'<meta name="twitter:title" content="Wanted Parts: What People Are Looking For — EmitRun Local Manufacturing" />\n' +
'<meta name="twitter:description" content="Wanted parts on EmitRun local manufacturing: the replacement parts people looked for but could not find yet, counted anonymously. Designers can help fill the list." />\n' +
'<meta name="twitter:image" content="https://emitrun.com/og-preview.png?v=20261230-20" />\n' +
'<link rel="canonical" href="https://emitrun.com/wanted" />\n<meta name="color-scheme" content="dark light" />\n' +
'<link rel="icon" href="/favicon.ico" sizes="any" />\n<link rel="stylesheet" href="/styles.css?v=20261230-24" />\n<link rel="stylesheet" href="/site-announcement.css?v=2" />\n' +
'<script src="/theme.js?v=20261230-23"><\/script>\n<style>\n' +
'.wanted-list{list-style:none;padding:0;margin:16px 0;display:grid;gap:8px}\n' +
'.wanted-list li{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;min-height:44px;padding:8px 14px;border:1px solid var(--line,#2a2f3d);border-radius:12px;overflow-wrap:anywhere}\n' +
'.wanted-label{font-weight:700}\n.wanted-count{opacity:.85}\n' +
'.wanted-empty{padding:16px;border:1px dashed var(--line,#2a2f3d);border-radius:12px;margin:16px 0}\n' +
'.wanted-designers{margin-top:24px;padding:14px;border-radius:12px;border:1px solid var(--line,#2a2f3d)}\n' +
'.wanted-designers .wanted-action{display:flex;width:fit-content;max-width:100%;align-items:center;min-height:44px;overflow-wrap:anywhere}\n' +
'</style>\n</head>\n<body>\n' +
'<a class="skip" href="#main">Skip to content</a>\n' +
'<aside class="site-announcement" aria-label="Announcement"><div class="site-announcement-message"><span class="site-announcement-new">New</span><span class="site-announcement-long">Use EmitRun inside Grok and Claude</span><span class="site-announcement-short">EmitRun in Grok &amp; Claude</span></div><div class="site-announcement-actions"><a href="/connect/grok">Add to Grok</a><a href="/connect/claude">Add to Claude</a></div></aside>\n' +
'<header class="header">\n  <a class="brand" href="/" aria-label="EmitRun home">\n    <img src="/logo-mark.png?v=20261230-20" alt="" width="32" height="32" class="brand-mark" />\n    <span>EmitRun</span>\n  </a>\n' +
'  <nav class="nav-links" aria-label="Primary">\n    <a href="/parts/">Parts</a>\n    <a href="/designers">For designers</a>\n    <a href="/agents">Agents</a>\n  </nav>\n' +
'  <div class="header-actions">\n    <button type="button" class="theme-toggle" data-theme-toggle aria-label="Switch to light mode" title="Switch to light mode"><span class="theme-icon" aria-hidden="true">&#9728;</span><span class="theme-label">Light</span></button>\n  </div>\n</header>\n\n' +
'<main id="main" class="legal wanted-page">\n  <h1>Wanted parts</h1>\n' +
'  <p>Parts people looked for with a photo or a search, but that we don\'t have yet. Each photo helps this list grow, and every confirmed match makes our photo matching better. Only anonymous counts are shown: no photos, no names, no contact details.</p>\n' +
list + '\n' +
'  <div class="wanted-designers">\n    <p>Designed one of these? Tell us, or learn more about making parts with EmitRun.</p><!--email_off--><a class="wanted-action" href="mailto:hello@emitrun.com">hello@emitrun.com</a><!--/email_off--><a class="wanted-action" href="/designers">EmitRun for designers</a>\n  </div>\n</main>\n\n' +
'<footer class="footer">\n  <div>\n    <strong>EmitRun</strong>\n    <p>Local, on-demand manufacturing network. Early access.</p>\n    <p class="footer-notice"><strong>Early-Stage Pilot Notice:</strong> EmitRun is an invite-only, unpaid early-access pilot. All estimates are illustrative and non-binding; no orders or payments are processed yet.</p>\n  </div>\n' +
'  <div class="footer-links">\n    <a href="/">Home</a>\n    <a href="/parts/">Parts</a>\n    <a href="/designers">For designers</a>\n    <a href="/terms">Pilot Terms</a>\n    <a href="/privacy">Privacy Notice</a>\n    <a href="/llms.txt">llms.txt</a>\n    <!--email_off--><a href="mailto:hello@emitrun.com">hello@emitrun.com</a><!--/email_off-->\n  </div>\n</footer>\n</body>\n</html>\n';
}

export async function onRequest({ request, env }) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const items = await loadWanted(env && env.DB);
  if (new URL(request.url).searchParams.get("format") === "json") {
    return new Response(JSON.stringify({ ok: true, wanted: items }), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" }
    });
  }
  return new Response(request.method === "HEAD" ? null : renderWanted(items), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" }
  });
}
