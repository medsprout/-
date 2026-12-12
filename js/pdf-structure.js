// Pure functions that turn raw pdf.js text items into an ordered lecture
// structure (sections -> blocks). The original wording is preserved: lines are
// only re-joined where the PDF wrapped them, and bullet symbols are removed.
// No DOM access here, so it can be unit-tested outside the browser.

import { hashString } from './util.js';

const BULLET_SYMBOL = /^[•▪▫●○■□◦‣⁃➢➤►▶➔→·∙✓✔*]\s*/;
const DASH_BULLET = /^[\-–—]\s+/;
const NUMBERED = /^(?:\d{1,2}|[a-hA-H]|[ivxIVX]{1,4})[.)]\s*/;
const SENTENCE_END = /[.:;?!)\]]$/;


export function itemsToLines(items) {
  // items: pdf.js TextItem objects { str, transform, width, height, hasEOL }
  const lines = [];
  let cur = null;
  const flush = () => {
    if (cur) {
      const text = cur.text.replace(/\s+/g, ' ').trim();
      if (text) {
        let font = '', best = -1;
        for (const [f, n] of Object.entries(cur.fonts)) if (n > best) { font = f; best = n; }
        lines.push({ text, size: round1(cur.maxSize), y: cur.y, font });
      }
    }
    cur = null;
  };
  for (const it of items) {
    if (!it || typeof it.str !== 'string') continue;
    const tr = it.transform || [1, 0, 0, 1, 0, 0];
    const size = Math.abs(it.height) || Math.hypot(tr[2], tr[3]) || 10;
    const x = tr[4];
    const y = tr[5];
    const str = it.str;
    if (str.trim() === '') {
      if (cur && str.length) cur.text += ' ';
      if (it.hasEOL) flush();
      continue;
    }
    if (cur && Math.abs(y - cur.y) > Math.max(2, Math.min(size, cur.maxSize) * 0.45)) flush();
    if (!cur) {
      cur = { text: str, y, maxSize: size, xEnd: x + (it.width || 0), fonts: {} };
    } else {
      const gap = x - cur.xEnd;
      const needSpace = !/\s$/.test(cur.text) && !/^\s/.test(str) && gap > size * 0.12;
      cur.text += (needSpace ? ' ' : '') + str;
      cur.maxSize = Math.max(cur.maxSize, size);
      cur.xEnd = x + (it.width || 0);
    }
    cur.fonts[it.fontName || ''] = (cur.fonts[it.fontName || ''] || 0) + str.trim().length;
    if (it.hasEOL) flush();
  }
  flush();
  return lines;
}

function round1(n) { return Math.round(n * 2) / 2; }

function normLine(t) { return t.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim(); }

function weightedMode(pairs) {
  const w = new Map();
  for (const [k, n] of pairs) w.set(k, (w.get(k) || 0) + n);
  let best = null, bestW = -1;
  for (const [k, n] of w) if (n > bestW) { best = k; bestW = n; }
  return { value: best, weights: w };
}

function repeatedLines(pages) {
  if (pages.length < 4) return new Set();
  const counts = new Map();
  for (const p of pages) {
    const seen = new Set(p.lines.map(l => normLine(l.text)));
    for (const k of seen) counts.set(k, (counts.get(k) || 0) + 1);
  }
  const out = new Set();
  for (const [k, c] of counts) if (c >= 3 && c / pages.length >= 0.3 && k.length < 110) out.add(k);
  return out;
}

function isBulletLine(t) { return BULLET_SYMBOL.test(t) || DASH_BULLET.test(t) || NUMBERED.test(t); }
function isSymbolBullet(t) { return BULLET_SYMBOL.test(t) || DASH_BULLET.test(t); }

function stripBulletSymbol(t) { return t.replace(BULLET_SYMBOL, '').replace(DASH_BULLET, ''); }

/**
 * Analyse fonts across the document: which font is the body font, which fonts
 * are used for slide titles (mostly as the first line of a page) and which are
 * emphasis fonts (bold/colored runs used for sub-headings and key points).
 */
function analyseFonts(pages) {
  const charPairs = [];
  const firstLineCount = new Map();
  const lineCount = new Map();
  for (const p of pages) {
    p.lines.forEach((l, i) => {
      charPairs.push([l.font, l.text.length]);
      lineCount.set(l.font, (lineCount.get(l.font) || 0) + 1);
      if (i === 0) firstLineCount.set(l.font, (firstLineCount.get(l.font) || 0) + 1);
    });
  }
  const { value: bodyFont, weights } = weightedMode(charPairs);
  const total = [...weights.values()].reduce((a, b) => a + b, 0) || 1;
  const titleFonts = new Set();
  const emphasisFonts = new Set();
  for (const [font, chars] of weights) {
    if (font === bodyFont) continue;
    const firsts = firstLineCount.get(font) || 0;
    const lines = lineCount.get(font) || 1;
    if (firsts >= 2 && firsts / lines >= 0.5) titleFonts.add(font);
    else if (chars / total < 0.4) emphasisFonts.add(font);
  }
  return { bodyFont, titleFonts, emphasisFonts };
}

/**
 * pages: [{ num, lines: [{text,size,font}] }]
 * returns { sections, stats }
 */
export function structureLecture(pages, { maxSectionChars = 2200, minSectionChars = 450 } = {}) {
  const repeated = repeatedLines(pages);
  const fonts = analyseFonts(pages);

  const sections = [];
  let current = null;
  const newSection = (title, page) => {
    current = { title, pageFrom: page, pageTo: page, blocks: [] };
    sections.push(current);
  };
  const chars = () => (current ? sectionChars(current) : 0);

  for (const page of pages) {
    const lines = page.lines.filter(l => {
      const t = l.text.trim();
      if (!t) return false;
      if (/^\d{1,3}$/.test(t)) return false; // bare page numbers
      if (/^page\s*\d+(\s*(of|\/)\s*\d+)?$/i.test(t)) return false;
      return !repeated.has(normLine(t));
    });
    const pageBody = weightedMode(lines.map(l => [l.size, l.text.length])).value || 12;
    let prevWasTitle = false;
    lines.forEach((l, idx) => {
      const t = l.text.trim();
      const words = t.split(/\s+/).length;
      const shortish = t.length <= 110 && words <= 14;
      const startsCap = /^(?:[A-Z0-9(]|[IVX]+\.)/.test(t);
      const isTitle = shortish && !isSymbolBullet(t) &&
        (fonts.titleFonts.has(l.font) || l.size >= pageBody * 1.25);
      const emph = fonts.emphasisFonts.has(l.font) || fonts.titleFonts.has(l.font) || l.size >= pageBody * 1.1;
      const isSub = !isTitle && emph && shortish && startsCap && !isSymbolBullet(t) && !/[,;]$/.test(t) &&
        !(NUMBERED.test(t) && words > 9) &&
        !(current && current.blocks.length && lastOpen(current, page.num)) &&
        !(NUMBERED.test(t) && current && introducesList(current, page.num));

      if (isTitle) {
        if (prevWasTitle && current) current.title += ' ' + t;
        else if (current && current.blocks.length === 0) current.title += ' — ' + t;
        else newSection(t, page.num);
        prevWasTitle = true;
        return;
      }
      prevWasTitle = false;
      if (isSub && idx === 0 && (!current || chars() >= minSectionChars)) {
        newSection(t.replace(/:$/, ''), page.num);
        return;
      }
      if (!current) newSection(pages[0] && page.num === pages[0].num ? 'Introduction' : t, page.num);
      current.pageTo = page.num;
      if (isSub) {
        current.blocks.push({ type: 'subheading', text: t.replace(/:$/, '').trim(), page: page.num });
        return;
      }
      addLine(current, t, page.num, emph);
    });
  }

  // Clean up: drop empty sections, merge tiny ones, split huge ones.
  const cleaned = sections.filter(s => s.blocks.length > 0);
  const merged = [];
  for (const s of cleaned) {
    const prev = merged[merged.length - 1];
    if (prev && sectionChars(s) < minSectionChars * 0.6 && sectionChars(prev) + sectionChars(s) <= maxSectionChars) {
      prev.blocks.push({ type: 'subheading', text: s.title, page: s.pageFrom });
      prev.blocks.push(...s.blocks);
      prev.pageTo = Math.max(prev.pageTo, s.pageTo);
    } else {
      merged.push(s);
    }
  }
  if (merged.length > 1 && sectionChars(merged[0]) < minSectionChars * 0.6) {
    const [first, second] = merged;
    second.blocks.unshift({ type: 'subheading', text: second.title, page: second.pageFrom });
    second.blocks.unshift(...first.blocks);
    second.title = first.title;
    second.pageFrom = first.pageFrom;
    merged.shift();
  }
  const final = [];
  for (const s of merged) {
    if (sectionChars(s) <= maxSectionChars) { final.push(s); continue; }
    const parts = [];
    let part = [];
    let size = 0;
    for (const b of s.blocks) {
      const overflow = size + b.text.length > maxSectionChars * 0.7 && size > maxSectionChars * 0.35;
      const goodBreak = b.type === 'subheading' && size > maxSectionChars * 0.4;
      if (overflow || goodBreak) {
        parts.push(part); part = []; size = 0;
      }
      part.push(b); size += b.text.length;
    }
    if (part.length) parts.push(part);
    parts.forEach((blocks, i) => final.push({
      title: parts.length > 1 ? `${s.title} (${i + 1}/${parts.length})` : s.title,
      pageFrom: blocks[0].page, pageTo: blocks[blocks.length - 1].page, blocks,
    }));
  }

  // The opening section of a lecture usually holds the title page / objectives;
  // name it plainly instead of after a speaker or institution line.
  if (final.length && final[0].pageFrom === pages[0]?.num) {
    const hasObj = final[0].blocks.some(b => /^objectives?\b/i.test(b.text));
    final[0].title = hasObj ? 'Introduction & Objectives' : 'Introduction';
  }

  final.forEach((s, i) => {
    s.index = i;
    s.id = 's' + hashString(i + '|' + s.title + '|' + s.blocks.map(b => b.text).join('\n').slice(0, 400));
    s.blocks.forEach(b => { delete b.open; });
    s.text = sectionPlainText(s);
  });

  return {
    sections: final,
    stats: { pages: pages.length, removedRepeatedLines: repeated.size, titleFonts: fonts.titleFonts.size, emphasisFonts: fonts.emphasisFonts.size },
  };
}

function introducesList(section, page) {
  // A numbered emphasised line right after "...include:" is a list item, not a heading.
  for (let i = section.blocks.length - 1; i >= 0; i--) {
    const b = section.blocks[i];
    if (b.type === 'subheading' || b.page !== page) return false;
    if (b.type === 'bullet' && NUMBERED.test(b.text)) continue;
    return /:$/.test(b.text.trim());
  }
  return false;
}

function lastOpen(section, page) {
  const prev = section.blocks[section.blocks.length - 1];
  return prev && prev.page === page && prev.type !== 'subheading' && (prev.open || !SENTENCE_END.test(prev.text));
}

function addLine(section, text, page, emph) {
  const blocks = section.blocks;
  const prev = blocks[blocks.length - 1];
  const startsLower = /^[a-z(\[,;–\-&]/.test(text);
  if (isBulletLine(text) && !(prev && prev.open)) {
    const clean = stripBulletSymbol(text).trim();
    const numberedOnly = /^(?:\d{1,2}|[a-hA-H]|[ivxIVX]{1,4})[.)]$/.test(clean);
    blocks.push({ type: 'bullet', text: clean, page, level: DASH_BULLET.test(text) ? 2 : 1, open: numberedOnly, emph: !!emph });
    return;
  }
  if (prev && prev.type !== 'subheading' && prev.page === page) {
    if (prev.open || !SENTENCE_END.test(prev.text) || startsLower) {
      prev.text = joinWrapped(prev.text, text);
      prev.open = false;
      return;
    }
  }
  blocks.push({ type: 'text', text, page, emph: !!emph });
}

function joinWrapped(a, b) {
  if (/[A-Za-z]-$/.test(a) && /^[a-z]/.test(b)) return a + b;
  return a + ' ' + b;
}

function sectionChars(s) { return s.blocks.reduce((n, b) => n + b.text.length, 0); }

export function sectionPlainText(s) {
  return s.blocks.map(b => {
    if (b.type === 'subheading') return `\n## ${b.text}`;
    if (b.type === 'bullet') return `${b.level === 2 ? '  ' : ''}- ${b.text}`;
    return b.text;
  }).join('\n').trim();
}
