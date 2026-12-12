import { useEffect, useMemo, useRef, useState } from 'react';
import type { Question } from '../types';
import { Icon } from './Icon';
import { actions, type QuizMode } from '../lib/progress';
import { ar, gradeLabel, pct, shuffle } from '../lib/utils';
import { getLesson } from '../data';
import { ProgressRing } from './Content';

/** A question prepared for display: MCQ options shuffled, TF mapped to options. */
export interface Prepared {
  q: Question;
  options: string[];
  correct: number;
}

export function prepare(questions: Question[]): Prepared[] {
  return questions.map((q) => {
    if (q.type === 'tf') return { q, options: ['صح', 'خطأ'], correct: q.answer ? 0 : 1 };
    const order = shuffle(q.options.map((_, i) => i));
    return { q, options: order.map((i) => q.options[i]), correct: order.indexOf(q.answer) };
  });
}

export function explanationOf(p: Prepared) {
  return p.q.explain;
}

const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ'];

interface Props {
  questions: Question[];
  mode: QuizMode;
  title?: string;
  onExit?: () => void;
  exitLabel?: string;
}

/** Practice quiz with instant feedback, explanation, score and review. */
export function QuizRunner(props: Props) {
  const [run, setRun] = useState({ pool: props.questions, round: 0 });
  return (
    <QuizSession
      key={run.round}
      {...props}
      questions={run.pool}
      onRestart={(pool) => setRun((r) => ({ pool: pool ?? r.pool, round: r.round + 1 }))}
    />
  );
}

function QuizSession({ questions, mode, title, onExit, exitLabel = 'رجوع', onRestart }: Props & { onRestart: (pool?: Question[]) => void }) {
  const items = useMemo(() => prepare(questions), [questions]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [finished, setFinished] = useState(false);
  const feedbackRef = useRef<HTMLDivElement>(null);

  const cur = items[index];
  const chosen = answers[index];
  const answered = chosen !== null && chosen !== undefined;
  const score = answers.reduce<number>((s, a, i) => s + (a !== null && items[i] && a === items[i].correct ? 1 : 0), 0);

  function choose(i: number) {
    if (answered || !cur) return;
    const next = answers.slice();
    next[index] = i;
    setAnswers(next);
    actions.recordAnswer(cur.q.id, cur.q.lessonId, i === cur.correct);
  }

  useEffect(() => {
    if (answered) feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [answered, index]);

  function nextQ() {
    if (index < items.length - 1) setIndex(index + 1);
    else {
      setFinished(true);
      actions.recordQuiz({
        mode,
        score,
        total: items.length,
        lessonIds: [...new Set(items.map((p) => p.q.lessonId))],
      });
    }
  }

  // Keyboard: 1-4 to choose, Enter to continue.
  useEffect(() => {
    if (finished) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || (tag === 'BUTTON' && e.key === 'Enter')) return;
      const n = parseInt(e.key, 10);
      if (!answered && n >= 1 && cur && n <= cur.options.length) choose(n - 1);
      else if (answered && e.key === 'Enter') nextQ();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!items.length) return <p className="muted">لا توجد أسئلة متاحة.</p>;

  if (finished) {
    const p = pct(score, items.length);
    const g = gradeLabel(p);
    const wrong = items.filter((it, i) => answers[i] !== it.correct);
    return (
      <div className="quiz-result card">
        <div className="result-top">
          <ProgressRing value={p} size={120} label="النتيجة" />
          <div>
            <h3>النتيجة: {ar(score)} من {ar(items.length)}</h3>
            <span className={`pill pill-${g.tone}`}>{g.label}</span>
            <p className="muted">{p >= 80 ? 'أحسنت! استمر بالمراجعة للحفاظ على مستواك.' : 'راجع الأسئلة الخاطئة أدناه ثم أعد المحاولة.'}</p>
          </div>
        </div>
        <div className="row gap wrap">
          <button className="btn btn-primary" onClick={() => onRestart()}>
            <Icon name="refresh" size={18} /> إعادة الاختبار
          </button>
          {wrong.length > 0 && (
            <button className="btn btn-outline" onClick={() => onRestart(wrong.map((w) => w.q))}>
              <Icon name="target" size={18} /> أعد الأسئلة الخاطئة فقط ({ar(wrong.length)})
            </button>
          )}
          {onExit && (
            <button className="btn btn-ghost" onClick={onExit}>
              {exitLabel}
            </button>
          )}
        </div>
        {wrong.length > 0 && (
          <div className="review">
            <h4>مراجعة الإجابات الخاطئة</h4>
            {wrong.map((it) => {
              const i = items.indexOf(it);
              const a = answers[i];
              return (
                <div key={it.q.id} className="review-item">
                  <p className="review-q">{it.q.q}</p>
                  {a !== null && a !== undefined && <p className="wrong-ans"><Icon name="x" size={16} /> إجابتك: {it.options[a]}</p>}
                  <p className="right-ans"><Icon name="check" size={16} /> الصحيح: {it.options[it.correct]}</p>
                  <p className="muted small">{explanationOf(it)}</p>
                  <span className="tag">{getLesson(it.q.lessonId)?.title}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="quiz card">
      <div className="quiz-top">
        <span className="muted">{title}</span>
        <span className="quiz-count">
          السؤال {ar(index + 1)} / {ar(items.length)}
        </span>
        <span className="score-chip">
          <Icon name="check" size={14} /> {ar(score)}
        </span>
      </div>
      <div className="quiz-progress">
        <span style={{ width: `${(index / items.length) * 100}%` }} />
      </div>
      <p className="q-type">{cur.q.type === 'tf' ? 'صح أم خطأ' : 'اختر الإجابة الصحيحة'}</p>
      <h3 className="q-text">{cur.q.q}</h3>
      <div className={`options ${cur.q.type === 'tf' ? 'options-tf' : ''}`} role="radiogroup">
        {cur.options.map((o, i) => {
          let cls = 'option';
          if (answered) {
            if (i === cur.correct) cls += ' correct';
            else if (i === chosen) cls += ' wrong';
            else cls += ' dim';
          }
          return (
            <button key={i} type="button" role="radio" aria-checked={chosen === i} className={cls} onClick={() => choose(i)} disabled={answered}>
              <span className="opt-letter">{LETTERS[i]}</span>
              <span className="opt-text">{o}</span>
              {answered && i === cur.correct && <Icon name="check" size={18} className="opt-icon" />}
              {answered && i === chosen && i !== cur.correct && <Icon name="x" size={18} className="opt-icon" />}
            </button>
          );
        })}
      </div>
      {answered && (
        <div ref={feedbackRef} className={`feedback ${chosen === cur.correct ? 'ok' : 'bad'}`} role="status">
          <strong>{chosen === cur.correct ? '✔ إجابة صحيحة!' : '✘ إجابة خاطئة'}</strong>
          <p>{explanationOf(cur)}</p>
        </div>
      )}
      <div className="quiz-actions">
        {onExit && (
          <button className="btn btn-ghost" onClick={onExit}>
            إنهاء
          </button>
        )}
        <button className="btn btn-primary" onClick={nextQ} disabled={!answered}>
          {index < items.length - 1 ? 'السؤال التالي' : 'عرض النتيجة'} <Icon name="arrowLeft" size={18} />
        </button>
      </div>
    </div>
  );
}
