// Study state: the single source of truth for progress. Every number shown in
// the UI (percentages, counts, current stage) is derived from this object.

import { progressStore } from './storage.js';

export const STAGES = [
  { n: 1, key: 'explain', label: 'الشرح المركّز', en: 'Focused Explanation' },
  { n: 2, key: 'quiz', label: 'اختبار MCQ', en: 'MCQ Quiz' },
  { n: 3, key: 'memorize', label: 'الحفظ والتثبيت', en: 'Memorization' },
  { n: 4, key: 'complete', label: 'الإنهاء', en: 'Completion' },
];

function emptyProgress() {
  return { version: 1, currentLectureId: null, lectures: {}, mistakes: {}, stats: { answered: 0, correct: 0 }, updatedAt: Date.now() };
}

export class StudyState {
  constructor() {
    this.progress = progressStore.load() || emptyProgress();
    if (!this.progress.stats) this.progress.stats = { answered: 0, correct: 0 };
    if (!this.progress.mistakes) this.progress.mistakes = {};
    this.listeners = new Set();
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  save() {
    this.progress.updatedAt = Date.now();
    const ok = progressStore.save(this.progress);
    this.listeners.forEach(fn => fn());
    return ok;
  }

  /** Make sure progress entries exist for a lecture and drop entries for sections that no longer exist. */
  syncLecture(lecture) {
    const lp = this.progress.lectures[lecture.id] || (this.progress.lectures[lecture.id] = { currentSection: 0, sections: {}, stats: { answered: 0, correct: 0 } });
    for (const s of lecture.sections) if (!lp.sections[s.id]) lp.sections[s.id] = { stage: 1, maxStage: 1, completed: false };
    if (lp.currentSection >= lecture.sections.length) lp.currentSection = 0;
    return lp;
  }

  forgetLecture(lectureId) {
    delete this.progress.lectures[lectureId];
    for (const [k, m] of Object.entries(this.progress.mistakes)) if (m.lectureId === lectureId) delete this.progress.mistakes[k];
    if (this.progress.currentLectureId === lectureId) this.progress.currentLectureId = null;
    this.save();
  }

  resetLecture(lecture) {
    const lp = this.progress.lectures[lecture.id];
    if (lp) {
      // Remove this lecture's contribution to global score.
      this.progress.stats.answered = Math.max(0, this.progress.stats.answered - (lp.stats?.answered || 0));
      this.progress.stats.correct = Math.max(0, this.progress.stats.correct - (lp.stats?.correct || 0));
    }
    delete this.progress.lectures[lecture.id];
    for (const [k, m] of Object.entries(this.progress.mistakes)) if (m.lectureId === lecture.id) delete this.progress.mistakes[k];
    this.syncLecture(lecture);
    this.save();
  }

  resetAll() {
    this.progress = emptyProgress();
    this.save();
  }

  lectureProgress(lecture) {
    const lp = this.progress.lectures[lecture.id];
    const total = lecture.sections.length;
    const completed = lp ? lecture.sections.filter(s => lp.sections[s.id]?.completed).length : 0;
    return { total, completed, remaining: total - completed, percent: total ? Math.round((completed / total) * 100) : 0 };
  }

  overall(lectures) {
    let total = 0, completed = 0;
    for (const l of lectures) { const p = this.lectureProgress(l); total += p.total; completed += p.completed; }
    return { total, completed, percent: total ? Math.round((completed / total) * 100) : 0 };
  }

  sectionState(lectureId, sectionId) {
    return this.progress.lectures[lectureId]?.sections?.[sectionId];
  }

  setCurrent(lecture, sectionIndex) {
    const lp = this.syncLecture(lecture);
    lp.currentSection = Math.max(0, Math.min(sectionIndex, lecture.sections.length - 1));
    this.progress.currentLectureId = lecture.id;
    this.save();
  }

  setStage(lecture, sectionIndex, stage) {
    const lp = this.syncLecture(lecture);
    const s = lecture.sections[sectionIndex];
    const sp = lp.sections[s.id];
    sp.stage = Math.max(1, Math.min(4, stage));
    sp.maxStage = Math.max(sp.maxStage || 1, sp.stage);
    lp.currentSection = sectionIndex;
    this.progress.currentLectureId = lecture.id;
    this.save();
  }

  markCompleted(lecture, sectionIndex, completed = true) {
    const lp = this.syncLecture(lecture);
    const sp = lp.sections[lecture.sections[sectionIndex].id];
    sp.completed = completed;
    sp.completedAt = completed ? Date.now() : null;
    if (completed) { sp.stage = 4; sp.maxStage = 4; }
    this.save();
  }

  /** First not-completed section of a lecture (or the current one if all done). */
  nextIncompleteIndex(lecture) {
    const lp = this.syncLecture(lecture);
    const start = lp.currentSection || 0;
    const n = lecture.sections.length;
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n;
      if (!lp.sections[lecture.sections[i].id].completed) return i;
    }
    return -1;
  }

  /** Where "Continue Review" should go: current lecture if unfinished, else first unfinished lecture. */
  continueTarget(lectures) {
    if (!lectures.length) return null;
    const ordered = [...lectures];
    const cur = ordered.findIndex(l => l.id === this.progress.currentLectureId);
    if (cur > 0) ordered.unshift(...ordered.splice(cur, 1));
    for (const l of ordered) {
      const idx = this.nextIncompleteIndex(l);
      if (idx >= 0) return { lecture: l, sectionIndex: idx };
    }
    return null;
  }

  setNote(lectureId, sectionId, text) {
    const sp = this.sectionState(lectureId, sectionId);
    if (!sp) return;
    sp.note = text;
    this.save();
  }

  exportJson() { return JSON.stringify(this.progress, null, 2); }

  importJson(json) {
    const data = JSON.parse(json);
    if (!data || typeof data !== 'object' || !data.lectures || !data.stats) throw new Error('ملف التقدم غير صالح.');
    this.progress = { ...emptyProgress(), ...data };
    this.save();
  }
}
