# أحياء الخامس الإعدادي — التنفس والإخراج

An interactive Arabic (RTL) Biology learning platform for Iraqi 5th Preparatory
students (الخامس الإعدادي), built from the supplied PDF of Chapter 2 (التنفس
والتبادل الغازي) and Chapter 3 (الإخراج).

## Run

```bash
npm install
npm run dev        # development server
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build
```

The build is fully static (`base: './'`), so `dist/` can be hosted anywhere or
opened from a sub-path. Progress is stored in the browser's `localStorage`.

### GitHub Pages

`.github/workflows/deploy.yml` builds the app and deploys it to GitHub Pages on
every push to `main` (or manually from the Actions tab). One-time setup: in the
repository's **Settings → Pages**, set **Source** to **GitHub Actions**.

## Features

| Area | What it does |
| --- | --- |
| **الرئيسية** (dashboard) | Overall completion, resume button, chapters, quick tools, weak topics |
| **الدروس** | 12 lessons in 2 chapters. Each has objectives, an introduction, step-by-step sections, definitions, علل questions (answer hidden until revealed), comparison tables, original figures with zoom, a summary, a practice quiz and fill-in-the-blanks |
| **تدريب الاختيارات** | MCQ / true-false / mixed / "my previous mistakes", chosen by lesson; instant feedback with explanation, score, retry of wrong answers only, keyboard shortcuts (1–4, Enter) |
| **البطاقات التعليمية** | Three decks (definitions, English→Arabic terms, علل Q&A), 3-D flip, "known / needs review", shuffle, filter by lesson, keyboard support |
| **محاكي الامتحان** | Timed exam drawn evenly from selected lessons; question map, flag for review, submit confirmation, auto-submit when time runs out; results with per-lesson and per-type analysis, recommendations, review of wrong answers |
| **مركز المراجعة** | Definitions (with self-test mode), علل, comparisons, fill-in-the-blank, true/false, starred items; search and chapter filter |
| **تقدّمي** | Completion, accuracy, weak topics (< 70 % after ≥ 3 answers), score trend, quiz history, export/import/reset |

Also included: dark mode (remembers your choice, defaults to the system setting), font-size control, responsive layout with a
mobile bottom bar, print styles, and reduced-motion support.

## Content integrity

* Every lesson block is labelled **من المنهج** (restates the supplied PDF, with
  page references) or **شرح إضافي** (a supplementary explanation, analogy or
  summary table written for this platform).
* Figures marked **شكل من المصدر** are cropped from the PDF (`public/figures/`).
* All MCQ / true-false / fill-in questions were **written for this platform**
  from the PDF content. They are labelled as practice questions and are **not**
  official Ministry of Education questions.

### Notes on the source PDF

* The PDF is a scanned set of teacher notes. Pages 10–15 repeat pages 19–24 and
  were treated as duplicates.
* Chapter 3 in the supplied PDF ends after insects/spiders. Excretion in
  vertebrates/humans is not included because it is not in the source.
* The source wording is kept as given, including the statement that reduced
  haemoglobin returns to the lungs "عن طريق الأوردة الرئوية" (Lesson 8). Teachers
  may wish to check this against the official textbook.

## Architecture

```
src/
  types.ts              content model (Chapter → Lesson → Section → Block)
  data/
    respiration.ts      Chapter 2 content
    excretion.ts        Chapter 3 content
    questions.ts        practice question bank (mcq, tf, fill)
    index.ts            course registry + helpers
  lib/
    progress.ts         localStorage store (useSyncExternalStore)
    router.ts           tiny hash router
    utils.ts            shuffle, Arabic digits, answer normalisation…
  components/           Layout, Content cards, QuizRunner, FillBlank, LessonPicker, Icon
  pages/                Dashboard, Course, Lesson, Practice, Flashcards, Exam, Revision, Progress
```

The only runtime dependencies are React and a self-hosted Arabic font
(IBM Plex Sans Arabic).

### Adding a chapter

1. Create `src/data/<chapter>.ts` that exports a `Chapter` object. Lessons are
   made of `sections` → `blocks` (`text`, `list`, `steps`, `definition`,
   `reason`, `figure`, `table`, `analogy`, `note`, `flow`), each with a
   `source` of `'book'` or `'extra'`.
2. Add it to the `chapters` array in `src/data/index.ts`.
3. Add questions to `src/data/questions.ts`, using the new lesson ids.
4. Put any figures in `public/figures/`.

The dashboard, flashcards, revision center, exam and progress pages pick up the
new chapter automatically.
