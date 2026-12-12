/**
 * Content model for the course.
 *
 * `source` distinguishes material taken from the supplied curriculum PDF ("book")
 * from explanations written for this platform ("extra"). Every lesson block
 * carries one of the two so the UI can label it clearly.
 */
export type Source = 'book' | 'extra';

export type Block =
  | { kind: 'text'; source: Source; text: string; title?: string }
  | { kind: 'list'; source: Source; title?: string; items: string[]; ordered?: boolean }
  | { kind: 'steps'; source: Source; title?: string; steps: string[] }
  | { kind: 'definition'; termId: string }
  | { kind: 'reason'; reasonId: string }
  | { kind: 'figure'; figureId: string }
  | { kind: 'table'; tableId: string }
  | { kind: 'analogy'; text: string }
  | { kind: 'note'; source: Source; text: string }
  | { kind: 'flow'; source: Source; title?: string; nodes: string[] };

export interface Definition {
  id: string;
  term: string;
  en?: string;
  text: string;
}

/** A "give reasons" (علل) question from the source. */
export interface Reason {
  id: string;
  q: string;
  a: string;
}

export interface Comparison {
  id: string;
  /** Defaults to 'book'. 'extra' = summary table organised for this platform. */
  source?: Source;
  title: string;
  headers: string[];
  rows: string[][];
}

export interface Figure {
  id: string;
  src: string;
  caption: string;
  /** Explanation of what the figure shows (supplementary). */
  explain: string;
  /** Figure reproduced from the PDF? */
  original: boolean;
}

export interface Section {
  title: string;
  blocks: Block[];
}

export interface Lesson {
  id: string;
  chapterId: string;
  title: string;
  /** Pages in the source PDF (printed page numbers where available). */
  pages: string;
  minutes: number;
  objectives: string[];
  intro: string;
  sections: Section[];
  definitions: Definition[];
  reasons: Reason[];
  comparisons: Comparison[];
  figures: Figure[];
  summary: string[];
}

export interface Chapter {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  icon: string;
  color: string;
  lessons: Lesson[];
}

export interface MCQ {
  id: string;
  lessonId: string;
  type: 'mcq';
  q: string;
  options: string[];
  answer: number;
  explain: string;
}

export interface TrueFalse {
  id: string;
  lessonId: string;
  type: 'tf';
  q: string;
  answer: boolean;
  /** Correction / explanation, shown after answering. */
  explain: string;
}

export interface FillBlank {
  id: string;
  lessonId: string;
  type: 'fill';
  /** Sentence containing "____" where the answer goes. */
  q: string;
  answer: string;
  /** Accepted alternative spellings. */
  accept?: string[];
}

export type Question = MCQ | TrueFalse;
