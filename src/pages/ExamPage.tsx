import { useEffect, useMemo, useRef, useState } from 'react';
import { allLessons, getLesson, questionBank } from '../data';
import type { Question } from '../types';
import { actions, useProgress } from '../lib/progress';
import { ar, formatDate, formatTime, gradeLabel, pct, shuffle } from '../lib/utils';
import { href } from '../lib/router';
import { Icon } from '../components/Icon';
import { LessonPicker } from '../components/LessonPicker';
import { Bar, ProgressRing } from '../components/Content';
import { prepare, type Prepared } from '../components/QuizRunner';

interface ExamConfig {
  lessons: string[];
  count: number;
  minutes: number;
  includeTF: boolean;
}

interface ExamResult {
  items: Prepared[];
  answers: (number | null)[];
  usedSec: number;
  timedOut: boolean;
}

const LETTERS = ['أ', 'ب', 'ج', 'د'];

export function ExamPage() {
  const [stage, setStage] = useState<'setup' | 'running' | 'result'>('setup');
  const [config, setConfig] = useState<ExamConfig>({ lessons: allLessons.map((l) => l.id), count: 20, minutes: 20, includeTF: true });
  const [items, setItems] = useState<Prepared[]>([]);
  const [result, setResult] = useState<ExamResult | null>(null);

  function start() {
    const sel = new Set(config.lessons);
    const pool: Question[] = [...questionBank.mcqs, ...(config.includeTF ? questionBank.trueFalse : [])].filter((q) => sel.has(q.lessonId));
    // Spread questions across selected lessons: shuffle within each lesson, then interleave.
    const byLesson = new Map<string, Question[]>();
    shuffle(pool).forEach((q) => byLesson.set(q.lessonId, [...(byLesson.get(q.lessonId) ?? []), q]));
    const queues = shuffle([...byLesson.values()]);
    const picked: Question[] = [];
    while (picked.length < config.count && queues.some((q) => q.length)) {
      for (const q of queues) if (q.length && picked.length < config.count) picked.push(q.shift()!);
    }
    setItems(prepare(shuffle(picked)));
    setStage('running');
  }

  function finish(r: ExamResult) {
    r.items.forEach((it, i) => actions.recordAnswer(it.q.id, it.q.lessonId, r.answers[i] === it.correct));
    const score = r.items.filter((it, i) => r.answers[i] === it.correct).length;
    actions.recordQuiz({
      mode: 'exam',
      score,
      total: r.items.length,
      lessonIds: [...new Set(r.items.map((i) => i.q.lessonId))],
      durationSec: r.usedSec,
    });
    setResult(r);
    setStage('result');
  }

  if (stage === 'running') return <ExamRunner items={items} minutes={config.minutes} onFinish={finish} />;
  if (stage === 'result' && result) return <ExamResults result={result} onRetry={() => setStage('setup')} />;
  return <ExamSetup config={config} setConfig={setConfig} onStart={start} />;
}

function ExamSetup({ config, setConfig, onStart }: { config: ExamConfig; setConfig: (c: ExamConfig) => void; onStart: () => void }) {
  const p = useProgress();
  const available = useMemo(() => {
    const sel = new Set(config.lessons);
    return [...questionBank.mcqs, ...(config.includeTF ? questionBank.trueFalse : [])].filter((q) => sel.has(q.lessonId)).length;
  }, [config.lessons, config.includeTF]);
  const n = Math.min(config.count, available);
  const history = p.quizzes.filter((q) => q.mode === 'exam').slice(-5).reverse();

  return (
    <div className="page">
      <header className="page-head">
        <h1>محاكي الامتحان</h1>
        <p className="muted">امتحان موقّت بأسئلة عشوائية. لن تظهر الإجابات الصحيحة إلا بعد التسليم، تماماً كالامتحان الحقيقي.</p>
        <p className="disclaimer"><Icon name="alert" size={16} /> امتحان تدريبي من إعداد المنصة اعتماداً على المادة المصدر، وليس امتحاناً وزارياً.</p>
      </header>
      <div className="setup-grid">
        <section className="card">
          <h2 className="card-title">نطاق الامتحان</h2>
          <LessonPicker selected={config.lessons} onChange={(lessons) => setConfig({ ...config, lessons })} />
        </section>
        <section className="card setup-side">
          <h2 className="card-title">عدد الأسئلة</h2>
          <div className="seg">
            {[10, 20, 30, 40].map((c) => (
              <button key={c} className={`seg-btn ${config.count === c ? 'on' : ''}`} onClick={() => setConfig({ ...config, count: c, minutes: c })} aria-pressed={config.count === c}>
                {ar(c)}
              </button>
            ))}
          </div>
          <h2 className="card-title">مدة الامتحان</h2>
          <div className="seg">
            {[5, 10, 20, 30, 40, 60].map((m) => (
              <button key={m} className={`seg-btn ${config.minutes === m ? 'on' : ''}`} onClick={() => setConfig({ ...config, minutes: m })} aria-pressed={config.minutes === m}>
                {ar(m)} د
              </button>
            ))}
          </div>
          <label className="toggle">
            <input type="checkbox" checked={config.includeTF} onChange={(e) => setConfig({ ...config, includeTF: e.target.checked })} />
            <span className="toggle-ui" /> تضمين أسئلة صح أم خطأ
          </label>
          <ul className="exam-rules">
            <li>عدد الأسئلة: <strong>{ar(n)}</strong> (المتاح {ar(available)})</li>
            <li>الوقت: <strong>{ar(config.minutes)} دقيقة</strong>، ويُسلَّم الامتحان تلقائياً عند انتهائه.</li>
            <li>يمكنك التنقل بين الأسئلة ووضع علامة للمراجعة.</li>
          </ul>
          <button className="btn btn-primary btn-lg btn-block" disabled={n === 0} onClick={onStart}>
            <Icon name="play" size={18} /> ابدأ الامتحان
          </button>
          {history.length > 0 && (
            <div className="mini-history">
              <h3>آخر الامتحانات</h3>
              {history.map((h) => (
                <div key={h.id} className="mini-row">
                  <span className="small muted">{formatDate(h.date)}</span>
                  <span className={`pill pill-${gradeLabel(pct(h.score, h.total)).tone}`}>{ar(h.score)}/{ar(h.total)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ExamRunner({ items, minutes, onFinish }: { items: Prepared[]; minutes: number; onFinish: (r: ExamResult) => void }) {
  const total = minutes * 60;
  const [left, setLeft] = useState(total);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => items.map(() => null));
  const [flags, setFlags] = useState<boolean[]>(() => items.map(() => false));
  const [confirm, setConfirm] = useState(false);
  const done = useRef(false);
  const started = useRef(Date.now());

  const submit = (timedOut = false) => {
    if (done.current) return;
    done.current = true;
    onFinish({ items, answers, usedSec: Math.min(total, Math.round((Date.now() - started.current) / 1000)), timedOut });
  };

  useEffect(() => {
    const t = setInterval(() => {
      const remaining = total - Math.floor((Date.now() - started.current) / 1000);
      setLeft(Math.max(0, remaining));
    }, 500);
    return () => clearInterval(t);
  }, [total]);

  useEffect(() => {
    if (left === 0) submit(true);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const cur = items[index];
  const answeredCount = answers.filter((a) => a !== null).length;
  const urgent = left <= 60;

  return (
    <div className="page exam-page">
      <div className="exam-bar card">
        <div className={`timer ${urgent ? 'urgent' : ''}`} role="timer" aria-live={urgent ? 'assertive' : 'off'}>
          <Icon name="timer" size={20} /> {formatTime(left)}
        </div>
        <div className="exam-bar-mid">
          <span className="small muted">أُجيب {ar(answeredCount)} من {ar(items.length)}</span>
          <Bar value={pct(answeredCount, items.length)} />
        </div>
        <button className="btn btn-primary" onClick={() => setConfirm(true)}>تسليم الامتحان</button>
      </div>

      <div className="exam-layout">
        <section className="card exam-q">
          <div className="quiz-top">
            <span className="quiz-count">السؤال {ar(index + 1)} من {ar(items.length)}</span>
            <button className={`btn btn-sm ${flags[index] ? 'btn-warn' : 'btn-ghost'}`} onClick={() => setFlags(flags.map((f, i) => (i === index ? !f : f)))} aria-pressed={flags[index]}>
              <Icon name="flag" size={16} /> {flags[index] ? 'معلَّم للمراجعة' : 'علّم للمراجعة'}
            </button>
          </div>
          <p className="q-type">{cur.q.type === 'tf' ? 'صح أم خطأ' : 'اختر الإجابة الصحيحة'}</p>
          <h3 className="q-text">{cur.q.q}</h3>
          <div className={`options ${cur.q.type === 'tf' ? 'options-tf' : ''}`} role="radiogroup">
            {cur.options.map((o, i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={answers[index] === i}
                className={`option ${answers[index] === i ? 'selected' : ''}`}
                onClick={() => setAnswers(answers.map((a, j) => (j === index ? i : a)))}
              >
                <span className="opt-letter">{LETTERS[i]}</span>
                <span className="opt-text">{o}</span>
              </button>
            ))}
          </div>
          <div className="quiz-actions">
            <button className="btn btn-ghost" disabled={index === 0} onClick={() => setIndex(index - 1)}>
              <Icon name="arrowRight" size={18} /> السابق
            </button>
            {index < items.length - 1 ? (
              <button className="btn btn-primary" onClick={() => setIndex(index + 1)}>
                التالي <Icon name="arrowLeft" size={18} />
              </button>
            ) : (
              <button className="btn btn-primary" onClick={() => setConfirm(true)}>إنهاء وتسليم</button>
            )}
          </div>
        </section>

        <aside className="card exam-nav">
          <h3>خريطة الأسئلة</h3>
          <div className="qgrid">
            {items.map((_, i) => (
              <button
                key={i}
                className={`qcell ${answers[i] !== null ? 'answered' : ''} ${flags[i] ? 'flagged' : ''} ${i === index ? 'current' : ''}`}
                onClick={() => setIndex(i)}
                aria-label={`السؤال ${i + 1}${answers[i] !== null ? '، مُجاب' : ''}${flags[i] ? '، معلّم' : ''}`}
              >
                {ar(i + 1)}
              </button>
            ))}
          </div>
          <ul className="qlegend small">
            <li><span className="qcell answered" /> مُجاب</li>
            <li><span className="qcell" /> غير مُجاب</li>
            <li><span className="qcell flagged" /> معلّم للمراجعة</li>
          </ul>
        </aside>
      </div>

      {confirm && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="modal card">
            <h3 id="confirm-title">تسليم الامتحان؟</h3>
            {answeredCount < items.length ? (
              <p>لديك <strong>{ar(items.length - answeredCount)}</strong> سؤال بدون إجابة.</p>
            ) : (
              <p>أجبت على جميع الأسئلة.</p>
            )}
            {flags.some(Boolean) && <p className="muted small">لديك {ar(flags.filter(Boolean).length)} سؤال معلّم للمراجعة.</p>}
            <div className="row gap">
              <button className="btn btn-primary" onClick={() => submit(false)}>نعم، سلّم الامتحان</button>
              <button className="btn btn-ghost" onClick={() => setConfirm(false)}>متابعة الحل</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ExamResults({ result, onRetry }: { result: ExamResult; onRetry: () => void }) {
  const { items, answers } = result;
  const [filter, setFilter] = useState<'wrong' | 'all'>('wrong');
  const score = items.filter((it, i) => answers[i] === it.correct).length;
  const unanswered = answers.filter((a) => a === null).length;
  const p = pct(score, items.length);
  const g = gradeLabel(p);

  const perLesson = useMemo(() => {
    const m = new Map<string, { correct: number; total: number }>();
    items.forEach((it, i) => {
      const e = m.get(it.q.lessonId) ?? { correct: 0, total: 0 };
      e.total++;
      if (answers[i] === it.correct) e.correct++;
      m.set(it.q.lessonId, e);
    });
    return [...m.entries()].map(([id, v]) => ({ id, ...v, p: pct(v.correct, v.total) })).sort((a, b) => a.p - b.p);
  }, [items, answers]);

  const mcq = items.map((it, i) => ({ it, i })).filter((x) => x.it.q.type === 'mcq');
  const tf = items.map((it, i) => ({ it, i })).filter((x) => x.it.q.type === 'tf');
  const typeStat = (arr: { it: Prepared; i: number }[]) => ({ c: arr.filter((x) => answers[x.i] === x.it.correct).length, t: arr.length });
  const weak = perLesson.filter((l) => l.p < 60).slice(0, 4);
  const list = items.map((it, i) => ({ it, i })).filter((x) => filter === 'all' || answers[x.i] !== x.it.correct);

  return (
    <div className="page">
      <section className="card result-hero">
        <ProgressRing value={p} size={150} stroke={13} label="الدرجة" />
        <div>
          <p className="eyebrow">{result.timedOut ? '⏰ انتهى الوقت وسُلّم الامتحان تلقائياً' : 'تم تسليم الامتحان'}</p>
          <h1>درجتك: {ar(score)} من {ar(items.length)}</h1>
          <span className={`pill pill-${g.tone} pill-lg`}>{g.label}</span>
          <ul className="meta">
            <li><Icon name="check" size={15} /> صحيحة: {ar(score)}</li>
            <li><Icon name="x" size={15} /> خاطئة: {ar(items.length - score - unanswered)}</li>
            <li><Icon name="alert" size={15} /> متروكة: {ar(unanswered)}</li>
            <li><Icon name="clock" size={15} /> الوقت: {formatTime(result.usedSec)}</li>
          </ul>
          <div className="row gap wrap">
            <button className="btn btn-primary" onClick={onRetry}><Icon name="refresh" size={18} /> امتحان جديد</button>
            <a className="btn btn-outline" href={href('/progress')}><Icon name="chart" size={18} /> لوحة التقدم</a>
          </div>
        </div>
      </section>

      <div className="analysis-grid">
        <section className="card">
          <h2 className="card-title">تحليل الأداء حسب الدرس</h2>
          {perLesson.map((l) => (
            <div key={l.id} className="lesson-stat">
              <div className="lesson-stat-top">
                <a href={href(`/lesson/${l.id}`)}>{getLesson(l.id)?.title}</a>
                <span>{ar(l.correct)}/{ar(l.total)}</span>
              </div>
              <Bar value={l.p} tone={l.p >= 80 ? 'success' : l.p >= 60 ? 'warn' : 'danger'} />
            </div>
          ))}
        </section>
        <section className="card">
          <h2 className="card-title">حسب نوع السؤال</h2>
          {mcq.length > 0 && (() => { const s = typeStat(mcq); return <div className="lesson-stat"><div className="lesson-stat-top"><span>اختيار من متعدد</span><span>{ar(s.c)}/{ar(s.t)}</span></div><Bar value={pct(s.c, s.t)} /></div>; })()}
          {tf.length > 0 && (() => { const s = typeStat(tf); return <div className="lesson-stat"><div className="lesson-stat-top"><span>صح أم خطأ</span><span>{ar(s.c)}/{ar(s.t)}</span></div><Bar value={pct(s.c, s.t)} /></div>; })()}
          <h2 className="card-title">توصيات</h2>
          {weak.length > 0 && <p className="small muted">ابدأ بالدروس الأضعف أداءً في هذا الامتحان:</p>}
          {weak.length ? (
            <ul className="advice">
              {weak.map((l) => (
                <li key={l.id}>راجع درس <a href={href(`/lesson/${l.id}`)}>{getLesson(l.id)?.title}</a> ثم تدرّب عليه.</li>
              ))}
            </ul>
          ) : (
            <p className="muted">أداء جيد في جميع الدروس المشمولة. استمر! 👏</p>
          )}
        </section>
      </div>

      <section className="card">
        <div className="row between wrap gap">
          <h2 className="card-title">مراجعة الإجابات</h2>
          <div className="seg small-seg">
            <button className={`seg-btn ${filter === 'wrong' ? 'on' : ''}`} onClick={() => setFilter('wrong')}>الخاطئة والمتروكة</button>
            <button className={`seg-btn ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>جميع الأسئلة</button>
          </div>
        </div>
        {list.length === 0 && <p className="muted">لا توجد إجابات خاطئة. ممتاز! 🎉</p>}
        {list.map(({ it, i }) => {
          const a = answers[i];
          const ok = a === it.correct;
          return (
            <div key={it.q.id} className={`review-item ${ok ? 'is-ok' : 'is-bad'}`}>
              <p className="review-q"><span className="qnum">{ar(i + 1)}</span> {it.q.q}</p>
              {a === null ? (
                <p className="wrong-ans"><Icon name="alert" size={16} /> لم تُجب</p>
              ) : !ok ? (
                <p className="wrong-ans"><Icon name="x" size={16} /> إجابتك: {it.options[a]}</p>
              ) : null}
              <p className="right-ans"><Icon name="check" size={16} /> الصحيح: {it.options[it.correct]}</p>
              <p className="muted small">{it.q.explain}</p>
              <span className="tag">{getLesson(it.q.lessonId)?.title}</span>
            </div>
          );
        })}
      </section>
    </div>
  );
}
