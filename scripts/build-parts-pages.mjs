// Generates the static /parts/ pages from functions/_shared/parts-catalog.js.
import { writeFileSync, mkdirSync } from "node:fs";
import { PARTS, PILOT_NOTE, modelSearchUrl, printYourself } from "../functions/_shared/parts-catalog.js";

const BASE = PARTS.filter((p) => !p.brand && !p.parent);
const BRAND = PARTS.filter((p) => p.brand || p.parent);
const listItem = (p) => `    <li><a href="/parts/${p.slug}">${esc(p.title)}</a><br>
      ${esc(p.summary)}</li>`;
import { readFileSync } from "node:fs";
import { catalogJson } from "../functions/_shared/parts-catalog.js";

function relatedParts(p) {
  const out = [];
  const add = (o) => { if (o && o.slug !== p.slug && !out.includes(o) && out.length < 12) out.push(o); };
  if (p.parent) add(PARTS.find((o) => o.slug === p.parent));
  for (const o of PARTS) if (p.parent && o.parent === p.parent) add(o);
  for (const o of PARTS) if (p.category && o.category === p.category) add(o);
  for (const o of PARTS) if (!o.brand && !o.parent && !o.category) add(o);
  return out;
}

function groupedCommonHtml() {
  const core = BASE.filter((p) => !p.category);
  const cats = [...new Set(BASE.map((p) => p.category).filter(Boolean))];
  const blocks = [];
  if (core.length) {
    blocks.push(`  <h2>Most requested parts</h2>\n  <ul class="parts-list" data-parts-list>\n${core.map(listItem).join("\n")}\n  </ul>`);
  }
  for (const cat of cats) {
    const items = BASE.filter((p) => p.category === cat);
    blocks.push(`  <h2 data-parts-list>${esc(cat)}</h2>\n  <ul class="parts-list" data-parts-list>\n${items.map(listItem).join("\n")}\n  </ul>`);
  }
  return blocks.join("\n");
}


const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const header = `<header class="header">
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
</header>`;

const footer = `<footer class="footer">
  <div>
    <strong>EmitRun</strong>
    <p>Local, on-demand manufacturing network. Early access.</p>
    <p class="footer-notice"><strong>Early-Stage Pilot Notice:</strong> EmitRun is an invite-only, unpaid early-access pilot. All estimates are illustrative and non-binding; no orders or payments are processed yet.</p>
  </div>
  <div class="footer-links">
    <a href="/">Home</a>
    <a href="/parts/">Parts</a>
    <a href="/designers">For designers</a>
    <a href="/wanted">Wanted parts</a>
    <a href="/terms">Pilot Terms</a>
    <a href="/privacy">Privacy Notice</a>
    <a href="/llms.txt">llms.txt</a>
    <a href="/openapi.json">openapi.json</a>
    <!--email_off--><a href="mailto:hello@emitrun.com">hello@emitrun.com</a><!--/email_off-->
  </div>
</footer>`;

function head({ title, description, canonical, ld }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${canonical}" />
<meta property="og:type" content="website" />
<meta property="og:image" content="https://emitrun.com/og-preview.png?v=20261230-20" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="https://emitrun.com/og-preview.png?v=20261230-20" />
<meta name="color-scheme" content="dark light" />
<meta name="theme-color" content="#06060E" />
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=20261230-20" />
<link rel="icon" href="/favicon.ico" sizes="any" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=20261230-20" />
<link rel="canonical" href="${canonical}" />
<link rel="alternate" type="text/markdown" href="/llms.txt" title="EmitRun for AI agents" />
<link rel="service-desc" type="application/openapi+json" href="/openapi.json" />
<link rel="stylesheet" href="/styles.css?v=20261230-23" />
<script src="/theme.js?v=20261230-23"></script>
<script type="application/ld+json">
${JSON.stringify(ld, null, 2).replace(/</g, "\\u003c")}
</script>
<link rel="stylesheet" href="/site-announcement.css?v=2" />
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<aside class="site-announcement" aria-label="Announcement"><div class="site-announcement-message"><span class="site-announcement-new">New</span><span class="site-announcement-long">Use EmitRun inside Grok and Claude</span><span class="site-announcement-short">EmitRun in Grok &amp; Claude</span></div><div class="site-announcement-actions"><a href="/connect/grok">Add to Grok</a><a href="/connect/claude">Add to Claude</a></div></aside>

${header}
`;
}

const faqLd = (faqs) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } }))
});

function faqHtml(faqs) {
  return faqs.map(([q, a]) => `    <h3>${esc(q)}</h3>\n    <p>${esc(a)}</p>`).join("\n");
}

const COST = "Any price shown on EmitRun is an illustrative, non-binding estimate. You see the full price upfront. EmitRun takes a platform fee and the rest goes to the independent maker. Card via Stripe, Apple Pay, Google Pay and PayPal open at launch. The pilot is invite-only and unpaid, so nothing is charged yet and no order is placed.";
const FILE = "You do not need a 3D file. A photo and the model number are enough to start. If you do have a 3D file, you can attach one STL, 3MF or STEP file, up to 25 MB per file.";

const publicModelsHtml = (p) => (p.models && p.models.length) ? [
  "<h3>Public models that may fit</h3>",
  '  <ul class="public-models">',
  ...p.models.map((m) => '    <li><a href="' + esc(m.url) + '" target="_blank" rel="nofollow noopener">' + esc(m.title) + '</a> by ' + esc(m.designer) + " &middot; " + esc(m.license) + (m.commercial_ok ? "" : " (personal use only)") + " on " + esc(m.source) + "</li>"),
  "  </ul>",
  "  <p class=\"public-models-note\">Links to public models on other sites. EmitRun doesn't host or sell these files; each file's license applies. Designers: ask us to remove a link via <!--email_off-->hello@emitrun.com<!--/email_off-->.</p>",
  "  "
].join("\n") : "";


mkdirSync("parts", { recursive: true });

for (const p of PARTS) {
  const canonical = "https://emitrun.com/parts/" + p.slug;
  const title = `${p.title} — EmitRun Local Manufacturing`;
  let description = `${p.title}? EmitRun local manufacturing: yes, this can usually be made nearby, same day where available. Send a photo and model number, no 3D file needed. Invite-only unpaid pilot.`;
  let faqs = [
    [`Can a ${p.name.toLowerCase()} be 3D printed?`, `Yes, this can usually be made nearby, same day where a local maker confirms availability. ${p.fit} ${PILOT_NOTE}`],
    [`What do I need to send for a ${p.name.toLowerCase()}?`, p.send + " " + FILE],
    [`What does a replacement ${p.name.toLowerCase()} cost?`, COST],
    ["Do I need a 3D file?", "No. A photo or the manufacturer part or model number is enough to start a request. EmitRun does not promise automatic photo-to-3D. Nearby makers are alerted automatically, and the EmitRun team confirms the match during the invite-only pilot."]
  ];
  const diy = printYourself(p);
  const diyLabel = p.brand === "Philips" ? "Print it yourself, free from Philips" : "Print it yourself";
  if (diy) {
    description = p.title + "? EmitRun local manufacturing: " + diy.message + " Print it yourself using the official " + p.brand + " file.";
    faqs = [
      ["Can a " + p.name.toLowerCase() + " be 3D printed?", "Yes, you can print it yourself at home. " + diy.message + " " + p.fit],
      ["Where can I get the file?", "Download it from the official " + p.brand + " page using " + diyLabel + "."],
      ["Can an EmitRun maker print this for me?", "No. " + diy.message]
    ];
  }
  const html = head({ title, description, canonical, ld: faqLd(faqs) }) + `<main class="legal" id="main">
  <p class="eyebrow parts-list"><a href="/parts/">Parts</a> &middot; Local manufacturing</p>
  <h1>${esc(p.title)}?</h1>
  <div class="legal-banner" role="note">
    <strong>Yes, this can usually be made nearby, same day where available.</strong> ${esc(p.summary)} ${esc(p.fit)}
  </div>

  <h2>What to send</h2>
  <p>${esc(p.send)}</p>
  <p>${esc(FILE)}</p>

  <h2>What it may cost</h2>
  <p>${esc(COST)}</p>

  <h2>Look for a free 3D model first</h2>
  <p>Someone may already have shared a free model for this part. Search results are on an external site and are not checked by EmitRun.</p>
  ${p.official ? `<p class="official-part"><strong>` + esc(p.official_label) + `</strong>. <a href="` + esc(p.official_url) + `" target="_blank" rel="noopener">Open the official ` + esc(p.brand) + ` page</a>. ` + esc(p.license_note) + `</p>` : ""}${publicModelsHtml(p)}<p><a href="${esc(modelSearchUrl(p))}" target="_blank" rel="noopener">Search free models for &ldquo;${esc(p.name.toLowerCase())}&rdquo; on Printables</a></p>
  <p><a href="https://www.thingiverse.com/search?q=${encodeURIComponent(p.name.toLowerCase())}" target="_blank" rel="noopener">Search free models for &ldquo;${esc(p.name.toLowerCase())}&rdquo; on Thingiverse</a></p>${(p.brand || p.parent) ? `\n\n  <p class="fine">${p.brand ? `EmitRun is not affiliated with ${esc(p.brand)}; brand names only describe compatibility.` : "This is a general part page for any brand."} This page lists no manufacturer part numbers.</p>` : ""}

  <h2>Good to know</h2>
  <p>${esc(p.caution)}</p>

  <h2>Request this part</h2>
  <p>${esc(PILOT_NOTE)}</p>
  <p><a class="btn-primary" href="/#intake-buyer">Request a ${esc(p.name.toLowerCase())}</a></p>

  <h2>Questions</h2>
${faqHtml(faqs)}

  <h2>Other parts</h2>
  <ul class="parts-list">
${relatedParts(p).map((o) => `    <li><a href="/parts/${o.slug}">${esc(o.title)}</a></li>`).join("\n")}
    <li><a href="/parts/">All parts and part search</a></li>
  </ul>
</main>

${footer}

</body>
</html>
`;
  if (diy) {
    const link = 'href="' + esc(diy.print_yourself_url) + '" target="_blank" rel="noopener"';
    const before = html.slice(0, html.indexOf('<main class="legal" id="main">'));
    const after = html.slice(html.indexOf("</main>") + "</main>".length);
    const pageHeader = header
      .split('<a href="/#intake-buyer">Request a part</a>').join('<a ' + link + '>' + diyLabel + '</a>')
      .split('<a class="nav-cta" href="/#intake-buyer">Request a part</a>').join('<a class="nav-cta" ' + link + '>' + diyLabel + '</a>');
    const main = [
      '<main class="legal" id="main">',
      '  <p class="eyebrow parts-list"><a href="/parts/">Parts</a> &middot; Print it yourself</p>',
      '  <h1>' + esc(p.title) + '</h1>',
      '  <div class="legal-banner" role="note">',
      '    <p class="official-part"><strong>' + esc(p.official_label || p.brand) + '</strong></p>',
      '    <p>' + esc(p.summary) + ' ' + esc(p.fit) + '</p>',
      '    <p><a class="btn-primary" style="background:#F6821F;color:#06060E" ' + link + '>' + diyLabel + '</a></p>',
      '    <p>' + esc(diy.message) + '</p>',
      '  </div>',
      '  <h2>Good to know</h2>',
      '  <p>' + esc(p.caution) + '</p>',
      '  <p class="fine">' + esc(p.license_note || "") + '</p>',
      '  <p class="fine">EmitRun is not affiliated with ' + esc(p.brand || "the designer") + '; brand names only describe compatibility.</p>',
      '  <h2>Questions</h2>',
      faqHtml(faqs),
      '  <h2>Other parts</h2>',
      '  <ul class="parts-list">',
      ...relatedParts(p).map((o) => '    <li><a href="/parts/' + o.slug + '">' + esc(o.title) + '</a></li>'),
      '    <li><a href="/parts/">All parts and part search</a></li>',
      '  </ul>',
      '</main>'
    ].join(String.fromCharCode(10));
    writeFileSync('parts/' + p.slug + '.html', before.replace(header, () => pageHeader) + main + after);
  } else {
    writeFileSync(`parts/${p.slug}.html`, html);
  }
}

{
  const canonical = "https://emitrun.com/parts/";
  const title = "Broken Small Plastic Parts — EmitRun Local Manufacturing";
  const description = "EmitRun local manufacturing: broken or missing small plastic parts, such as knobs, clips, covers and gears, can usually be made nearby. Send a photo or model number, no 3D file needed.";
  const faqs = [
    ["Where can I get a small plastic part made?", "EmitRun is a local manufacturing network for broken or missing small parts. Yes, many small plastic parts can usually be made nearby, same day where a local maker confirms availability. " + PILOT_NOTE],
    ["My dryer knob broke and I have no 3D file. Can I still ask?", "Yes. A photo and the appliance model number are enough to start. You can also attach one STL, 3MF or STEP file, up to 25 MB per file, if you have one."],
    ["What does it cost?", COST],
    ["Can an AI assistant send a request?", "Yes. AI agents can search these parts at https://emitrun.com/api/agent/parts and send an unpaid text-only request to https://emitrun.com/api/agent/request, or use the MCP server at https://emitrun.com/mcp. See https://emitrun.com/llms.txt."]
  ];
  const html = head({ title, description, canonical, ld: faqLd(faqs) }) + `<main class="legal" id="main">
  <p class="eyebrow">Parts &middot; Local manufacturing</p>
  <h1>Broken or missing small plastic part?</h1>
  <div class="legal-banner" role="note">
    <strong>Yes, many small plastic parts can usually be made nearby, same day where available.</strong> Pick the part closest to yours. A photo or model number is enough; you do not need a 3D file.
  </div>

  <form class="field parts-search" action="/parts/search" method="get" role="search" aria-label="Search parts">
    <label for="parts-q"><strong>Search for your part</strong></label>
    <input type="search" id="parts-q" name="q" maxlength="80" placeholder="For example: Bosch dishwasher rack wheel" autocomplete="off" />
    <button type="submit" class="btn-primary">Search</button>
  </form>
  <div id="parts-results" aria-live="polite" hidden></div>
  <noscript><p>Search results open on a separate page.</p></noscript>

  <p class="fine">Browse <strong>${PARTS.length}</strong> common household part types below, or search above.</p>
${groupedCommonHtml()}
  <h2 data-parts-list>Parts by brand or product</h2>
  <ul class="parts-list" data-parts-list>
${BRAND.map(listItem).join("\n")}
  </ul>
  <h2>Your part is not listed?</h2>
  <p>You can still describe it. ${esc(FILE)}</p>
  <p><a class="btn-primary" href="/#intake-buyer">Request a part</a></p>
  <p>Prefer email? Send a description and a photo of the broken part to <a href="mailto:parts@emitrun.com">parts@emitrun.com</a>. You get an automatic reply with the closest matching parts, and a person may follow up.</p>
  <p>${esc(PILOT_NOTE)}</p>

  <h2>Questions</h2>
${faqHtml(faqs)}
</main>

${footer}

<script src="/parts-search.js?v=20261230-1" defer></script>
</body>
</html>
`;
  writeFileSync("parts/index.html", html);
}
console.log("built", PARTS.length + 1, "pages");

mkdirSync("data", { recursive: true });
writeFileSync("data/parts.json", JSON.stringify(catalogJson(), null, 2) + "\n");

const sm = readFileSync("sitemap.xml", "utf8");
const keepLines = sm.split("\n").filter((l) => !/<loc>https:\/\/emitrun\.com\/parts\/[^<]+<\/loc>/.test(l) || l.includes("/parts/</loc>"));
const partsIdxSm = keepLines.findIndex((l) => l.includes("<loc>https://emitrun.com/parts/</loc>"));
if (partsIdxSm >= 0) {
  const partUrls = PARTS.map((p) => `  <url><loc>https://emitrun.com/parts/${p.slug}</loc></url>`);
  keepLines.splice(partsIdxSm + 1, 0, ...partUrls);
  writeFileSync("sitemap.xml", keepLines.join("\n"));
}
