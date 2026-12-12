import type { Chapter, Definition, Lesson, Reason, Comparison } from '../types';
import { respirationChapter } from './respiration';
import { excretionChapter } from './excretion';
import { mcqs, trueFalse, fillBlanks } from './questions';

/**
 * Course registry. To add a chapter: create a data file exporting a `Chapter`
 * and add it to this array; add its questions to questions.ts (or a new file
 * concatenated below). Everything else (dashboard, flashcards, revision,
 * exam, progress) picks it up automatically.
 */
export const chapters: Chapter[] = [respirationChapter, excretionChapter];

export const allLessons: Lesson[] = chapters.flatMap((c) => c.lessons);

export const getLesson = (id: string) => allLessons.find((l) => l.id === id);
export const getChapter = (id: string) => chapters.find((c) => c.id === id);

export function lessonNeighbours(id: string) {
  const i = allLessons.findIndex((l) => l.id === id);
  return { prev: allLessons[i - 1], next: allLessons[i + 1] };
}

export const questionBank = { mcqs, trueFalse, fillBlanks };

export const questionsForLesson = (lessonId: string) => ({
  mcqs: mcqs.filter((q) => q.lessonId === lessonId),
  trueFalse: trueFalse.filter((q) => q.lessonId === lessonId),
  fillBlanks: fillBlanks.filter((q) => q.lessonId === lessonId),
});

export interface Tagged<T> { item: T; lesson: Lesson; chapter: Chapter }

const collect = <T,>(pick: (l: Lesson) => T[]): Tagged<T>[] =>
  chapters.flatMap((chapter) => chapter.lessons.flatMap((lesson) => pick(lesson).map((item) => ({ item, lesson, chapter }))));

export const allDefinitions = (): Tagged<Definition>[] => collect((l) => l.definitions);
export const allReasons = (): Tagged<Reason>[] => collect((l) => l.reasons);
export const allComparisons = (): Tagged<Comparison>[] => collect((l) => l.comparisons);
