// CI link check: outbound catalog links must stay on a deep file/product path.
// A redirect that drops the path, or lands on a homepage or country picker, fails.
import { PARTS } from "../functions/_shared/parts-catalog.js";

const HOMEPAGE = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/?)?$/i;

export function linkProblem(start, finalUrl, status) {
  let from, to;
  try { from = new URL(start); to = new URL(finalUrl); } catch (e) { return "invalid URL"; }
  if (status && (status < 200 || status >= 400) && status !== 403) return "HTTP " + status;
  const startDepth = from.pathname.split("/").filter(Boolean).length;
  const endDepth = to.pathname.split("/").filter(Boolean).length;
  if ((HOMEPAGE.test(to.pathname) || endDepth <= 2 && /^(?:[a-z]{2})$/i.test(to.pathname.split("/").filter(Boolean)[0] || "")) && startDepth > endDepth) {
    return "redirect dropped the path to a homepage";
  }
  if (/country|locale|region/i.test(to.pathname + to.search) && from.pathname !== to.pathname) return "redirect landed on a country picker";
  if (startDepth >= 2 && endDepth < 2) return "redirect dropped the file path";
  if (startDepth >= 3 && endDepth < startDepth && from.hostname !== to.hostname) return "redirect dropped the file path";
  return "";
}

export function catalogLinks() {
  const urls = new Set();
  for (const part of PARTS) {
    if (part.official_url) urls.add(part.official_url);
    for (const model of part.models || []) if (model.url) urls.add(model.url);
  }
  return [...urls];
}

async function checkOne(url) {
  const res = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": "Mozilla/5.0 EmitRunLinkCheck", Accept: "text/html" },
    signal: AbortSignal.timeout(12000)
  });
  return { url, finalUrl: res.url, status: res.status, problem: linkProblem(url, res.url, res.status) };
}

const live = process.argv.includes("--live");
if (live) {
  const links = catalogLinks();
  const failures = [];
  for (const url of links) {
    try {
      const row = await checkOne(url);
      if (row.problem) failures.push(row);
    } catch (e) {
      failures.push({ url, problem: String(e && e.message || e) });
    }
  }
  if (failures.length) {
    console.error(JSON.stringify(failures, null, 2));
    process.exit(1);
  }
  console.log("checked " + links.length + " outbound links");
}
