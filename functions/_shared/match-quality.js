// Match quality checks shared by photo, voice and typed part search.
// 1. Not-a-part: a picture, costume, toy or other object that is not a broken household part.
// 2. One clarifying question when the best matches are close together.
// Unsafe parts are handled first by functions/_shared/safety.js.
import { PARTS } from "./parts-catalog.js";

export const NOT_PART_MESSAGE = "This doesn't look like a broken household part, so we won't guess a match. If a part is broken or missing, describe it in a few words, for example \"broken drawer clip\", and we'll look again.";

const DEPICTION = /\b(?:cartoon|illustration|illustrated|drawing|drawn|sketch|painting|artwork|clipart|clip art|meme|comic|anime|graphic design|logo)\b/i;
const COSTUME = /\b(?:santa(?: claus)?|costume|cosplay|halloween mask|fancy dress)\b/i;
const LIVING_OR_SCENE = /\b(?:selfie|portrait|person|people|man|woman|child|baby face|dog|cat|animal|landscape|scenery|food|meal|plate of)\b/i;
const WHOLE_ITEM = /\b(?:shirt|t-shirt|dress|shoe|shoes|sneaker|jacket|trousers|pants|poster|painting|book|magazine)\b/i;

const PART_WORDS = /\b(?:knob|clip|hook|hinge|bracket|cover|cap|lid|wheel|gear|buckle|latch|handle|mount|holder|adapter|adaptor|spacer|glide|pin|catch|nozzle|stand|foot|feet|slider|roller|grommet|bushing|spacer|plug|strainer|guard|clamp|connector|coupler|end cap|finial|pull|knobs|clips|hooks)\b/i;

export function notAPart(text) {
  const t = String(text || "");
  if (!t.trim()) return null;
  const depiction = DEPICTION.test(t);
  const costume = COSTUME.test(t);
  const scene = LIVING_OR_SCENE.test(t) || WHOLE_ITEM.test(t);
  if (!depiction && !costume && !scene) return null;
  // A drawing of a real part can still name the part. Only reject when no part word is present.
  if (PART_WORDS.test(t) && !costume && !depiction) return null;
  if (PART_WORDS.test(t) && (costume || depiction)) {
    // "santa ... hook" would be odd; costume/illustration without a broken-part context still isn't a part
    // unless the text also says broken, missing, cracked or replacement.
    if (/\b(?:broken|missing|cracked|snapped|replacement|repair)\b/i.test(t)) return null;
  }
  return { code: "not_a_part", title: "This doesn't look like a broken part", message: NOT_PART_MESSAGE };
}

function labelOf(m) {
  return String((m && (m.name || m.title)) || "").replace(/^Broken |^Lost or Broken |^Lost /i, "").trim();
}

// One multiple-choice question when the top results are close or confidence is low.
// ranked: [{ slug, title, name?, score? }] best first.
export function clarifyingQuestion(ranked, { lowConfidence = false } = {}) {
  const list = (ranked || []).filter((m) => m && m.slug).slice(0, 3);
  if (list.length < 2) return null;
  const s0 = Number(list[0].score);
  const s1 = Number(list[1].score);
  const close = Number.isFinite(s0) && Number.isFinite(s1) && Math.abs(s0 - s1) <= Math.max(0.04, Math.abs(s0) * 0.12);
  if (!close && !lowConfidence) return null;
  const options = list.map((m) => ({ slug: m.slug, label: labelOf(m) || m.slug }));
  const names = options.map((o) => o.label.toLowerCase());
  const question = "Which is closest: " + names.slice(0, -1).join(", ") + ", or " + names[names.length - 1] + "?";
  return { question, options, none: "None of these" };
}

export function partBySlug(slug) {
  return PARTS.find((p) => p.slug === slug) || null;
}
