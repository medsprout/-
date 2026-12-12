// PDF processing: reads an uploaded File with pdf.js (bundled locally under
// /vendor) and returns a lecture object built only from the PDF's own text.

import { itemsToLines, structureLecture } from './pdf-structure.js';
import { hashString } from './util.js';

let pdfjsPromise = null;
function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('../vendor/pdfjs/pdf.min.mjs').then(mod => {
      mod.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
      return mod;
    }).catch(err => {
      pdfjsPromise = null;
      throw new PdfReadError('تعذّر تحميل قارئ PDF المدمج (pdf.js). تأكد من فتح التطبيق عبر خادم ويب وليس كملف محلي.', err);
    });
  }
  return pdfjsPromise;
}

export class PdfReadError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'PdfReadError';
    this.cause = cause;
  }
}

const MAX_BYTES = 80 * 1024 * 1024;

export async function processPdfFile(file, onProgress = () => {}) {
  if (!file) throw new PdfReadError('لم يتم اختيار ملف.');
  const isPdfName = /\.pdf$/i.test(file.name);
  if (!isPdfName && file.type !== 'application/pdf') {
    throw new PdfReadError(`الملف "${file.name}" ليس ملف PDF.`);
  }
  if (file.size === 0) throw new PdfReadError(`الملف "${file.name}" فارغ.`);
  if (file.size > MAX_BYTES) throw new PdfReadError(`الملف "${file.name}" أكبر من الحد المسموح (80MB).`);

  onProgress({ phase: 'loading', ratio: 0 });
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const head = String.fromCharCode(...data.slice(0, 1024));
  if (!head.includes('%PDF')) throw new PdfReadError(`الملف "${file.name}" لا يحتوي على ترويسة PDF صالحة (قد يكون تالفاً).`);

  let doc;
  try {
    doc = await pdfjs.getDocument({ data, isEvalSupported: false, disableFontFace: true }).promise;
  } catch (err) {
    if (err && err.name === 'PasswordException') {
      throw new PdfReadError(`الملف "${file.name}" محمي بكلمة مرور ولا يمكن قراءته.`, err);
    }
    throw new PdfReadError(`تعذّرت قراءة "${file.name}": الملف تالف أو بصيغة غير مدعومة.`, err);
  }

  const pages = [];
  let totalChars = 0;
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const lines = itemsToLines(content.items);
      totalChars += lines.reduce((a, l) => a + l.text.length, 0);
      pages.push({ num: n, lines });
      page.cleanup();
      onProgress({ phase: 'extracting', ratio: n / doc.numPages, page: n, pages: doc.numPages });
    }
  } catch (err) {
    throw new PdfReadError(`حدث خطأ أثناء استخراج النص من "${file.name}".`, err);
  } finally {
    doc.destroy();
  }

  if (totalChars < 40) {
    throw new PdfReadError(`لا يحتوي "${file.name}" على نص قابل للاستخراج. يبدو أنه ملف ممسوح ضوئياً (صور فقط)، والتطبيق لا يجري OCR.`);
  }

  onProgress({ phase: 'structuring', ratio: 1 });
  const { sections, stats } = structureLecture(pages);
  if (!sections.length) throw new PdfReadError(`لم يُعثر على أقسام قابلة للدراسة في "${file.name}".`);

  const firstText = pages.slice(0, 2).map(p => p.lines.map(l => l.text).join(' ')).join(' ').slice(0, 2000);
  return {
    id: 'L' + hashString(file.name + '|' + file.size + '|' + firstText),
    name: file.name.replace(/\.pdf$/i, ''),
    fileName: file.name,
    fileSize: file.size,
    pageCount: pages.length,
    addedAt: Date.now(),
    stats,
    sections,
  };
}
