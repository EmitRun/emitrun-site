// EmitRun parts catalog: the single source for /parts/ pages and GET /api/agent/parts.
// data/parts.json is generated from this file (see tests/ai-answer.test.mjs).
export const PILOT_NOTE =
  "EmitRun is an invite-only, unpaid early-access pilot. A request is an expression of interest only: no order is placed, nothing is printed or charged, and every request gets a human feasibility review.";

export const PARTS = [
  {
    slug: "appliance-knob",
    name: "Appliance knob",
    title: "Broken Dryer or Oven Knob",
    summary: "A cracked, stripped or missing knob on a dryer, oven, washing machine, hob or similar appliance.",
    keywords: ["knob", "dial", "dryer", "oven", "washing machine", "washer", "hob", "stove", "cooker", "timer knob", "control knob", "selector"],
    fit: "Knobs are usually small, rigid plastic parts, which makes them one of the most realistic parts to 3D print.",
    send: "A photo of the broken knob and of the shaft it sits on (take the broken knob off if you can), plus the appliance brand and model number from the rating label.",
    caution: "Knobs next to heat, such as oven or hob knobs, need a heat-resistant material. Say which appliance it is so this can be checked."
  },
  {
    slug: "dishwasher-rack-wheel",
    name: "Dishwasher rack wheel or clip",
    title: "Broken Dishwasher Rack Wheel",
    summary: "A dishwasher rack wheel, roller or rack clip that is cracked, worn flat or missing, so the rack no longer rolls.",
    keywords: ["dishwasher", "rack wheel", "rack roller", "rack clip", "dish rack", "wheel", "roller", "basket wheel"],
    fit: "Rack wheels and clips are small plastic parts with simple shapes, so they are often realistic to 3D print.",
    send: "A photo of the rack corner and the broken wheel or clip, with a ruler next to it if possible, plus the dishwasher brand and model number.",
    caution: "Dishwashers get hot and wet. Mention that it is for a dishwasher so a suitable material can be considered."
  },
  {
    slug: "drawer-shelf-clip",
    name: "Drawer or shelf clip",
    title: "Broken Drawer or Shelf Clip",
    summary: "A broken drawer runner clip, shelf support pin, cabinet clip or furniture connector, including many flat-pack furniture clips.",
    keywords: ["drawer", "drawer clip", "shelf", "shelf clip", "shelf pin", "shelf support", "cabinet", "runner", "flat-pack", "furniture clip", "bracket clip"],
    fit: "Clips and shelf supports are small and mostly rigid, so 3D printing is often realistic. Clips that must flex a lot may need a different material.",
    send: "A photo of the broken clip and where it sits, with a ruler or coin for scale, plus the furniture or product name and any model or article number.",
    caution: "If the clip carries heavy weight, say so, because strength and material matter."
  },
  {
    slug: "battery-cover",
    name: "Battery cover",
    title: "Lost or Broken Battery Cover",
    summary: "A lost, cracked or snapped battery cover or battery door for a remote control, toy, camera, keyboard, scale or similar device.",
    keywords: ["battery cover", "battery door", "battery lid", "remote", "remote control", "toy", "camera", "keyboard", "scale"],
    fit: "Battery covers are thin plastic parts. Many can be 3D printed, but very thin snap tabs can be fragile.",
    send: "A photo of the battery compartment without the cover, and of the cover if you still have it, plus the device brand and model number.",
    caution: "Small snap-fit tabs are the hardest part to reproduce. A photo of the compartment helps a lot."
  },
  {
    slug: "cable-hose-clip",
    name: "Cable or hose clip",
    title: "Broken Cable or Hose Clip",
    summary: "A broken cable clip, hose clip, pipe clamp, cord holder or vacuum hose clip.",
    keywords: ["cable clip", "hose clip", "hose clamp", "pipe clip", "cord holder", "cable holder", "vacuum hose", "clip", "clamp"],
    fit: "Cable and hose clips are small parts and are often realistic to 3D print.",
    send: "A photo of the broken clip and of the cable or hose it holds, with a ruler for scale, plus the product brand and model number if it belongs to an appliance.",
    caution: "Do not use a printed clip for gas lines, mains electrical safety parts or pressurised systems."
  },
  {
    slug: "small-gear-bracket",
    name: "Small gear or bracket",
    title: "Broken Small Gear or Bracket",
    summary: "A small broken plastic gear, cog, mounting bracket or holder from a printer, appliance, toy or household device.",
    keywords: ["gear", "cog", "small gear", "plastic gear", "bracket", "mount", "mounting bracket", "holder", "printer gear"],
    fit: "Small gears and brackets can often be 3D printed, but gears need accurate teeth and the right material to last.",
    send: "A photo of the broken gear or bracket, ideally with the intact part or its matching gear, plus the product brand and model number. A 3D file (STL, 3MF or STEP) helps if you have one.",
    caution: "Gears that carry high load or run at high speed may wear quickly when printed. Say what the part drives."
  }
];

export function modelSearchUrl(part) {
  return "https://www.printables.com/search/models?q=" + encodeURIComponent(part.name.toLowerCase());
}

export function partUrl(part) {
  return "https://emitrun.com/parts/" + part.slug;
}

export function publicPart(part) {
  return {
    slug: part.slug,
    name: part.name,
    summary: part.summary,
    page_url: partUrl(part),
    what_to_send: part.send,
    model_search_url: modelSearchUrl(part),
    request_url: "https://emitrun.com/#intake?tab=buyer"
  };
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "can", "get", "made", "make", "where", "how", "who", "you", "your", "near", "nearby", "local",
  "small", "plastic", "part", "parts", "broken", "broke", "break", "missing", "replacement", "replace", "repair", "fix", "printed",
  "print", "printing", "need", "want", "find", "buy", "new", "one", "that", "this", "from", "have", "has", "was", "are", "not", "any"
]);

// Returns catalog matches for a free-text query. A query with no specific part word
// (for example "where can I get a small plastic part made") returns the whole catalog.
export function searchParts(query) {
  const q = String(query || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").trim();
  if (!q) return PARTS.map((p) => ({ part: p, score: 0 }));
  const words = q.split(/\s+/).filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  if (!words.length) return PARTS.map((p) => ({ part: p, score: 0 }));
  const scored = [];
  for (const part of PARTS) {
    const hay = [part.name, part.title, part.summary, ...part.keywords].join(" ").toLowerCase();
    let score = 0;
    for (const kw of part.keywords) if (q.includes(kw)) score += 3;
    for (const w of words) if (hay.includes(w)) score += 1;
    if (score > 0) scored.push({ part, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored;
}

export function catalogJson() {
  return {
    name: "EmitRun parts catalog",
    description: "Common broken small plastic parts that can often be made nearby through EmitRun local manufacturing. " + PILOT_NOTE,
    parts: PARTS.map((p) => ({ ...publicPart(p), keywords: p.keywords }))
  };
}
