# Pathology Study Desk

Study your own pathology lecture PDFs one section at a time. The app builds everything from the files you upload. The code contains no lecture content.

## Run it

**On claude.ai:** the app is published as a private artifact. Share it from its page on claude.ai. Inside that viewer, AI uses your own Claude account, and the page asks for permission the first time.

**Self-hosted:** the app is plain HTML and JavaScript modules, so serve it over HTTP. Opening `index.html` straight from disk won't work, because the browser blocks the modules and the PDF worker.

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. So far I've tested it only on that local server and inside the claude.ai viewer.

## How a lecture is studied

Each lecture is split into sections. Each section has four stages:

1. **Focused explanation.** The section's original text, with key terms highlighted. High-yield lines are starred (★). If a section has several sub-headings, their points appear side by side.
2. **MCQ quiz.** One question at a time. The answer stays hidden until you submit. Then you see the correct option, the lecture sentence it came from, and its page number.
3. **Memorization.** Key sentences, associations such as "associated with" or "caused by", contrasts that are easy to mix up, and a box for your own notes.
4. **Completion.** Mark the section done and move on.

The dashboard shows the current lecture, section and stage. It also shows completed sections out of the total, and a percentage for each lecture and overall. Wrong answers go into a review queue. Answer one correctly in a review session and it leaves the queue.

PDFs are read in the browser with pdf.js. Corrupt, password-protected, non-PDF and scanned files each get a clear error. The app doesn't run OCR, so scanned pages won't work.

## Without AI

The app shows the lecture's own text, organized and highlighted. Its questions come from sentences in the PDF: fill-in-the-blank items, and "which heading does this point belong to?" items. The wrong options are terms from the same lecture, so some questions will be weaker than others.

Arabic explanations, comparison tables, AI-written questions and memorization summaries need AI.

## With AI

On claude.ai, AI uses your own account. Self-hosted, enter an Anthropic API key in Settings. The browser calls the API with the official SDK, and usage is billed to your key. By default the key is kept only for the current tab.

Only the current section's text is sent. The model is told to use that text alone and to keep English medical terms. A generated question is dropped if its quoted sentence doesn't appear in the section.

## Code layout

```
index.html
css/styles.css
js/app.js            UI: routing, rendering, events
js/pdf-processor.js  PDF loading and extraction (pdf.js), read errors
js/pdf-structure.js  Turns extracted text into sections
js/content-engine.js Offline study content: terms, high-yield lines, questions, memorization
js/quiz-engine.js    Answers, scoring, mistakes queue
js/study-state.js    Progress model and derived statistics
js/ai-client.js      Optional Claude integration
js/storage.js        IndexedDB and localStorage persistence
js/util.js           Helpers
vendor/              pdf.js 4.10 and the Anthropic SDK browser bundle, with their licenses
```
