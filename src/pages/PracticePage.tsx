import { useMemo, useState } from 'react';
import { allLessons, questionBank } from '../data';
import type { Question } from '../types';
import { ar, shuffle } from '../lib/utils';
import { LessonPicker } from '../components/LessonPicker';
import { QuizRunner } from '../components/QuizRunner';
import { Icon } from '../components/Icon';
import { useProgress } from '../lib/progress';

type Kind = 'mcq' | 'tf' | 'mixed' | 'wrong';

export function PracticePage({ initialLesson }: { initialLesson?: string }) {
  const p = useProgress();
  const [selected, setSelected] = useState<string[]>(initialLesson ? [initialLesson] : allLessons.map((l) => l.id));
  const [kind, setKind] = useState<Kind>('mcq');
  const [count, setCount] = useState(10);
  const [session, setSession] = useState<Question[] | null>(null);

  const pool = useMemo(() => {
    const sel = new Set(selected);
    const all: Question[] = [...questionBank.mcqs, ...questionBank.trueFalse].filter((q) => sel.has(q.lessonId));
    if (kind === 'mcq') return all.filter((q) => q.type === 'mcq');
    if (kind === 'tf') return all.filter((q) => q.type === 'tf');
    if (kind === 'wrong') return all.filter((q) => p.questions[q.id] && !p.questions[q.id].last);
    return all;
  }, [selected, kind, p.questions]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    [...questionBank.mcqs, ...questionBank.trueFalse].forEach((q) => {
      if (kind === 'mcq' && q.type !== 'mcq') return;
      if (kind === 'tf' && q.type !== 'tf') return;
      c[q.lessonId] = (c[q.lessonId] ?? 0) + 1;
    });
    return c;
  }, [kind]);

  if (session) {
    return (
      <div className="page narrow">
        <QuizRunner questions={session} mode="practice" title="تدريب الاختيارات" onExit={() => setSession(null)} exitLabel="إعداد تدريب جديد" />
      </div>
    );
  }

  const n = Math.min(count, pool.length);
  const kinds: { k: Kind; label: string; icon: string }[] = [
    { k: 'mcq', label: 'اختيار من متعدد', icon: 'quiz' },
    { k: 'tf', label: 'صح أم خطأ', icon: 'check' },
    { k: 'mixed', label: 'مختلط', icon: 'shuffle' },
    { k: 'wrong', label: 'أخطائي السابقة', icon: 'target' },
  ];

  return (
    <div className="page">
      <header className="page-head">
        <h1>تدريب الاختيارات</h1>
        <p className="muted">اختر الدروس ونوع الأسئلة وعددها. ستحصل على تصحيح فوري مع شرح لكل إجابة.</p>
        <p className="disclaimer"><Icon name="alert" size={16} /> الأسئلة تدريبية أُعدّت من محتوى المادة المصدر، وليست أسئلة وزارية رسمية.</p>
      </header>
      <div className="setup-grid">
        <section className="card">
          <h2 className="card-title">١. اختر الدروس</h2>
          <LessonPicker selected={selected} onChange={setSelected} counts={kind === 'wrong' ? undefined : counts} />
        </section>
        <section className="card setup-side">
          <h2 className="card-title">٢. نوع الأسئلة</h2>
          <div className="seg">
            {kinds.map((x) => (
              <button key={x.k} type="button" className={`seg-btn ${kind === x.k ? 'on' : ''}`} onClick={() => setKind(x.k)} aria-pressed={kind === x.k}>
                <Icon name={x.icon} size={16} /> {x.label}
              </button>
            ))}
          </div>
          <h2 className="card-title">٣. عدد الأسئلة</h2>
          <div className="seg">
            {[5, 10, 20, 50].map((c) => (
              <button key={c} type="button" className={`seg-btn ${count === c ? 'on' : ''}`} onClick={() => setCount(c)} aria-pressed={count === c}>
                {c === 50 ? 'الكل' : ar(c)}
              </button>
            ))}
          </div>
          <p className="muted small">متاح: {ar(pool.length)} سؤال · سيتم عرض {ar(n)} سؤال بترتيب عشوائي.</p>
          {kind === 'wrong' && pool.length === 0 && <p className="small muted">لا توجد أخطاء مسجلة في الدروس المحددة. أحسنت! 🎉</p>}
          <button className="btn btn-primary btn-lg btn-block" disabled={n === 0} onClick={() => setSession(shuffle(pool).slice(0, n))}>
            <Icon name="play" size={18} /> ابدأ التدريب
          </button>
        </section>
      </div>
    </div>
  );
}
