export function shuffle<T>(arr: readonly T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
/** Western → Arabic-Indic digits (used for UI numbers). */
export const ar = (n: number | string) => String(n).replace(/\d/g, (d) => AR_DIGITS[+d]);

export const pct = (a: number, b: number) => (b === 0 ? 0 : Math.round((a / b) * 100));

/** Normalise Arabic text for lenient answer comparison. */
export function normalizeArabic(s: string) {
  return s
    .trim()
    .replace(/[ً-ْـ]/g, '') // tashkeel + tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/^ال/, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export const formatTime = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${ar(String(m).padStart(2, '0'))}:${ar(String(s).padStart(2, '0'))}`;
};

export const formatDate = (ts: number) =>
  new Date(ts).toLocaleDateString('ar-IQ', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export function gradeLabel(p: number) {
  if (p >= 90) return { label: 'ممتاز', tone: 'success' };
  if (p >= 80) return { label: 'جيد جداً', tone: 'success' };
  if (p >= 70) return { label: 'جيد', tone: 'info' };
  if (p >= 50) return { label: 'مقبول', tone: 'warn' };
  return { label: 'يحتاج مراجعة', tone: 'danger' };
}

/** "19–20" → "ص ١٩–٢٠" (printed pages); "PDF ص16–17" → "صفحات الملف ١٦–١٧". */
export const pagesLabel = (pages: string) =>
  pages.startsWith('PDF') ? `صفحات الملف ${ar(pages.replace(/^PDF ص/, ''))}` : `ص ${ar(pages)}`;
