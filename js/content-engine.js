// Offline (no-AI) study content. Everything here is EXTRACTIVE: it selects,
// highlights and rearranges sentences that exist in the uploaded PDF. It never
// writes new medical statements. Arabic explanations need the optional AI
// connection (see ai-client.js) and are not produced here.

import { escapeRegExp, hashString, shuffleSeeded } from './util.js';

const STOP = new Set(`the this these those they there their it its in on of a an and or for to with by from as at is are was were be been being
examples example e.g eg i.e ie most some many all any each such other others also may can usually often which that than then when where who whose
not no only more less very both either neither into over under between within without about after before during through per
note figure fig table slide page lecture objective objectives introduction summary normally however therefore thus so but if
first second third one two three four five six seven eight nine ten type types form forms case cases patient patients level levels
cell cells cancer cancers tumor tumors tumour tumours gene genes`.split(/\s+/));

const HIGH_YIELD = [
  /\bmost (?:common|frequent|important|characteristic)\b/i, /\bcommonest\b/i, /\bhallmark\b/i, /\bcharacteri[sz]ed by\b/i,
  /\bpathognomonic\b/i, /\bassociated with\b/i, /\bcaused? by\b/i, /\bdue to\b/i, /\bresponsible for\b/i, /\bimplicated in\b/i,
  /\brisk\b/i, /\bmarker/i, /\bdiagnos/i, /\bprognos/i, /\balways\b/i, /\bnever\b/i, /\bonly\b/i, /\bexcept\b/i,
  /\bunlike\b/i, /\bwhereas\b/i, /\bversus\b|\bvs\.?\b/i, /\d+\s*%/, /\d+-fold/i, /\bfirst\b/i, /\bmajor\b/i, /\bprincipal\b/i,
  /\bkey\b/i, /\bimportant\b/i, /\bstrong(?:ly)? correlat/i, /\bprototyp/i, /\bguardian\b|\bgatekeeper\b|\bgovernor\b/i,
  /\bmutation/i, /\btranslocation/i, /\binactivat/i, /\bactivat/i, /\bloss of\b/i,
];

const LEAD_VERBS = new Set('even just mainly become becomes cause causes produce produces called termed known include includes including like its his her our your their its'.split(' '));

const CONTRAST = [/\bnot\b/i, /\bno\b/i, /\bunlike\b/i, /\bwhereas\b/i, /\bhowever\b/i, /\bbut\b/i, /\bexcept\b/i, /\brather than\b/i, /\bin contrast\b/i, /\bwhile\b/i, /\bdo(?:es)? not\b/i, /\bwithout\b/i];

const ASSOC_PATTERNS = [
  /(.{3,70}?)\s+(?:is|are|was|were|has been|have been)?\s*(associated with|linked (?:to|with)|caused by|implicated in|responsible for|seen in|found in|characteristic of|a marker (?:of|for)|marker for|used (?:for|in)|related to|leads? to|results? in)\s+(.{3,120})/i,
];

/* ---------- term extraction ---------- */

function termClass(t) {
  const l = t.toLowerCase();
  if (/(?:omas?|emia|aemia|itis|osis|syndrome|disease|cancers?|tumou?rs?|polyposis|warts?|papillomas?)$/.test(l)) return 'disease';
  if (/(?:virus|viruses|bacteria|pylori|agents?|carcinogens?|toxins?|dyes?|amines?|hydrocarbons?|radiation|rays)$/.test(l)) return 'agent';
  if (/(?:genes?|oncogenes?|proteins?|kinases?|factors?|receptors?|pathway)$/.test(l)) return 'molecule';
  if (/(?:biopsy|biopsies|staining|grading|staging|system|test|aspiration|cytology|chemistry)$/.test(l)) return 'method';
  return 'other';
}

function termKind(t) {
  if (/^[A-Z0-9][A-Z0-9\-+/]{1,}[a-z]?\d*$/.test(t) && /[A-Z]/.test(t)) return 'code';
  if (/\s/.test(t)) return 'phrase';
  return 'word';
}

export function extractTerms(text) {
  const found = [];
  const push = t => {
    t = t.replace(/^[\s,;:(]+|[\s,;:.)]+$/g, '').trim();
    // Drop leading function words/adverbs picked up by the patterns ("of x", "usually y").
    let parts = t.split(/\s+/);
    while (parts.length > 1 && (STOP.has(parts[0].toLowerCase()) || /ly$/i.test(parts[0]) || LEAD_VERBS.has(parts[0].toLowerCase()))) parts.shift();
    t = parts.join(' ');
    if (/\swith\s/i.test(t)) return;
    if (t.length < 2 || t.length > 60) return;
    const low = t.toLowerCase();
    if (STOP.has(low)) return;
    if (/^\d+$/.test(t)) return;
    if (t.split(/\s+/).every(w => STOP.has(w.toLowerCase()))) return;
    found.push(t);
  };
  // Gene/abbreviation-like codes: RAS, MYC, TP53, HPV, EBV, CD4+, BRCA1
  for (const m of text.matchAll(/\b[A-Z][A-Za-z]*[A-Z0-9][A-Z0-9\-]*\+?(?![a-z])/g)) {
    const c = m[0];
    // Skip shouted English words (DIAGNOSIS, LABORATORY); keep short codes or ones with digits/hyphens.
    if (c.length >= 2 && c.length <= 12 && (c.length <= 5 || /[\d\-+]/.test(c) || /[a-z]/.test(c))) push(c);
  }
  // Abbreviated genus names: H. pylori
  for (const m of text.matchAll(/\b[A-Z]\.\s?[a-z]{3,}\b/g)) push(m[0]);
  // Capitalised multi-word names: Burkitt lymphoma, Epstein-Barr Virus, Hodgkin lymphoma
  for (const m of text.matchAll(/\b[A-Z][a-z]+(?:[\-'][A-Za-z]+)?(?:\s(?:[a-z]+\s)?(?:lymphoma|carcinoma|sarcoma|syndrome|virus|leukemia|leukaemia|disease|polyposis|anemia|anaemia|gene|grading|system|tumou?r|biopsy|marker|pathway|factor))\b/g)) push(m[0]);
  for (const m of text.matchAll(/\b[A-Z][a-z]{2,}(?:[\s\-][A-Z][a-z]{2,})+\b/g)) push(m[0]);
  // Medical-suffix words and two-word phrases ending in them
  for (const m of text.matchAll(/\b(?:[a-z]+\s)?[a-z]{3,}(?:omas?|itis|osis|emia|aemia|plasia|genesis|ectomy|pathy|cytes?|blasts?|oncogenes?|kinases?|ases)\b/gi)) push(m[0]);
  // Content after e.g.
  for (const m of text.matchAll(/\be\.?g\.?[,:]?\s+([^,;)]{3,50})/gi)) push(m[1]);
  // Short parenthetical content (often abbreviations/definitions)
  for (const m of text.matchAll(/\(([^()]{2,40})\)/g)) if (!/^e\.?g/i.test(m[1])) push(m[1]);
  return found;
}

export function buildTermPool(lecture) {
  const pool = new Map(); // lower -> {term, kind, count, sections:Set}
  for (const s of lecture.sections) {
    const seen = new Set();
    for (const b of s.blocks) {
      for (const t of extractTerms(b.text)) {
        const k = t.toLowerCase();
        if (!pool.has(k)) pool.set(k, { term: t, kind: termKind(t), cls: termClass(t), count: 0, sections: new Set() });
        const e = pool.get(k);
        e.count++;
        if (!seen.has(k)) { e.sections.add(s.id); seen.add(k); }
      }
    }
  }
  return pool;
}

/* ---------- Stage 1: focused view ---------- */

export function scoreBlock(text, emph) {
  let score = emph ? 2 : 0;
  for (const re of HIGH_YIELD) if (re.test(text)) score += 1;
  if (text.length < 25) score -= 1;
  return score;
}

export function focusedView(section, pool) {
  const sectionTerms = termsInSection(section, pool);
  const blocks = section.blocks.map(b => ({
    ...b,
    highYield: b.type !== 'subheading' && scoreBlock(b.text, b.emph) >= 2,
  }));
  return { blocks, terms: sectionTerms, comparison: sideBySide(section) };
}

export function termsInSection(section, pool) {
  const out = [];
  const text = section.blocks.map(b => b.text).join('\n');
  for (const e of pool.values()) {
    if (!e.sections.has(section.id)) continue;
    if (e.term.length < 2) continue;
    if (new RegExp(`(^|[^A-Za-z0-9])${escapeRegExp(e.term)}(?![A-Za-z0-9])`, 'i').test(text)) out.push(e.term);
  }
  return out.sort((a, b) => b.length - a.length).slice(0, 60);
}

/**
 * When a section contains two or more sub-headings, list each sub-heading's
 * points next to each other so related categories can be compared. Points are
 * shown verbatim; nothing is paired up artificially.
 */
export function sideBySide(section) {
  const groups = [];
  let cur = null;
  for (const b of section.blocks) {
    if (b.type === 'subheading') { cur = { title: b.text, points: [] }; groups.push(cur); continue; }
    if (cur) cur.points.push(b.text);
  }
  const usable = groups.filter(g => g.points.length > 0 && g.title.length <= 70);
  if (usable.length < 2) return null;
  return usable.slice(0, 4);
}

/* ---------- Stage 2: extractive MCQs ---------- */

function sentencesOf(section) {
  const out = [];
  for (const b of section.blocks) {
    if (b.type === 'subheading') continue;
    const parts = b.text.split(/(?<=[.;])\s+(?=[A-Z])/);
    for (const p of parts) {
      const t = p.trim();
      if (t.length >= 30 && t.length <= 320) out.push({ text: t, page: b.page, emph: b.emph, block: b });
    }
  }
  return out;
}

function subheadingOf(section, block) {
  let last = null;
  for (const b of section.blocks) {
    if (b.type === 'subheading') last = b.text;
    if (b === block) return last;
  }
  return null;
}

function occurs(term, text) {
  return new RegExp(`(^|[^A-Za-z0-9])${escapeRegExp(term)}(?![A-Za-z0-9])`, 'i').test(text);
}

function blankOut(text, term) {
  const re = new RegExp(`(^|[^A-Za-z0-9])(${escapeRegExp(term)})(?![A-Za-z0-9])`, 'i');
  return text.replace(re, (m, pre) => `${pre}_____`);
}

export function generateMcqs(lecture, section, pool, { max = 6 } = {}) {
  const questions = [];
  const sentences = sentencesOf(section)
    .map(s => ({ ...s, score: scoreBlock(s.text, s.emph) }))
    .sort((a, b) => b.score - a.score);

  const poolArr = [...pool.values()];
  const usedAnswers = new Set();

  for (const s of sentences) {
    if (questions.length >= max) break;
    const candidates = poolArr
      .filter(e => occurs(e.term, s.text) && !usedAnswers.has(e.term.toLowerCase()))
      .filter(e => e.term.length >= 3 || e.kind === 'code')
      .sort((a, b) => rankAnswer(b) - rankAnswer(a));
    let made = false;
    for (const ans of candidates) {
      const distractors = pickDistractors(ans, s.text, poolArr, section, `${section.id}|${ans.term}`);
      if (distractors.length < 3) continue;
      const options = shuffleSeeded([ans.term, ...distractors], s.text + ans.term);
      const stem = blankOut(s.text, ans.term);
      if (stem === s.text) continue;
      questions.push({
        id: 'q' + hashString(section.id + '|cloze|' + s.text + '|' + ans.term),
        type: 'cloze',
        source: 'extractive',
        prompt: 'اختر ما يُكمل العبارة كما وردت في المحاضرة:',
        stem,
        options,
        correctIndex: options.indexOf(ans.term),
        explanation: null,
        sourceQuote: s.text,
        answerTerm: ans.term,
        page: s.page,
      });
      usedAnswers.add(ans.term.toLowerCase());
      made = true;
      break;
    }
    if (made) continue;
  }

  // Category question: which sub-heading does this point belong to?
  const groups = sideBySide(section);
  if (groups && questions.length < max + 2) {
    const titles = groups.map(g => g.title);
    let added = 0;
    for (const g of groups) {
      if (added >= 2) break;
      const point = g.points.find(p => p.length >= 30 && p.length <= 260 && !titles.some(t => p.includes(t)));
      if (!point) continue;
      const options = shuffleSeeded(titles, point);
      questions.push({
        id: 'q' + hashString(section.id + '|group|' + point),
        type: 'category',
        source: 'extractive',
        prompt: 'تحت أي عنوان وردت هذه النقطة في المحاضرة؟',
        stem: point,
        options,
        correctIndex: options.indexOf(g.title),
        explanation: null,
        sourceQuote: `${g.title}: ${point}`,
        answerTerm: g.title,
        page: null,
      });
      added++;
    }
  }
  return questions;
}

function rankAnswer(e) {
  let r = 0;
  if (e.kind === 'code') r += 3;
  if (e.kind === 'phrase') r += 2;
  if (e.count >= 2) r += 1;
  if (e.term.length > 40) r -= 2;
  return r;
}

function pickDistractors(ans, sentence, poolArr, section, seed) {
  const sameKind = poolArr.filter(e => e.term.toLowerCase() !== ans.term.toLowerCase() && e.kind === ans.kind && !occurs(e.term, sentence)
    && !e.term.toLowerCase().includes(ans.term.toLowerCase()) && !ans.term.toLowerCase().includes(e.term.toLowerCase()));
  const lenOk = e => Math.abs(e.term.length - ans.term.length) <= Math.max(8, ans.term.length);
  const cands = sameKind.filter(lenOk);
  const sameCls = ans.cls !== 'other' ? cands.filter(e => e.cls === ans.cls) : [];
  const rest = cands.filter(e => !sameCls.includes(e));
  const ordered = [
    ...shuffleSeeded(sameCls.filter(e => e.sections.has(section.id)), seed + 'a'),
    ...shuffleSeeded(sameCls.filter(e => !e.sections.has(section.id)), seed + 'b'),
    ...shuffleSeeded(rest.filter(e => e.sections.has(section.id)), seed + 'c'),
    ...shuffleSeeded(rest.filter(e => !e.sections.has(section.id)), seed + 'd'),
  ];
  const out = [];
  const seen = new Set();
  for (const e of ordered) {
    const k = e.term.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e.term);
    if (out.length === 3) break;
  }
  return out;
}

/* ---------- Stage 3: memorisation ---------- */

export function memorization(section, pool) {
  const sentences = sentencesOf(section).map(s => ({ ...s, score: scoreBlock(s.text, s.emph) }));
  const keyFacts = sentences.filter(s => s.score >= 2).sort((a, b) => b.score - a.score).slice(0, 8);
  if (keyFacts.length < 3) {
    for (const s of sentences.sort((a, b) => b.score - a.score)) {
      if (keyFacts.length >= 5) break;
      if (!keyFacts.includes(s)) keyFacts.push(s);
    }
  }
  const order = new Map(sentences.map((s, i) => [s.text, i]));
  keyFacts.sort((a, b) => (order.get(a.text) ?? 0) - (order.get(b.text) ?? 0));

  const associations = [];
  const seenA = new Set();
  for (const s of sentences) {
    for (const re of ASSOC_PATTERNS) {
      const m = s.text.match(re);
      if (m) {
        const a = cleanSide(m[1]);
        const b = cleanSide(m[3]);
        if (a && b && a.split(/\s+/).length <= 8 && !/^(?:of|in|to|by)\b/i.test(b) && !seenA.has(a + b)) { associations.push({ a, link: m[2], b, quote: s.text }); seenA.add(a + b); }
      }
    }
    const colon = s.text.match(/^([^:]{2,45}):\s*(.{3,140})$/);
    if (colon && !/^\d/.test(colon[1]) && !/e\.?g\.?$/i.test(colon[1]) && !seenA.has(colon[1])) { associations.push({ a: colon[1].trim(), link: ':', b: colon[2].trim(), quote: s.text }); seenA.add(colon[1]); }
  }
  for (const b of section.blocks) {
    const m = b.text.match(/^(.{2,45}?)\s*\((?:e\.?g\.?[,:]?\s*)([^)]{2,80})\)/i);
    if (m && !/^\d+[.)]/.test(m[1]) && !seenA.has(m[1])) { associations.push({ a: m[1].trim(), link: 'e.g.', b: m[2].trim(), quote: b.text }); seenA.add(m[1]); }
  }

  const confusions = [];
  const groups = sideBySide(section);
  if (groups) confusions.push({ kind: 'groups', groups });
  const contrastSentences = sentences.filter(s => CONTRAST.some(re => re.test(s.text))).slice(0, 5);
  for (const s of contrastSentences) confusions.push({ kind: 'contrast', text: s.text });
  const terms = termsInSection(section, pool);
  const similar = similarPairs(terms).slice(0, 4);
  for (const [x, y] of similar) confusions.push({ kind: 'similar', a: x, b: y });

  return { keyFacts: keyFacts.map(s => ({ text: s.text, page: s.page })), associations: associations.slice(0, 8), confusions, terms };
}

function cleanSide(t) {
  return t.replace(/^[\s,;:–\-]+|[\s,;:.–\-]+$/g, '').replace(/^(?:and|which|that|it|this|these)\s+/i, '').trim();
}

function similarPairs(terms) {
  const out = [];
  const low = terms.map(t => t.toLowerCase());
  for (let i = 0; i < terms.length; i++) {
    for (let j = i + 1; j < terms.length; j++) {
      const a = low[i], b = low[j];
      if (a === b) continue;
      const stemA = a.replace(/[^a-z]/g, '').slice(0, 6);
      const stemB = b.replace(/[^a-z]/g, '').slice(0, 6);
      const prefixPair = (a.startsWith('in') && a.slice(2) === b) || (b.startsWith('in') && b.slice(2) === a) ||
        a.replace(/^(?:in|non|anti|pro|proto-|hyper|hypo|un)/, '') === b.replace(/^(?:in|non|anti|pro|proto-|hyper|hypo|un)/, '');
      if (prefixPair || (stemA.length === 6 && stemA === stemB && a.length < 30 && b.length < 30)) out.push([terms[i], terms[j]]);
    }
  }
  return out;
}

/* ---------- rendering helper ---------- */

export function highlightTerms(escapedHtml, terms) {
  if (!terms || !terms.length) return escapedHtml;
  const sorted = [...new Set(terms)].filter(t => t.length >= 2).sort((a, b) => b.length - a.length).slice(0, 80);
  const re = new RegExp(`(^|[^A-Za-z0-9&;])(${sorted.map(t => escapeRegExp(t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))).join('|')})(?![A-Za-z0-9])`, 'gi');
  return escapedHtml.replace(re, (m, pre, term) => `${pre}<mark class="term">${term}</mark>`);
}
