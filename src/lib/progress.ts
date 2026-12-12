import { useSyncExternalStore } from 'react';

/**
 * Local progress store (localStorage). A tiny external store consumed with
 * useSyncExternalStore so every component re-renders on change.
 */

export type QuizMode = 'lesson' | 'practice' | 'exam' | 'revision';

export interface QuizRecord {
  id: string;
  mode: QuizMode;
  date: number;
  score: number;
  total: number;
  /** Lessons covered by this attempt. */
  lessonIds: string[];
  durationSec?: number;
}

export interface QuestionStat {
  correct: number;
  wrong: number;
  last: boolean;
  lessonId: string;
}

export interface ProgressState {
  version: 1;
  theme?: 'light' | 'dark';
  fontScale: number;
  completed: Record<string, number>;
  visited: Record<string, number>;
  lastLesson?: string;
  quizzes: QuizRecord[];
  questions: Record<string, QuestionStat>;
  /** Flashcard id → 'known' | 'review'. */
  cards: Record<string, 'known' | 'review'>;
  /** Revision items the student bookmarked. */
  saved: Record<string, number>;
}

const KEY = 'bio5:progress:v1';

const initial = (): ProgressState => ({
  version: 1,
  fontScale: 1,
  completed: {},
  visited: {},
  quizzes: [],
  questions: {},
  cards: {},
  saved: {},
});

function load(): ProgressState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return initial();
    return { ...initial(), ...JSON.parse(raw) };
  } catch {
    return initial();
  }
}

let state: ProgressState = load();
const listeners = new Set<() => void>();

function set(updater: (s: ProgressState) => ProgressState) {
  state = updater(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full or unavailable – keep in memory */
  }
  listeners.forEach((l) => l());
}

// Keep tabs in sync.
window.addEventListener('storage', (e) => {
  if (e.key === KEY) {
    state = load();
    listeners.forEach((l) => l());
  }
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useProgress(): ProgressState {
  return useSyncExternalStore(subscribe, () => state);
}

export const getProgress = () => state;

export const actions = {
  setTheme(theme: 'light' | 'dark') {
    set((s) => ({ ...s, theme }));
    document.documentElement.dataset.theme = theme;
  },
  setFontScale(fontScale: number) {
    set((s) => ({ ...s, fontScale }));
  },
  visitLesson(id: string) {
    set((s) => ({ ...s, lastLesson: id, visited: { ...s.visited, [id]: Date.now() } }));
  },
  toggleComplete(id: string) {
    set((s) => {
      const completed = { ...s.completed };
      if (completed[id]) delete completed[id];
      else completed[id] = Date.now();
      return { ...s, completed };
    });
  },
  markComplete(id: string) {
    set((s) => (s.completed[id] ? s : { ...s, completed: { ...s.completed, [id]: Date.now() } }));
  },
  recordAnswer(qid: string, lessonId: string, correct: boolean) {
    set((s) => {
      const prev = s.questions[qid] ?? { correct: 0, wrong: 0, last: false, lessonId };
      return {
        ...s,
        questions: {
          ...s.questions,
          [qid]: { lessonId, correct: prev.correct + (correct ? 1 : 0), wrong: prev.wrong + (correct ? 0 : 1), last: correct },
        },
      };
    });
  },
  recordQuiz(rec: Omit<QuizRecord, 'id' | 'date'>) {
    set((s) => ({
      ...s,
      quizzes: [...s.quizzes, { ...rec, id: Math.random().toString(36).slice(2), date: Date.now() }].slice(-200),
    }));
  },
  setCard(id: string, value: 'known' | 'review' | null) {
    set((s) => {
      const cards = { ...s.cards };
      if (value) cards[id] = value;
      else delete cards[id];
      return { ...s, cards };
    });
  },
  resetCards(ids: string[]) {
    set((s) => {
      const cards = { ...s.cards };
      ids.forEach((id) => delete cards[id]);
      return { ...s, cards };
    });
  },
  toggleSaved(id: string) {
    set((s) => {
      const saved = { ...s.saved };
      if (saved[id]) delete saved[id];
      else saved[id] = Date.now();
      return { ...s, saved };
    });
  },
  exportData() {
    return JSON.stringify(state, null, 2);
  },
  importData(json: string) {
    const parsed = JSON.parse(json);
    if (parsed?.version !== 1) throw new Error('bad file');
    set(() => ({ ...initial(), ...parsed }));
    if (parsed.theme) document.documentElement.dataset.theme = parsed.theme;
  },
  reset() {
    const theme = state.theme;
    set(() => ({ ...initial(), theme }));
  },
};

/** Per-lesson accuracy derived from question stats (latest answer per question). */
export function lessonAccuracy(s: ProgressState) {
  const map: Record<string, { correct: number; total: number }> = {};
  for (const st of Object.values(s.questions)) {
    const e = (map[st.lessonId] ??= { correct: 0, total: 0 });
    e.total += 1;
    if (st.last) e.correct += 1;
  }
  return map;
}
