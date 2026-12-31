import { readFileSync, writeFileSync } from "node:fs";
import { PRINTERS, printerCard } from "../functions/_shared/printers.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const write = (p, s) => writeFileSync(new URL(p, root), s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fdm = '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect x="10" y="6" width="44" height="6" rx="2"/><rect x="14" y="12" width="5" height="26"/><rect x="45" y="12" width="5" height="26"/><rect x="25" y="14" width="14" height="12" rx="2"/><rect x="8" y="38" width="48" height="6" rx="2"/><rect x="22" y="33" width="20" height="5" rx="1"/><rect x="12" y="44" width="40" height="12" rx="2"/></svg>';
const resin = '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect x="14" y="6" width="36" height="30" rx="3"/><rect x="22" y="16" width="20" height="4"/><rect x="29" y="20" width="6" height="12"/><rect x="10" y="38" width="44" height="18" rx="3"/></svg>';

const printers = PRINTERS.map((p) => {
  const c = printerCard(p);
  return {
    ...c,
    process: p.kind === "resin" ? "Resin" : "FDM",
    enclosure: c.enclosed ? "Enclosed" : Object.hasOwn(p, "enclosed") && p.enclosed === false ? "Open frame" : "Not recorded",
    url: "https://emitrun.com/printers#" + p.id
  };
});
const data = { count: printers.length, url: "https://emitrun.com/printers", note: "Unverified specs have not been confirmed against the manufacturer. Check your printer before relying on them.", printers };
write("printers.json", JSON.stringify(data, null, 2) + "\n");

const template = read("parts/index.html");
const header = template.slice(template.indexOf("<body>"), template.indexOf('<main class="legal"'));
const footer = template.slice(template.indexOf('<footer class="footer">'), template.indexOf("</footer>") + 9);
const title = "3D Printer Catalog — EmitRun Local Manufacturing";
const desc = "Browse FDM and resin 3D printers with build volume, process, materials, multi-colour units and enclosure details, then choose your printer to join EmitRun local manufacturing as a maker.";
const ld = {
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: "EmitRun 3D printer catalog",
  numberOfItems: printers.length,
  itemListElement: printers.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.label, url: p.url }))
};
const cards = printers.map((p) => {
  const search = [p.label, p.process, p.materials.join(" "), p.multicolor || "", p.enclosure].join(" ");
  return '<article class="printer-catalog-card" id="' + esc(p.id) + '" data-printer="' + esc(p.id) + '" data-search="' + esc(search.toLowerCase()) + '" data-process="' + esc(p.kind) + '">' +
    '<div class="printer-catalog-head">' + (p.kind === "resin" ? resin : fdm) +
    '<div><p class="printer-catalog-brand">' + esc(p.brand) + '</p><h2><a href="#' + esc(p.id) + '">' + esc(p.label) + '</a></h2></div></div>' +
    '<dl><dt>Build volume</dt><dd>' + (p.build ? esc(p.build.join(" × ") + " mm") : "Depends on the printer") + '</dd>' +
    '<dt>Process</dt><dd>' + esc(p.process) + '</dd>' +
    '<dt>Materials</dt><dd>' + esc(p.materials.join(", ")) + '</dd>' +
    '<dt>Multi-colour</dt><dd>' + esc(p.multicolor || "Not recorded") + '</dd>' +
    '<dt>Enclosure</dt><dd>' + esc(p.enclosure) + '</dd></dl>' +
    '<p class="printer-verified ' + (p.verified ? "is-verified" : "") + '">' + (p.verified ? "Verified specs" : "Unverified specs") + '</p>' +
    '<div class="printer-catalog-actions"><a class="btn-primary" href="/?printer=' + encodeURIComponent(p.id) + '#intake?tab=maker">Use this printer</a>' +
    '<label class="printer-catalog-select"><input type="checkbox" value="' + esc(p.id) + '" data-select-printer />Select several</label></div></article>';
}).join("\n");

const home = read("index.html");
let makerBlock = "";
const start = home.indexOf('  <section class="section" id="makers">');
if (start >= 0) makerBlock = home.slice(start, home.indexOf("</section>", start) + 10);

const page = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />\n' +
'<title>' + title + '</title>\n<meta name="description" content="' + desc + '" />\n' +
'<meta property="og:title" content="' + title + '" />\n<meta property="og:description" content="' + desc + '" />\n<meta property="og:url" content="https://emitrun.com/printers" />\n<meta property="og:type" content="website" />\n<meta property="og:image" content="https://emitrun.com/og-preview.png?v=20261230-20" />\n' +
'<meta name="color-scheme" content="dark light" />\n<meta name="theme-color" content="#06060E" />\n<link rel="icon" href="/favicon.ico" sizes="any" />\n<link rel="canonical" href="https://emitrun.com/printers" />\n' +
'<link rel="alternate" type="application/json" href="/printers.json" title="EmitRun printer catalog JSON" />\n<link rel="alternate" type="text/markdown" href="/llms.txt" title="EmitRun for AI agents" />\n' +
'<link rel="stylesheet" href="/styles.css?v=20261231-printers" />\n<script src="/theme.js?v=20261230-23"></script>\n<link rel="stylesheet" href="/site-announcement.css?v=2" />\n' +
'<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, "\\u003c") + '</script>\n</head>\n' + header.replace('<a href="/parts/">Parts</a>', '<a href="/parts/">Parts</a>\n    <a href="/printers" aria-current="page">Printers</a>') +
'<main class="legal printers-page" id="main">\n<p class="eyebrow">Printers · For makers</p>\n<h1>Find your 3D printer</h1>\n' +
'<p>Compare ' + printers.length + ' printer entries and choose yours to join as a maker. Icons are generic drawings, not brand logos. Unverified specs have not been confirmed; please check them against your printer.</p>\n' +
'<p><a href="/#makerSnap">Snap your printer instead</a> · <a href="/printers.json">Printer data as JSON</a></p>\n' +
'<div class="printer-filters" role="search"><div class="field"><label for="printer-q"><strong>Search printers</strong></label><input type="search" id="printer-q" placeholder="For example: Prusa, resin, PETG" autocomplete="off" /></div>' +
'<div class="field"><label for="printer-process"><strong>Process</strong></label><select id="printer-process"><option value="">All printers</option><option value="fdm">FDM</option><option value="resin">Resin</option></select></div></div>\n' +
'<p id="printer-count" role="status" aria-live="polite">' + printers.length + ' printers</p>\n' +
'<div id="printer-selection" class="printer-selection" hidden><span id="printer-selection-text"></span> <a class="btn-primary" id="printer-selection-go" href="/#intake?tab=maker">Continue with selected printers</a></div>\n' +
'<div class="printer-catalog-grid">\n' + cards + '\n</div>\n' +
'<p id="printer-empty" hidden>No printer matches your search. <a href="/#intake?tab=maker">Join as a maker and type your printer model</a>.</p>\n' +
'<section class="section" id="shop"><h2>We are a shop or repair cafe</h2><p>Hardware stores, repair cafes, phone repair shops, print shops, libraries and makerspaces can join as makers. Add the business name, type, opening hours and whether walk-in pickup is offered. Use a public business name and a city or postal area only. No street address is published.</p><p><a class="btn-primary" href="/#makerShop">Join as a shop or repair cafe</a></p></section>\n' + (makerBlock ? makerBlock.replace('href="#intake" data-intake-tab="maker"', 'href="/#intake?tab=maker"') : (read("printers.html").match(/<section class="section" id="makers">[\s\S]*?<\/section>/) || [""])[0]) +
'\n</main>\n' + footer.replace('<a href="/parts/">Parts</a>', '<a href="/parts/">Parts</a>\n    <a href="/printers">Printers</a>') +
'\n<script src="/printers.js?v=20261231-printers" defer></script>\n</body>\n</html>\n';
write("printers.html", page.replace("</head>", () => ['<meta name="twitter:card" content="summary_large_image" />', '<meta name="twitter:title" content="' + title + '" />', '<meta name="twitter:description" content="' + desc + '" />', "</head>"].join(String.fromCharCode(10))));
console.log("Built printers page:", printers.length);
