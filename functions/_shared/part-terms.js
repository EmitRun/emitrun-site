// Hidden plain-words to canonical part terms. Buyers never see these labels.
import { PART_TERMS } from "./part-terms-data.js";

export const PART_TERM_VERSION = PART_TERMS.version;
export const PART_TERM_LANGS = PART_TERMS.languages;

const FIT = new Set(PART_TERMS.fit_classes);
const TERMS = PART_TERMS.terms;
const BY_ID = Object.fromEntries(TERMS.map((t) => [t.id, t]));

const LANG_HINTS = {
  es: ["el", "la", "los", "las", "del", "una", "uno", "que", "para", "rueda", "tornillo", "lavavajillas", "cajon", "cajón"],
  fr: ["le", "la", "les", "des", "une", "pour", "avec", "vis", "tiroir", "lave", "vaisselle", "charniere", "charnière"],
  id: ["yang", "dan", "untuk", "dari", "pada", "dengan", "roda", "sekrup", "laci", "mesin", "piring", "pintu", "kecil", "belakang", "di", "bawah", "keranjang"]
};

function fold(text) {
  return String(text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_/]+/g, " ")
    .replace(/[^\p{L}\p{N}\s-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectLanguage(text) {
  const raw = String(text || "");
  if (/[\u4e00-\u9fff]/.test(raw)) return "zh";
  if (/[\u0900-\u097f]/.test(raw)) return "hi";
  if (/[\u0600-\u06ff]/.test(raw)) return "ar";
  const folded = fold(raw);
  const words = folded.split(" ").filter(Boolean);
  const scores = { es: 0, fr: 0, id: 0 };
  for (const [lang, hints] of Object.entries(LANG_HINTS)) {
    scores[lang] = words.filter((w) => hints.includes(w)).length;
  }
  if (/\b(une|des|les|pour|avec|dans|sous|qui|tourne|four|piece|charniere)\b/.test(folded) || /[àâçéèêëîïôùûüœ]/i.test(raw)) scores.fr += 2;
  if (/\b(el|los|las|del|una|lavavajillas|tornillo|cesta)\b/.test(folded) || /[ñ¿¡]/i.test(raw)) scores.es += 2;
  if (/\b(yang|dan|untuk|dari|dengan|roda|sekrup|pintu|kecil|belakang)\b/.test(folded)) scores.id += 2;
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  if (best[1] > 0) return best[0];
  for (const term of TERMS) {
    for (const lang of PART_TERM_LANGS) {
      if (lang === "en") continue;
      const bag = [...(term.synonyms[lang] || []), ...(term.phrases[lang] || []), ...(term.misspellings[lang] || [])];
      if (bag.some((item) => fold(item) === folded || (fold(item).length >= 6 && folded.includes(fold(item))))) return lang;
    }
  }
  return "en";
}

function containsPhrase(folded, phrase) {
  if (!phrase) return false;
  if (/[a-z0-9]/i.test(phrase)) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(?:^|\\s)" + escaped + "(?:\\s|$)").test(folded);
  }
  return folded.includes(phrase);
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let left = i - 1;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, left + cost);
      left = tmp;
    }
  }
  return prev[b.length];
}

function fuzzyLimit(word) {
  if (word.length <= 4) return 0;
  if (word.length <= 7) return 1;
  return 2;
}

function phrasesFor(term, lang) {
  const langs = PART_TERM_LANGS;
  const out = [];
  for (const code of langs) {
    for (const list of [term.phrases[code], term.synonyms[code], term.misspellings[code]]) {
      for (const item of list || []) out.push({ text: item, lang: code, folded: fold(item) });
    }
  }
  out.sort((a, b) => b.folded.length - a.folded.length);
  return out;
}

function scoreTerm(query, folded, lang, term) {
  let best = 0;
  let matched = "";
  for (const phrase of phrasesFor(term, lang)) {
    if (!phrase.folded) continue;
    if (folded === phrase.folded) return { score: 0.98, matched: phrase.text };
    if (phrase.folded.length >= 6 && containsPhrase(folded, phrase.folded)) {
      const score = Math.min(0.96, 0.72 + phrase.folded.length / 80);
      if (score > best) {
        best = score;
        matched = phrase.text;
      }
      continue;
    }
    const qWords = folded.split(" ").filter((w) => w.length > 2);
    const pWords = phrase.folded.split(" ").filter((w) => w.length > 2);
    if (!pWords.length) continue;
    let hits = 0;
    for (const pw of pWords) {
      if (qWords.some((qw) => qw === pw || (fuzzyLimit(pw) && levenshtein(qw, pw) <= fuzzyLimit(pw)))) hits++;
    }
    if (hits === pWords.length && pWords.length >= 2) {
      const score = 0.8;
      if (score > best) {
        best = score;
        matched = phrase.text;
      }
    } else if (pWords.length === 1 && qWords.some((qw) => levenshtein(qw, pWords[0]) <= fuzzyLimit(pWords[0]) && fuzzyLimit(pWords[0]) > 0)) {
      if (0.62 > best) {
        best = 0.62;
        matched = phrase.text;
      }
    }
  }
  return { score: best, matched };
}

function languageFromMatch(text, matched) {
  const guessed = detectLanguage(text);
  if (guessed !== "en") return guessed;
  const folded = fold(matched);
  if (!folded) return guessed;
  for (const term of TERMS) {
    for (const lang of PART_TERM_LANGS) {
      if (lang === "en") continue;
      const bag = [...(term.synonyms[lang] || []), ...(term.phrases[lang] || [])].map(fold);
      if (bag.includes(folded)) return lang;
    }
  }
  return guessed;
}

export function matchPartTerms(text, { limit = 5 } = {}) {
  const query = String(text || "").trim();
  const folded = fold(query);
  if (!folded) return { language: detectLanguage(query), matches: [] };
  const ranked = [];
  for (const term of TERMS) {
    const hit = scoreTerm(query, folded, "en", term);
    if (hit.score >= 0.6) {
      ranked.push({
        id: term.id,
        canonical: term.canonical,
        category: term.category,
        fit: FIT.has(term.fit) ? term.fit : "free",
        confidence: Math.round(hit.score * 1000) / 1000,
        matched: hit.matched
      });
    }
  }
  ranked.sort((a, b) => b.confidence - a.confidence || String(b.matched || "").length - String(a.matched || "").length);
  const language = languageFromMatch(query, ranked[0] && ranked[0].matched);
  return { language, matches: ranked.slice(0, limit) };
}

export function bestPartTerm(text) {
  return matchPartTerms(text, { limit: 1 }).matches[0] || null;
}

export function expandSearchQuery(text) {
  const original = String(text || "").trim();
  if (!original) return original;
  const hit = bestPartTerm(original);
  if (!hit || hit.confidence < 0.7) return original;
  const extra = [hit.canonical, hit.id.replace(/_/g, " ")].join(" ");
  if (fold(original).includes(fold(hit.canonical))) return original + " " + extra;
  return original + " " + extra;
}

export function canonicalSearchText(text) {
  const original = String(text || "").trim();
  const hit = bestPartTerm(original);
  if (!hit || hit.confidence < 0.7) return original;
  const latin = /[a-z]/i.test(original);
  if (!latin) return hit.canonical;
  return original + " " + hit.canonical;
}

export function termFitClass(text) {
  const hit = bestPartTerm(text);
  return hit ? hit.fit : null;
}

export function tieBreakByTerms(labels, context) {
  const ctx = bestPartTerm(context);
  const scored = (labels || []).map((label, index) => {
    const hit = bestPartTerm(label);
    let score = hit ? hit.confidence : 0;
    if (ctx && hit && hit.id === ctx.id) score += 0.2;
    return { label, index, score, term: hit };
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored;
}

export function partTermById(id) {
  return BY_ID[id] || null;
}

export function partTermCounts() {
  const counts = { terms: TERMS.length };
  for (const lang of PART_TERM_LANGS) {
    counts[lang] = TERMS.reduce((n, t) => n + (t.synonyms[lang] || []).length + (t.phrases[lang] || []).length + (t.misspellings[lang] || []).length, 0);
  }
  return counts;
}
