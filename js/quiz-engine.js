// Quiz logic: question sets per section, answer evaluation, score tracking and
// the mistakes queue. Pure state transitions on the progress object; the UI
// decides when to persist.

import { generateMcqs } from './content-engine.js';

/**
 * Returns the questions for a section. AI questions (if the user generated them
 * with a connected AI key) replace the extractive set; otherwise the extractive
 * generator builds cloze/category questions from the PDF's own sentences.
 */
export function questionsFor(lecture, section, pool, aiQuestions) {
  if (aiQuestions && aiQuestions.length) return aiQuestions;
  return generateMcqs(lecture, section, pool);
}

export function ensureQuizState(sectionProgress) {
  if (!sectionProgress.quiz) sectionProgress.quiz = { answers: {}, index: 0 };
  return sectionProgress.quiz;
}

export function submitAnswer(progress, { lectureId, sectionId, sectionTitle, lectureName, question, chosenIndex }) {
  const sp = progress.lectures[lectureId].sections[sectionId];
  const quiz = ensureQuizState(sp);
  const correct = chosenIndex === question.correctIndex;
  const first = !quiz.answers[question.id];
  quiz.answers[question.id] = { chosen: chosenIndex, correct, at: Date.now() };
  if (first) {
    progress.stats.answered++;
    if (correct) progress.stats.correct++;
    const ls = progress.lectures[lectureId].stats || (progress.lectures[lectureId].stats = { answered: 0, correct: 0 });
    ls.answered++;
    if (correct) ls.correct++;
  }
  const key = `${lectureId}::${question.id}`;
  if (!correct) {
    progress.mistakes[key] = {
      key, lectureId, sectionId, sectionTitle, lectureName,
      question: snapshot(question), chosenIndex, resolved: false, at: Date.now(),
      attempts: (progress.mistakes[key]?.attempts || 0) + 1,
    };
  }
  return correct;
}

export function retryMistake(progress, key, chosenIndex) {
  const m = progress.mistakes[key];
  if (!m) return null;
  const correct = chosenIndex === m.question.correctIndex;
  m.attempts = (m.attempts || 1) + 1;
  m.lastChosen = chosenIndex;
  if (correct) { m.resolved = true; m.resolvedAt = Date.now(); }
  progress.stats.reviewAnswered = (progress.stats.reviewAnswered || 0) + 1;
  if (correct) progress.stats.reviewCorrect = (progress.stats.reviewCorrect || 0) + 1;
  return correct;
}

export function openMistakes(progress, lectureId = null) {
  return Object.values(progress.mistakes)
    .filter(m => !m.resolved && (!lectureId || m.lectureId === lectureId))
    .sort((a, b) => a.at - b.at);
}

export function sectionQuizSummary(sectionProgress, questions) {
  const answers = sectionProgress?.quiz?.answers || {};
  let answered = 0, correct = 0;
  for (const q of questions) {
    const a = answers[q.id];
    if (a) { answered++; if (a.correct) correct++; }
  }
  return { answered, correct, total: questions.length, done: answered >= questions.length };
}

function snapshot(q) {
  return {
    id: q.id, type: q.type, source: q.source, prompt: q.prompt, stem: q.stem, options: q.options.slice(),
    correctIndex: q.correctIndex, explanation: q.explanation || null, sourceQuote: q.sourceQuote || null,
    answerTerm: q.answerTerm || null, page: q.page ?? null,
  };
}
