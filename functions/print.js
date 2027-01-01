// /print?model=<url>: "Get this model printed nearby" page for links designers put in model descriptions.
// GET renders the page (works without JavaScript). POST is the no-JS form fallback and reuses the agent request flow.
// Only public Printables / Thingiverse model URLs are accepted. Text only, unpaid pilot, no payments.
import { createAgentRequest, isAllowedModelUrl } from "./_shared/agent.js";
import { findModel } from "./_shared/parts-catalog.js";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const HEADER = `<header class="header">
  <a class="brand" href="/" aria-label="EmitRun home">
    <img src="/logo-mark.png?v=20261230-20" alt="" width="32" height="32" class="brand-mark" />
    <span>EmitRun</span>
  </a>
  <nav class="nav-links" aria-label="Primary">
    <a href="/parts/">Parts</a>
    <a href="/designers">For designers</a>
    <a href="/terms">Pilot Terms</a>
    <a href="/privacy">Privacy Notice</a>
    <a href="/agents">Agents</a>
  </nav>
  <div class="header-actions">
    <button type="button" class="theme-toggle" data-theme-toggle aria-label="Switch to light mode" title="Switch to light mode"><span class="theme-icon" aria-hidden="true">&#9728;</span><span class="theme-label">Light</span></button>
  </div>
</header>`;

const FOOTER = `<footer class="footer">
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
    <!--email_off--><a href="mailto:hello@emitrun.com">hello@emitrun.com</a><!--/email_off-->
  </div>
</footer>`;

function layout(main) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>Get This Model Printed Nearby — EmitRun Local Manufacturing</title>
<meta name="description" content="Get a public 3D model printed by a maker nearby through EmitRun local manufacturing. Invite-only, unpaid pilot." />
<meta name="robots" content="noindex, follow" />
<meta name="color-scheme" content="dark light" />
<meta name="theme-color" content="#06060E" />
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=20261230-20" />
<link rel="icon" href="/favicon.ico" sizes="any" />
<link rel="stylesheet" href="/styles.css?v=20261230-23" />
<script src="/theme.js?v=20261230-23"></script>
<script src="/print-link.js?v=20261230-22" defer></script>
<link rel="stylesheet" href="/site-announcement.css?v=2" />
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<aside class="site-announcement" aria-label="Announcement"><div class="site-announcement-message"><span class="site-announcement-new">New</span><span class="site-announcement-long">Use EmitRun inside Grok and Claude</span><span class="site-announcement-short">EmitRun in Grok &amp; Claude</span></div><div class="site-announcement-actions"><a href="/connect/grok">Add to Grok</a><a href="/connect/claude">Add to Claude</a></div></aside>
${HEADER}
<main id="main" class="legal print-page">
${main}
</main>
${FOOTER}
</body>
</html>
`;
}

function htmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, follow",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

const ERROR_TEXT = "This link doesn't point to a public model page. Use a link like https://emitrun.com/print?model=https://www.printables.com/model/123456 or https://emitrun.com/print?model=https://www.thingiverse.com/thing:123456. You can also describe the part on the parts pages.";

function errorPage() {
  return layout(`<h1>Get this model printed nearby</h1>
  <div class="legal-banner" role="alert"><strong>Sorry, we can't use this link.</strong> ${esc(ERROR_TEXT)}</div>
  <p><a class="btn-primary" href="/parts/">See parts pages</a></p>`);
}

function modelBlock(modelUrl) {
  const m = findModel(modelUrl);
  let info;
  if (m) {
    const lic = m.commercial_ok
      ? "<strong>Free to use</strong> (license allows use by others, with credit)."
      : "<strong>Personal use only</strong> — we'll ask the designer or find a free alternative.";
    info = `<p><strong>${esc(m.title)}</strong> by ${esc(m.designer)} · ${esc(m.license)} on ${esc(m.source)}</p>
    <p class="print-license">License: ${lic}</p>`;
  } else {
    info = `<p class="print-license">License not checked yet — we check it by hand.</p>`;
  }
  return `<p class="print-model-link">Model: <a href="${esc(modelUrl)}" target="_blank" rel="nofollow noopener noreferrer">${esc(modelUrl)}</a></p>
  ${info}`;
}

function formPage(modelUrl, values = {}, error = "") {
  const m = findModel(modelUrl);
  const v = (k, d = "") => esc(values[k] ?? d);
  const desc = values.part_description ?? ("Print of " + (m ? m.title : modelUrl));
  return layout(`<h1>Get this model printed nearby</h1>
  ${modelBlock(modelUrl)}
  <p>Send an unpaid request and a person at EmitRun will review it, match a verified local maker by hand and reply by email from <!--email_off-->hello@emitrun.com<!--/email_off--> with a quote. Nothing is charged online during the pilot.</p>
  ${error ? `<div class="legal-banner" role="alert">${esc(error)}</div>` : ""}
  <form class="print-form" method="post" action="/print" data-print-form>
    <input type="hidden" name="model_url" value="${esc(modelUrl)}" />
    <input type="hidden" name="channel" value="print_link" />
    <label>Part description
      <input type="text" name="part_description" maxlength="500" required value="${esc(desc)}" />
    </label>
    <label>Measurements in mm (optional)
      <input type="text" name="measurements_mm" maxlength="120" placeholder="e.g. outer diameter 38, bore 8" value="${v("measurements_mm")}" />
    </label>
    <label>Quantity
      <input type="number" name="quantity" min="1" max="10" step="1" value="${v("quantity", "1")}" />
    </label>
    <label>City or postal area (no street address)
      <input type="text" name="area" maxlength="120" required value="${v("area")}" />
    </label>
    <label>Email for the quote (optional)
      <input type="email" name="contact" maxlength="160" value="${v("contact")}" />
    </label>
    <button class="btn-primary" type="submit">Send unpaid request</button>
  </form>
  <p class="print-note">Invite-only, unpaid pilot: a request is an expression of interest only. Give only a city or postal area. See the <a href="/terms">pilot terms</a> and <a href="/privacy">privacy notice</a>.</p>
  <div class="print-result" data-print-result hidden></div>`);
}

function resultPage(body, ok) {
  if (!ok) {
    return layout(`<h1>Get this model printed nearby</h1>
  <div class="legal-banner" role="alert">${esc(body.error || "Could not save the request right now.")}</div>
  <p><a href="/parts/">See parts pages</a></p>`);
  }
  const statusPath = "/api/agent/request/" + encodeURIComponent(body.reference);
  return layout(`<h1>Request received</h1>
  <p>Your reference: <strong>${esc(body.reference)}</strong></p>
  <p><a href="${statusPath}">Check the status of this request</a></p>
  <ol>
${(body.next_steps || []).map((s) => "    <li>" + esc(s) + "</li>").join("\n")}
  </ol>
  ${body.model_license_note ? `<p class="print-license">${esc(body.model_license_note)}</p>` : ""}`);
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  if (request.method === "GET" || request.method === "HEAD") {
    const model = (url.searchParams.get("model") || "").trim();
    if (!isAllowedModelUrl(model)) return htmlResponse(errorPage(), 400);
    return htmlResponse(formPage(model));
  }
  if (request.method !== "POST") return new Response("Use GET or POST.", { status: 405, headers: { Allow: "GET, HEAD, POST" } });
  let form;
  try {
    const type = request.headers.get("content-type") || "";
    if (!/^application\/x-www-form-urlencoded\b/i.test(type)) return htmlResponse(errorPage(), 400);
    const text = await request.text();
    if (text.length > 4096) return htmlResponse(errorPage(), 413);
    form = Object.fromEntries(new URLSearchParams(text));
  } catch (e) {
    return htmlResponse(errorPage(), 400);
  }
  const model = String(form.model_url || "").trim();
  if (!isAllowedModelUrl(model)) return htmlResponse(errorPage(), 400);
  const body = {
    part_description: form.part_description,
    area: form.area,
    contact: form.contact,
    model_url: model,
    measurements_mm: form.measurements_mm,
    quantity: form.quantity,
    channel: "print_link"
  };
  const r = await createAgentRequest(context.env, request, { body }, Date.now(), context);
  if (r.status === 201) return htmlResponse(resultPage(r.body, true), 200);
  if (r.status === 400) return htmlResponse(formPage(model, form, r.body.error), 400);
  return htmlResponse(resultPage(r.body, false), r.status);
}
