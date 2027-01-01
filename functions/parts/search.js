// No-JS parts search: GET /parts/search?q=... renders a simple results page.
// Searches with no match are counted anonymously (cleaned search words only).
import { PARTS, PILOT_NOTE, searchParts } from "../_shared/parts-catalog.js";
import { logSearchMissLater } from "../_shared/search-miss.js";
import { checkSafety } from "../_shared/safety.js";
import { notAPart, clarifyingQuestion, NOT_PART_MESSAGE } from "../_shared/match-quality.js";
import { logOutcomeLater } from "../_shared/match-outcomes.js";
import { PARTS as ALL_PARTS } from "../_shared/parts-catalog.js";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const NO_MATCH_TEXT = "We don't have this part page yet — tell us what you need";

function page(q, matches, extra) {
  extra = extra || {};
  const shown = q.slice(0, 80);
  const title = "Part Search Results — EmitRun Local Manufacturing";
  const description = "Search EmitRun local manufacturing part pages for a broken or missing small part. Send a photo or model number, no 3D file needed.";
  let body;
  if (!q.trim()) {
    body = `<p>Type a part, brand or model name to search, for example &ldquo;Bosch dishwasher rack wheel&rdquo;.</p>
  <p><a href="/parts/">See all parts</a></p>`;
  } else if (extra.unsafe) {
    body = `<div class="legal-banner" role="note">
    <strong>${esc(extra.unsafe.title || "We can't make this one safely")}.</strong> ${esc(extra.unsafe.reason || "")} ${esc(extra.unsafe.suggestion || "")}
  </div>
  <p><a href="/parts/">See all parts</a></p>`;
  } else if (extra.notPart) {
    body = `<div class="legal-banner" role="note">
    <strong>This doesn't look like a broken household part.</strong> ${esc(NOT_PART_MESSAGE)}
  </div>
  <p><a class="btn-primary" href="/parts/search">Describe the part instead</a></p>`;
  } else if (matches.length) {
    body = `<p>${matches.length} part ${matches.length === 1 ? "page" : "pages"} for &ldquo;${esc(shown)}&rdquo;:</p>
  <ul>
${matches.map((p) => `    <li><a href="/parts/${p.slug}">${esc(p.title)}</a>: ${esc(p.summary)}</li>`).join("\n")}
  </ul>`;
    if (extra.clarify) {
      const qParam = encodeURIComponent(q.slice(0, 80));
      body += `<div class="legal-banner" role="group" aria-label="One quick question">
    <strong>${esc(extra.clarify.question)}</strong>
    <ul>
${extra.clarify.options.map((o) => `      <li><a href="/parts/search?q=${qParam}&pick=${encodeURIComponent(o.slug)}">${esc(o.label)}</a></li>`).join("\n")}
      <li><a href="/parts/search?q=${qParam}&none=1">${esc(extra.clarify.none)}</a></li>
    </ul>
  </div>`;
    }
  } else {
    body = `<div class="legal-banner" role="note">
    <strong>${esc(NO_MATCH_TEXT)}.</strong> No part page matches &ldquo;${esc(shown)}&rdquo; yet. You can still describe the part: a photo and the model number are enough, no 3D file needed.
  </div>
  <p><a class="btn-primary" href="/#intake-buyer">Tell us what you need</a></p>
  <p><a href="/parts/">See all parts</a></p>`;
  }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${title}</title>
<meta name="description" content="${description}" />
<meta name="robots" content="noindex, follow" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${description}" />
<meta property="og:url" content="https://emitrun.com/parts/search" />
<meta property="og:type" content="website" />
<meta property="og:image" content="https://emitrun.com/og-preview.png?v=20261230-20" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${title}" />
<meta name="twitter:description" content="${description}" />
<meta name="twitter:image" content="https://emitrun.com/og-preview.png?v=20261230-20" />
<meta name="color-scheme" content="dark light" />
<meta name="theme-color" content="#06060E" />
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=20261230-20" />
<link rel="icon" href="/favicon.ico" sizes="any" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=20261230-20" />
<link rel="canonical" href="https://emitrun.com/parts/" />
<link rel="stylesheet" href="/styles.css?v=20261231-inputs" />
<script src="/theme.js?v=20261230-23"></script>
<link rel="stylesheet" href="/site-announcement.css?v=2" />
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<aside class="site-announcement" aria-label="Announcement"><div class="site-announcement-message"><span class="site-announcement-new">New</span><span class="site-announcement-long">Use EmitRun inside Grok and Claude</span><span class="site-announcement-short">EmitRun in Grok &amp; Claude</span></div><div class="site-announcement-actions"><a href="/connect/grok">Add to Grok</a><a href="/connect/claude">Add to Claude</a></div></aside>

<header class="header">
  <a class="brand" href="/" aria-label="EmitRun home">
    <img src="/logo-mark.png?v=20261230-20" alt="" width="32" height="32" class="brand-mark" />
    <span>EmitRun</span>
  </a>
  <nav class="nav-links" aria-label="Primary">
    <a href="/parts/">Parts</a>
    <a href="/#intake-buyer">Request a part</a>
    <a href="/terms">Pilot Terms</a>
    <a href="/privacy">Privacy Notice</a>
    <a href="/agents">Agents</a>
  </nav>
  <div class="header-actions">
    <button type="button" class="theme-toggle" data-theme-toggle aria-label="Switch to light mode" title="Switch to light mode"><span class="theme-icon" aria-hidden="true">&#9728;</span><span class="theme-label">Light</span></button>
    <a class="nav-cta" href="/#intake-buyer">Request a part</a>
  </div>
</header>

<main class="legal" id="main">
  <p class="eyebrow"><a href="/parts/">Parts</a> &middot; Local manufacturing</p>
  <h1>Part search</h1>
  <form class="field parts-search" action="/parts/search" method="get" role="search" aria-label="Search parts">
    <label for="parts-q"><strong>Search for your part</strong></label>
    <div class="mic-field">
    <input type="search" id="parts-q" name="q" maxlength="80" value="${esc(shown)}" placeholder="For example: Bosch dishwasher rack wheel" autocomplete="off" />
      <button type="button" class="mic-in-field" data-mic="parts-q" aria-label="Say what is broken">&#127908;</button>
    </div>
    <button type="submit" class="btn-primary">Search</button>
  </form>
  <p class="hero-input-note" data-mic-status role="status" aria-live="polite"></p>
  <div id="voiceDescribe" data-voice hidden></div>
  ${body}
  <p>${esc(PILOT_NOTE)}</p>
</main>

<footer class="footer">
  <div>
    <strong>EmitRun</strong>
    <p>Local, on-demand manufacturing network. Early access.</p>
    <p class="footer-notice"><strong>Early-Stage Pilot Notice:</strong> EmitRun is an invite-only, unpaid early-access pilot. All estimates are illustrative and non-binding; no orders or payments are processed yet.</p>
  </div>
  <div class="footer-links">
    <a href="/">Home</a>
    <a href="/parts/">Parts</a>
    <a href="/designers">For designers</a>
    <a href="/terms">Pilot Terms</a>
    <a href="/privacy">Privacy Notice</a>
    <a href="/llms.txt">llms.txt</a>
    <a href="/openapi.json">openapi.json</a>
    <!--email_off--><a href="mailto:hello@emitrun.com">hello@emitrun.com</a><!--/email_off-->
  </div>
</footer>

<script src="/voice-describe.js?v=20261231-snap" defer></script>
</body>
</html>
`;
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Use GET.", { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").slice(0, 200);
  const pick = (url.searchParams.get("pick") || "").slice(0, 80);
  const none = url.searchParams.get("none") === "1";
  let matches = [];
  let scored = [];
  const extra = {};
  try {
    scored = q.trim() ? searchParts(q) : [];
    matches = scored.map(({ part }) => part);
  } catch (e) {
    matches = [];
  }
  if (q.trim()) {
    const unsafe = checkSafety(q);
    const notPart = !unsafe && notAPart(q);
    if (unsafe) {
      extra.unsafe = unsafe;
      matches = [];
      logOutcomeLater(context, "unsafe", "typed", unsafe.category || "unsafe");
    } else if (notPart) {
      extra.notPart = notPart;
      matches = [];
      logOutcomeLater(context, "not_a_part", "typed", q);
    } else if (pick && ALL_PARTS.some((p) => p.slug === pick)) {
      const chosen = ALL_PARTS.find((p) => p.slug === pick);
      matches = [chosen, ...matches.filter((p) => p.slug !== pick)];
      logOutcomeLater(context, "clarify_chosen", "typed", chosen.name || pick);
    } else if (none) {
      logOutcomeLater(context, "clarify_none", "typed", q);
    } else if (matches.length > 1) {
      const clarify = clarifyingQuestion(scored.slice(0, 3).map(({ part, score }) => ({ slug: part.slug, title: part.title, name: part.name, score })), { lowConfidence: scored[0] && scored[0].score <= 2 });
      if (clarify) {
        extra.clarify = clarify;
        logOutcomeLater(context, "clarify_asked", "typed", q);
      }
    }
  }
  const html = page(q, matches, extra);
  if (q.trim() && !matches.length && !extra.unsafe && !extra.notPart) {
    try { await logSearchMissLater(context, q, "web"); } catch (e) {}
  }
  return new Response(request.method === "HEAD" ? null : html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "Content-Security-Policy": "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
      "Permissions-Policy": "camera=(self), microphone=(self), geolocation=()",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, follow"
    }
  });
}

export { PARTS };
