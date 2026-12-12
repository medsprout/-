// Optional AI integration (Claude API, called directly from the browser with a
// key the user enters). Nothing here runs unless a key is configured and a
// connection test has succeeded. All prompts restrict the model to the text of
// the user's own uploaded section; generated MCQs are additionally checked so
// that their quoted source sentence actually occurs in that section.

import { normalizeForMatch, hashString } from './util.js';

let AnthropicCtor = null;
async function sdk() {
  if (!AnthropicCtor) AnthropicCtor = (await import('../vendor/anthropic-sdk.mjs')).default;
  return AnthropicCtor;
}

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (أعلى جودة)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (أسرع)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (الأرخص)' },
];

export class AiError extends Error {
  constructor(message, code) { super(message); this.name = 'AiError'; this.code = code; }
}

const SYSTEM = `You are a pathology study assistant for an Arabic-speaking medical student.
STRICT RULES:
- Use ONLY the lecture text supplied inside <section_text>. Do not add facts, numbers, examples, mechanisms or associations that are not stated there, even if you know them to be true.
- If something is unclear or missing in the text, do not fill the gap; leave it out.
- Write explanations in simple Modern Standard Arabic, but keep every medical term, gene, disease, drug, abbreviation and classification name in English exactly as written in the lecture.
- Preserve the lecture's own terminology and the order in which it presents ideas.
- Focus on high-yield, exam-relevant points.`;

async function client(settings) {
  if (!settings.apiKey) throw new AiError('لم يتم إدخال مفتاح API.', 'no_key');
  const Anthropic = await sdk();
  return new Anthropic({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
}

function textOf(response) {
  if (response.stop_reason === 'refusal') throw new AiError('رفض النموذج هذا الطلب. جرّب قسماً آخر أو استخدم الوضع غير المعتمد على AI.', 'refusal');
  if (response.stop_reason === 'max_tokens') throw new AiError('انقطع رد النموذج قبل اكتماله (تجاوز الحد الأقصى). حاول مجدداً.', 'max_tokens');
  return response.content.filter(b => b.type === 'text').map(b => b.text).join('');
}

/* ---- Provider 1: Claude through the claude.ai artifact host (no key needed) ---- */

let hostPromise = null;
export const host = { sample: null, declined: false, checked: false };

/** Resolves the host's `sample` function when this page runs inside a Claude viewer, else null. */
export function detectHost() {
  if (!hostPromise) {
    hostPromise = (async () => {
      try {
        if (!window.claude || typeof window.claude.use !== 'function') return null;
        const s = await Promise.race([window.claude.use('sample'), new Promise(r => setTimeout(() => r(null), 15000))]);
        return typeof s === 'function' ? s : null;
      } catch { return null; }
    })().then(s => { host.sample = s; host.checked = true; return s; });
  }
  return hostPromise;
}

const HOST_GONE = new Set(['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed']);

async function callHost({ prompt, schema }) {
  const full = `${SYSTEM}\n\n${prompt}\n\nReply with ONLY one JSON value (no prose, no Markdown) that matches this JSON Schema:\n${JSON.stringify(schema)}`;
  try {
    return await host.sample.json(full, { modelTier: 'default' });
  } catch (e) {
    const code = e && e.code;
    if (HOST_GONE.has(code)) { host.declined = true; throw new AiError('لم يُسمح باستخدام Claude لهذه الصفحة. يمكنك السماح به عند الضغط على زر التوليد مرة أخرى بعد إعادة تحميل الصفحة.', 'host_unavailable'); }
    if (code === 'rate_limited') throw new AiError(e.reason === 'usage_limit' ? 'وصلت إلى حد الاستخدام في حسابك على Claude. حاول لاحقاً.' : 'طلبات كثيرة في وقت قصير. انتظر قليلاً ثم أعد المحاولة.', 'rate_limited');
    if (code === 'refused') throw new AiError('رفض Claude هذا الطلب.', 'refusal');
    if (code === 'invalid_json') throw new AiError('أعاد Claude رداً بصيغة غير صالحة. حاول مرة أخرى.', 'bad_json');
    if (code === 'prompt_too_large') throw new AiError('نص القسم أطول من المسموح.', 'too_large');
    if (code === 'session_expired') throw new AiError('انتهت جلستك على claude.ai. سجّل الدخول من جديد.', 'session');
    if (code === 'cancelled') throw new AiError('أُلغي الطلب.', 'cancelled');
    throw new AiError('تعذّر الحصول على رد من Claude. حاول مرة أخرى.', 'upstream');
  }
}

/** Which provider will answer: the claude.ai host if available, else a verified API key, else none. */
export function activeProvider(settings) {
  if (host.sample && !host.declined) return 'host';
  if (settings.apiKey && settings.aiVerified) return 'key';
  return null;
}

/* ---- Provider 2: the user's own Anthropic API key (standalone hosting) ---- */

async function call(settings, { prompt, schema, maxTokens = 16000 }) {
  if (activeProvider(settings) === 'host') return callHost({ prompt, schema });
  const Anthropic = await sdk();
  const c = await client(settings);
  const params = {
    model: settings.model || 'claude-opus-5-5',
    max_tokens: maxTokens,
    system: SYSTEM,
    messages: [{ role: 'user', content: prompt }],
    output_config: { effort: 'medium', ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  };
  try {
    const res = await c.beta.messages.create(params);
    const text = textOf(res);
    if (!schema) return text;
    try { return JSON.parse(text); } catch { throw new AiError('أعاد النموذج بيانات بصيغة غير صالحة.', 'bad_json'); }
  } catch (err) {
    throw mapError(err, Anthropic);
  }
}

function mapError(err, Anthropic) {
  if (err instanceof AiError) return err;
  if (Anthropic && err instanceof Anthropic.AuthenticationError) return new AiError('مفتاح API غير صالح (401).', 'auth');
  if (Anthropic && err instanceof Anthropic.PermissionDeniedError) return new AiError('المفتاح لا يملك صلاحية لهذا النموذج (403).', 'permission');
  if (Anthropic && err instanceof Anthropic.NotFoundError) return new AiError('النموذج المختار غير متاح لهذا الحساب (404).', 'not_found');
  if (Anthropic && err instanceof Anthropic.RateLimitError) return new AiError('تم تجاوز حد الطلبات. انتظر قليلاً ثم أعد المحاولة (429).', 'rate_limit');
  if (Anthropic && err instanceof Anthropic.BadRequestError) return new AiError('رفض الخادم الطلب: ' + (err.message || '400'), 'bad_request');
  if (Anthropic && err instanceof Anthropic.APIConnectionError) return new AiError('تعذّر الاتصال بخادم Anthropic. تحقق من الإنترنت.', 'connection');
  if (Anthropic && err instanceof Anthropic.APIError) return new AiError('خطأ من الخادم: ' + (err.message || err.status), 'api');
  return new AiError('خطأ غير متوقع: ' + (err?.message || err), 'unknown');
}

export async function testConnection(settings) {
  const Anthropic = await sdk();
  const c = await client(settings);
  try {
    const res = await c.messages.create({
      model: settings.model || 'claude-opus-5-5',
      max_tokens: 64,
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: 'Reply with the single word OK.' }],
    });
    return textOf(res).trim().length > 0;
  } catch (err) {
    throw mapError(err, Anthropic);
  }
}

function sectionBlock(lecture, section) {
  return `Lecture: ${lecture.name}\nSection title: ${section.title}\nPages: ${section.pageFrom}-${section.pageTo}\n<section_text>\n${section.text}\n</section_text>`;
}

const STR = { type: 'string' };
const STR_ARR = { type: 'array', items: STR };

const EXPLAIN_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['points', 'table', 'high_yield'],
  properties: {
    points: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['heading', 'explanation'], properties: { heading: STR, explanation: STR } },
    },
    table: {
      type: 'object', additionalProperties: false,
      required: ['useful', 'title', 'headers', 'rows'],
      properties: { useful: { type: 'boolean' }, title: STR, headers: STR_ARR, rows: { type: 'array', items: STR_ARR } },
    },
    high_yield: STR_ARR,
  },
};

export async function explainSection(settings, lecture, section) {
  const prompt = `${sectionBlock(lecture, section)}

Task: produce a focused explanation of THIS section only.
- "points": 3-8 short points. "heading" = the lecture's own English sub-topic wording; "explanation" = 1-3 simple Arabic sentences explaining it, keeping English terms.
- "table": set useful=true only if the text itself contrasts two or more items (types, categories, mechanisms). Headers and cells may mix Arabic and the lecture's English terms; every cell must be supported by the text. If not useful, useful=false and empty arrays.
- "high_yield": 2-6 exam-relevant facts in Arabic (with English terms), each directly stated in the text.`;
  const out = await call(settings, { prompt, schema: EXPLAIN_SCHEMA });
  const t = out && out.table && typeof out.table === 'object' ? out.table : {};
  return {
    points: arr(out?.points).filter(p => p && typeof p === 'object').map(p => ({ heading: str(p.heading), explanation: str(p.explanation) })),
    table: { useful: !!t.useful, title: str(t.title), headers: arr(t.headers).map(str), rows: arr(t.rows).map(r => arr(r).map(str)) },
    high_yield: arr(out?.high_yield).map(str),
    model: modelLabel(settings), at: Date.now(),
  };
}

const MCQ_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['questions'],
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['stem', 'options', 'correct_index', 'explanation', 'source_quote'],
        properties: { stem: STR, options: STR_ARR, correct_index: { type: 'integer' }, explanation: STR, source_quote: STR },
      },
    },
  },
};

export async function generateQuestions(settings, lecture, section) {
  const prompt = `${sectionBlock(lecture, section)}

Task: write 5 single-best-answer MCQs testing high-yield facts from THIS section only.
- Stem and options in English using the lecture's exact terminology (the Arabic explanation is separate).
- Exactly 4 options; exactly one is correct according to the text. Distractors must be plausible terms that also appear in this lecture section where possible; never make a distractor that the text says is also correct.
- "correct_index" is 0-based.
- "explanation": 1-2 concise Arabic sentences (English terms kept) saying why the answer is correct, based on the text.
- "source_quote": copy, word for word, the sentence or bullet from <section_text> that proves the answer.`;
  const out = await call(settings, { prompt, schema: MCQ_SCHEMA });
  const hay = normalizeForMatch(section.text);
  const valid = [];
  let rejected = 0;
  for (const q of arr(out?.questions)) {
    if (!q || typeof q !== 'object') { rejected++; continue; }
    q.options = arr(q.options).map(str);
    q.stem = str(q.stem); q.source_quote = str(q.source_quote); q.explanation = str(q.explanation);
    const ok = Array.isArray(q.options) && q.options.length === 4 && Number.isInteger(q.correct_index) &&
      q.correct_index >= 0 && q.correct_index < 4 && q.stem && q.source_quote &&
      quoteFound(hay, q.source_quote) && new Set(q.options.map(o => o.trim().toLowerCase())).size === 4;
    if (!ok) { rejected++; continue; }
    valid.push({
      id: 'qa' + hashString(section.id + '|' + q.stem),
      type: 'ai', source: 'ai', prompt: '', stem: q.stem, options: q.options,
      correctIndex: q.correct_index, explanation: q.explanation, sourceQuote: q.source_quote, page: null,
    });
  }
  return { questions: valid, rejected, model: modelLabel(settings), at: Date.now() };
}

function quoteFound(normalizedHay, quote) {
  const q = normalizeForMatch(quote);
  if (q.length < 12) return false;
  if (normalizedHay.includes(q)) return true;
  // Allow small differences from line re-joining: require 85% of quote words, in a window.
  const words = q.split(' ');
  const hits = words.filter(w => w.length > 2 && normalizedHay.includes(w)).length;
  const sig = words.filter(w => w.length > 2).length || 1;
  return hits / sig >= 0.9 && normalizedHay.includes(words.slice(0, 4).join(' '));
}

const MEMO_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['summary', 'associations', 'confusions'],
  properties: {
    summary: STR_ARR,
    associations: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['a', 'b', 'note'], properties: { a: STR, b: STR, note: STR } } },
    confusions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['a', 'b', 'difference'], properties: { a: STR, b: STR, difference: STR } } },
  },
};

export async function memorizeSection(settings, lecture, section) {
  const prompt = `${sectionBlock(lecture, section)}

Task: build a memorization sheet for THIS section only.
- "summary": 4-8 very short essential facts (Arabic with English terms), each stated in the text.
- "associations": pairs the text explicitly links (e.g. agent -> tumour, gene -> function). "a" and "b" in English as written; "note" = short Arabic hint. Empty if none.
- "confusions": pairs of items in the text that students commonly mix up, with the difference in Arabic as stated by the text. Empty if the text gives no basis.`;
  const out = await call(settings, { prompt, schema: MEMO_SCHEMA });
  return {
    summary: arr(out?.summary).map(str),
    associations: arr(out?.associations).filter(x => x && typeof x === 'object').map(x => ({ a: str(x.a), b: str(x.b), note: str(x.note) })),
    confusions: arr(out?.confusions).filter(x => x && typeof x === 'object').map(x => ({ a: str(x.a), b: str(x.b), difference: str(x.difference) })),
    model: modelLabel(settings), at: Date.now(),
  };
}

function arr(v) { return Array.isArray(v) ? v : []; }
function str(v) { return v == null ? '' : String(v); }
function modelLabel(settings) { return activeProvider(settings) === 'host' ? 'Claude (claude.ai)' : settings.model; }
