# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Medical students at جامعة العميد (Al-Ameed University) taking the General Surgery
(الجراحة العامة) course. The author is one of these students; the page is shared
with classmates via a link. Content and interface are Arabic, right-to-left.

## Product Purpose

A single-page Arabic study resource for the General Surgery course. It serves
three jobs at once: learning the material from scratch during the course, quick
reference to specific topics and terms, and exam revision with self-testing.
Success is a classmate being able to understand a lecture, look something up
fast, and check their recall — all in one page, on phone or laptop.

## Operating Context

Used by students on their own devices (phones and laptops) while studying and
revising, often close to exam time. Opened from a shared link; no login. Read in
Arabic, right-to-left.

## Capabilities and Constraints

- Detailed per-lecture explanations covering the course (lectures 1–7+:
  metabolic response to injury, fluids & nutrition, bowel resection, early
  trauma assessment, cysts/ulcers/fistula, abdominal incisions & sutures, …).
- Flashcards (بطاقات) for memorization.
- A quiz / exam mode (اختبار) with questions and an end-of-test result screen.
- Search (بحث) across the content.
- Light and dark theme toggle.
- Fully Arabic and right-to-left (`dir="rtl"`, `lang="ar"`).
- Delivered as a single self-contained static HTML file (no build, no backend),
  so it can be hosted anywhere or opened directly.

## Evidence on Hand

- Real, authored lecture content lives in `index 2.html` (the General Surgery
  lectures, flashcards, and quiz questions). This content is the core asset and
  must be preserved exactly in any future work.

## Product Principles

- **Arabic-first, RTL-first.** Arabic reading is the primary experience, not an
  afterthought; layout, typography, and interactions must respect RTL.
- **One page, three jobs.** Learn, reference, and self-test coexist without the
  student leaving the page or losing their place.
- **Works for a student under pressure.** Fast to open, easy to scan, usable on
  a phone the night before an exam.
- **Content is the product.** The lecture text and questions are authored and
  final; design serves comprehension and recall, never competes with the content.

## Accessibility & Inclusion

Must remain fully usable right-to-left in Arabic. Dark mode is provided for
low-light, long study sessions. Legibility of dense Arabic medical text at
comfortable sizes is a priority.
