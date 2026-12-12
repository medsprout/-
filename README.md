# Pathology Study Desk

A browser app for studying **your own** pathology lecture PDFs section by section.
No lecture content ships with the app: every explanation, question and summary is built at runtime from the PDFs you upload.

## Running

**Hosted on claude.ai:** published as a private artifact (the owner can share it from its page). There, AI uses the viewer's own Claude account (the page asks once for permission), so no API key is needed.

**Self-hosted:**

The app is static HTML + ES modules, so it has to be served over HTTP (opening `index.html` as a `file://` URL will not load the modules or the PDF worker):

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

It also works as-is on GitHub Pages or any static host.

## What it does

| Area | How it works |
|---|---|
| PDF upload | Drag and drop several PDFs at once. Text is extracted **in the browser** with pdf.js (bundled in `vendor/pdfjs`); files are never uploaded anywhere. Corrupt, password-protected, non-PDF and scanned (image-only) files each show a clear error. |
| Structuring | Slide titles and sub-headings are detected from font face/size. Repeated headers and page numbers are removed, wrapped lines are re-joined, and the lecture is split into short sections. The original wording is kept. |
| Stage 1 – Focused Explanation | The section's original text with key terms highlighted, auto-flagged high-yield lines (★), and a side-by-side table when the section has several sub-headings. |
| Stage 2 – MCQ Quiz | One question at a time. The answer is hidden until you submit, then the correct option and the source sentence (with page number) are shown. Offline questions are fill-in-the-blank (the blanked term and the distractors are terms from the same lecture) or "which heading does this point belong to?". |
| Stage 3 – Memorization | Key sentences, detected associations ("associated with", "caused by", "e.g."...), contrast/negation sentences and look-alike terms to watch out for, plus your own notes. |
| Stage 4 – Completion | Mark the section done and move to the next one. |
| Progress | Current lecture, section and stage, completed/total sections, per-lecture and overall percentages, MCQ score. All of it is calculated from saved answers and completions. |
| Review Mistakes | Every wrong answer is queued. Answer it correctly in a review session and it is resolved. |
| Persistence | Lectures and AI output are kept in IndexedDB, progress and settings in localStorage. Progress can be exported and imported as JSON. |

## AI (optional) and its limits

There are two ways to get AI:
1. **Inside claude.ai** (the published artifact): Claude answers through the viewer's own account. No key is needed.
2. **Self-hosted**: enter an Anthropic API key in Settings (below).

**Without AI the app does not write Arabic explanations.** It shows the lecture's own text, organised and highlighted, and builds its questions and summaries only from sentences in the PDF.

The simplified Arabic explanation, the written comparison tables, MCQs with Arabic explanations and the Arabic memorization sheet need an Anthropic API key, which you enter in **Settings**:

- The key is used straight from your browser through the official Anthropic SDK (bundled in `vendor/anthropic-sdk.mjs`). Usage is billed to your account. By default the key is kept for the current tab only; you can opt in to remembering it.
- AI features turn on only after **Save & test connection** succeeds.
- Only the current section's text is sent. The model is told to use that text only and to keep English medical terms.
- A generated MCQ is dropped if its quoted source sentence cannot be found in the section text.

## Code layout

```
index.html
css/styles.css
js/app.js            UI: routing, rendering, events
js/pdf-processor.js  PDF loading/extraction (pdf.js) and read errors
js/pdf-structure.js  Pure text-to-sections structuring
js/content-engine.js Offline extractive study content (terms, high-yield lines, MCQs, memorization)
js/quiz-engine.js    Answers, scoring, mistakes queue
js/study-state.js    Progress model and derived statistics
js/ai-client.js      Optional Claude API integration
js/storage.js        IndexedDB / localStorage persistence
js/util.js           Helpers
vendor/              pdf.js 4.10 and the Anthropic TypeScript SDK (browser bundle), with their licenses
```
