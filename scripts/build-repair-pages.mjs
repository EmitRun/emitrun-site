// Pre-renders indexable Repair Index pages. Full HTML, not client-only.
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const index = JSON.parse(readFileSync(root + "data/repair-index.json", "utf8"));
const products = Object.fromEntries(index.products.map((p) => [p.id, p]));

const HUBS = [
  { slug: "dishwasher", category: "household_dishwasher", title: "Dishwasher spare parts" },
  { slug: "washing-machine", category: "household_washing_machine", title: "Washing machine spare parts" },
  { slug: "fridge", category: "refrigerating_appliance", title: "Fridge spare parts" },
  { slug: "vacuum", category: "vacuum_cleaner", title: "Vacuum cleaner spare parts" },
  { slug: "phone", category: "mobile_phone_or_tablet", title: "Phone and tablet spare parts" },
  { slug: "dryer", category: "household_tumble_dryer", title: "Tumble dryer spare parts" },
  { slug: "display", category: "electronic_display", title: "Electronic display spare parts" }
];

const ROUTE_LABEL = {
  printable_file_found: "Printable file found",
  buy_off_the_shelf: "Buy off the shelf",
  needs_designer: "Needs a designer",
  not_printable: "Not printable"
};
const SAFETY_LABEL = { printable: "Printable", caution: "Caution", not_printable: "Not printable" };

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function hubFor(category) {
  return HUBS.find((h) => h.category === category);
}

function pageUrl(path) {
  return "https://emitrun.com" + path;
}

function pnSlug(pn) {
  return encodeURIComponent(String(pn).replace(/\//g, "-"));
}

function answers(part) {
  const a = part.availability || {};
  let buy = "OEM availability was not confirmed. Unknown is stored as empty, not guessed.";
  if (a.oem_sells === true) {
    const price = a.oem_price != null && a.oem_currency ? a.oem_price + " " + a.oem_currency : "price not recorded";
    buy = "A spare-part listing was checked (" + price + "). Confirm fit for your model.";
  } else if (a.oem_sells === false) buy = "No OEM listing was found when this record was checked.";
  let print = "No verified printable file is indexed yet. A designer can model it.";
  if (part.safety_class === "not_printable") print = "Not printable: " + part.safety_reason;
  else if (part.printable_files && part.printable_files[0]) {
    const file = part.printable_files[0];
    print = file.commercial_ok
      ? "A printable file is indexed. The linked file keeps its own licence: " + file.licence + "."
      : "A file was found, but the licence is non-commercial or otherwise restricted. Designer permission is needed before a maker prints it for someone else.";
  }
  return {
    buy,
    print,
    proven: "No maker fit confirmations yet. Part Passport links are empty in this pilot.",
    safe: (SAFETY_LABEL[part.safety_class] || part.safety_class) + ": " + part.safety_reason
  };
}

function cta(part) {
  const file = part.printable_files && part.printable_files[0];
  if (part.route === "printable_file_found" && file) {
    return {
      label: file.commercial_ok ? "Get it printed nearby" : "Request designer permission",
      href: "/print?model=" + encodeURIComponent(file.url)
    };
  }
  if (part.route === "buy_off_the_shelf" && part.availability && part.availability.oem_url) {
    return { label: "See the listed spare part", href: part.availability.oem_url };
  }
  if (part.route === "not_printable") return { label: "See what we can't make", href: "/agents#what-we-cant-make" };
  return { label: "Request a design", href: "/?part=" + encodeURIComponent(part.name) + "#intake-buyer" };
}

function shell({ title, description, canonical, ogImage, body, jsonLd }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${esc(canonical)}" />
<meta property="og:type" content="website" />
<meta property="og:image" content="${esc(ogImage)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${esc(ogImage)}" />
<meta name="color-scheme" content="dark light" />
<meta name="theme-color" content="#06060E" />
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=20261230-20" />
<link rel="canonical" href="${esc(canonical)}" />
<link rel="stylesheet" href="/styles.css?v=20261230-23" />
<link rel="stylesheet" href="/repair.css?v=2" />
<script src="/theme.js?v=20261230-23"></script>
${jsonLd ? `<script type="application/ld+json">${jsonLd}</script>` : ""}
</head>
<body>
<a class="skip" href="#repairMain">Skip to content</a>
<header class="header">
  <a class="brand" href="/" aria-label="EmitRun home">
    <img src="/logo-mark.png?v=20261230-20" alt="" width="32" height="32" class="brand-mark" />
    <span>EmitRun</span>
  </a>
  <nav class="nav-links" aria-label="Primary">
    <a href="/parts/">Parts</a>
    <a href="/repair">Repair Index</a>
    <a href="/designers">For designers</a>
    <a href="/agents">Agents</a>
  </nav>
  <div class="header-actions">
    <button type="button" class="theme-toggle" data-theme-toggle aria-label="Switch to light mode" title="Switch to light mode"><span class="theme-icon" aria-hidden="true">&#9728;</span><span class="theme-label">Light</span></button>
  </div>
</header>
<main id="repairMain" class="repair-page">
${body}
</main>
<footer class="footer">
  <div>
    <strong>EmitRun</strong>
    <p>Local, on-demand manufacturing network. Early access.</p>
    <p class="footer-notice">Early access pilot. Estimate, not a quote, and a request is not a confirmed order. Information, not legal advice.</p>
  </div>
  <div class="footer-links">
    <a href="/">Home</a>
    <a href="/repair">Repair Index</a>
    <a href="/terms">Pilot Terms</a>
    <a href="/privacy">Privacy Notice</a>
    <a href="/llms.txt">llms.txt</a>
  </div>
</footer>
</body>
</html>
`;
}

function ogSvg(title, subtitle) {
  const safeTitle = esc(title).slice(0, 70);
  const safeSub = esc(subtitle).slice(0, 80);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#06060E"/>
  <rect x="48" y="48" width="1104" height="534" rx="28" fill="#12141F" stroke="#F97316" stroke-width="4"/>
  <text x="88" y="150" fill="#F97316" font-family="Arial, sans-serif" font-size="28" font-weight="700">EmitRun Repair Index</text>
  <text x="88" y="250" fill="#F8FAFC" font-family="Arial, sans-serif" font-size="44" font-weight="700">${safeTitle}</text>
  <text x="88" y="330" fill="#CBD5E1" font-family="Arial, sans-serif" font-size="28">${safeSub}</text>
  <text x="88" y="500" fill="#94A3B8" font-family="Arial, sans-serif" font-size="24">Early access pilot · Information, not legal advice</text>
</svg>
`;
}

function partTitle(part, product) {
  const pn = part.part_numbers && part.part_numbers[0] && !part.name.includes(part.part_numbers[0]) ? " " + part.part_numbers[0] : "";
  return part.name + pn + " - print it nearby | EmitRun local manufacturing";
}

function partDescription(part, product) {
  const pn = part.part_numbers && part.part_numbers.length ? " Part number " + part.part_numbers.join(", ") + "." : "";
  return part.name + " for " + product.brand + " " + product.model + "." + pn + " See whether you can buy it, print it, and whether it is safe. EmitRun local manufacturing. Early access pilot.";
}

function compatibleModels(part) {
  const ids = part.compatible_products && part.compatible_products.length ? part.compatible_products : [part.product_id];
  return ids.map((id) => products[id]).filter(Boolean).map((p) => p.brand + " " + p.model);
}

function renderPart(part) {
  const product = products[part.product_id];
  const file = part.printable_files && part.printable_files[0];
  const ans = answers(part);
  const action = cta(part);
  const canonical = pageUrl("/repair/" + part.id);
  const title = partTitle(part, product);
  const description = partDescription(part, product);
  const hub = hubFor(product.category);
  const models = compatibleModels(part);
  const ld = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: part.name,
    description,
    url: canonical,
    brand: { "@type": "Brand", name: product.brand },
    category: product.category
  };
  if (part.part_numbers && part.part_numbers[0]) {
    ld.mpn = part.part_numbers[0];
    ld.sku = part.part_numbers[0];
  }
  ld.isRelatedTo = {
    "@type": "Product",
    name: product.brand + " " + product.model,
    brand: { "@type": "Brand", name: product.brand }
  };
  const materials = [];
  if (part.material_hint) materials.push("EmitRun: " + part.material_hint);
  if (file && file.file_material_hint) materials.push("Designer: " + file.file_material_hint);
  const body = `
  <p class="repair-kicker">Early access pilot</p>
  <p class="repair-meta"><a href="/repair">Repair Index</a> · <a href="/repair/${hub.slug}">${esc(hub.title)}</a></p>
  <h1>${esc(part.name)}</h1>
  <p>${esc(product.brand)} · ${esc(product.model)}</p>
  ${part.part_numbers && part.part_numbers.length ? `<p>Part numbers: ${part.part_numbers.map((pn) => `<a href="/repair/pn/${pnSlug(pn)}">${esc(pn)}</a>`).join(", ")}</p>` : "<p>Part numbers: not recorded.</p>"}
  <p>Compatible models: ${esc(models.join("; ") || product.model)}</p>
  ${materials.length ? `<p>${esc(materials.join(" · "))}</p>` : ""}
  <div class="repair-answers">
    <div><strong>Can you buy it?</strong><span>${esc(ans.buy)}</span></div>
    <div><strong>Can you print it?</strong><span>${esc(ans.print)}</span></div>
    <div><strong>Proven by makers?</strong><span>${esc(ans.proven)}</span></div>
    <div><strong>Is it safe?</strong><span>${esc(ans.safe)}</span></div>
  </div>
  ${file ? `<p>Indexed file: <a href="${esc(file.url)}" rel="nofollow noopener noreferrer">${esc(file.title || file.url)}</a> · ${esc(file.licence)}</p>` : "<p>No printable file is indexed for this part.</p>"}
  <p><a class="btn-primary" href="${esc(action.href)}">${esc(action.label)}</a></p>
  <p class="repair-note">Estimate, not a quote. Early access pilot. A request is not a confirmed order.</p>
  <section class="repair-legal">
    <h2>Information, not legal advice</h2>
    <p>Directive (EU) 2024/1799 applies from 31 July 2026. This page is information, not legal advice.</p>
  </section>`;
  return shell({
    title,
    description,
    canonical,
    ogImage: pageUrl("/repair/og/" + part.id + ".svg"),
    body,
    jsonLd: JSON.stringify(ld)
  });
}

function renderHub(hub) {
  const parts = index.parts.filter((p) => products[p.product_id].category === hub.category);
  const canonical = pageUrl("/repair/" + hub.slug);
  const title = hub.title + " | EmitRun local manufacturing";
  const description = hub.title + " in the EmitRun Repair Index. Search by part number and see whether you can buy or print each part. Early access pilot.";
  const items = parts.map((p) => `<li><a href="/repair/${p.id}">${esc(p.name)}</a>${p.part_numbers && p.part_numbers[0] ? " · " + esc(p.part_numbers[0]) : ""}</li>`).join("\n");
  const body = `
  <p class="repair-kicker">Early access pilot</p>
  <p class="repair-meta"><a href="/repair">Repair Index</a></p>
  <h1>${esc(hub.title)}</h1>
  <p>${parts.length} indexed parts. Estimate, not a quote.</p>
  <ul class="repair-hub-list">${items}</ul>
  <section class="repair-legal"><h2>Information, not legal advice</h2><p>This page is information, not legal advice.</p></section>`;
  return shell({
    title,
    description,
    canonical,
    ogImage: pageUrl("/repair/og/" + hub.slug + ".svg"),
    body,
    jsonLd: JSON.stringify({
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: hub.title,
      url: canonical,
      description
    })
  });
}

function renderPn(pn, parts) {
  const canonicalTarget = parts.length === 1 ? "/repair/" + parts[0].id : "/repair/pn/" + pnSlug(pn);
  const canonical = pageUrl(canonicalTarget);
  const title = "Part number " + pn + " | EmitRun local manufacturing";
  const description = "Repair Index lookup for part number " + pn + ". EmitRun local manufacturing. Early access pilot.";
  const items = parts.map((p) => `<li><a href="/repair/${p.id}">${esc(p.name)}</a></li>`).join("");
  const body = `
  <p class="repair-kicker">Early access pilot</p>
  <h1>Part number ${esc(pn)}</h1>
  <p>These indexed parts list this OEM part number.</p>
  <ul>${items}</ul>
  <p><a href="/repair?q=${encodeURIComponent(pn)}">Search the Repair Index</a></p>
  <section class="repair-legal"><h2>Information, not legal advice</h2><p>This page is information, not legal advice.</p></section>`;
  return shell({
    title,
    description,
    canonical: parts.length === 1 ? pageUrl("/repair/" + parts[0].id) : canonical,
    ogImage: pageUrl("/og-preview.png?v=20261230-20"),
    body,
    jsonLd: null
  });
}

if (existsSync(root + "repair")) rmSync(root + "repair", { recursive: true, force: true });
mkdirSync(root + "repair/pn", { recursive: true });
mkdirSync(root + "repair/og", { recursive: true });

const urls = ["https://emitrun.com/repair"];
for (const hub of HUBS) {
  writeFileSync(root + "repair/" + hub.slug + ".html", renderHub(hub));
  writeFileSync(root + "repair/og/" + hub.slug + ".svg", ogSvg(hub.title, "Repair Index category"));
  urls.push(pageUrl("/repair/" + hub.slug));
}
for (const part of index.parts) {
  const product = products[part.product_id];
  writeFileSync(root + "repair/" + part.id + ".html", renderPart(part));
  writeFileSync(root + "repair/og/" + part.id + ".svg", ogSvg(part.name, (part.part_numbers && part.part_numbers[0]) || product.brand));
  urls.push(pageUrl("/repair/" + part.id));
}

const byPn = new Map();
for (const part of index.parts) {
  for (const pn of part.part_numbers || []) {
    const key = pnSlug(pn);
    if (!byPn.has(key)) byPn.set(key, { pn, parts: [] });
    byPn.get(key).parts.push(part);
  }
}
const redirects = [];
for (const { pn, parts } of byPn.values()) {
  const slug = pnSlug(pn);
  if (parts.length === 1) {
    redirects.push(`/repair/pn/${slug} /repair/${parts[0].id} 301`);
    redirects.push(`/repair/pn/${slug}/ /repair/${parts[0].id} 301`);
  } else {
    writeFileSync(root + "repair/pn/" + slug + ".html", renderPn(pn, parts));
    urls.push(pageUrl("/repair/pn/" + slug));
  }
}
writeFileSync(root + "_redirects", redirects.join("\n") + "\n");

let sitemap = readFileSync(root + "sitemap.xml", "utf8");
sitemap = sitemap.replace(/\n  <url><loc>https:\/\/emitrun.com\/repair\/[^<]+<\/loc><\/url>/g, "");
const block = urls.filter((u) => u !== "https://emitrun.com/repair").map((u) => `  <url><loc>${u}</loc></url>`).join("\n");
sitemap = sitemap.replace("  <url><loc>https://emitrun.com/repair</loc></url>", "  <url><loc>https://emitrun.com/repair</loc></url>\n" + block);
writeFileSync(root + "sitemap.xml", sitemap);

console.log(JSON.stringify({ parts: index.parts.length, hubs: HUBS.length, redirects: redirects.length, pn_pages: [...byPn.values()].filter((x) => x.parts.length > 1).length }, null, 2));
