import { useRef, useState } from 'react';
import { allDefinitions, allLessons, allReasons, chapters, questionsForLesson } from '../data';
import { actions, lessonAccuracy, useProgress } from '../lib/progress';
import { ar, formatDate, gradeLabel, pct } from '../lib/utils';
import { href } from '../lib/router';
import { Icon } from '../components/Icon';
import { Bar, ProgressRing } from '../components/Content';

const MODE_LABEL = { lesson: 'تدريب درس', practice: 'تدريب اختيارات', exam: 'امتحان', revision: 'مراجعة' } as const;

export function ProgressPage() {
  const p = useProgress();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [panel, setPanel] = useState<'export' | 'import' | 'reset' | null>(null);
  const [paste, setPaste] = useState('');
  const done = allLessons.filter((l) => p.completed[l.id]).length;
  const acc = lessonAccuracy(p);
  const answered = Object.values(p.questions);
  const correctLast = answered.filter((q) => q.last).length;
  const quizzes = [...p.quizzes].reverse();
  const exams = p.quizzes.filter((q) => q.mode === 'exam');
  const best = exams.length ? Math.max(...exams.map((e) => pct(e.score, e.total))) : null;
  const totalCards = allDefinitions().length + allDefinitions().filter((d) => d.item.en).length + allReasons().length; // def + term + qa decks
  const knownCards = Object.values(p.cards).filter((v) => v === 'known').length;

  const weak = allLessons
    .map((l) => ({ l, a: acc[l.id] }))
    .filter((x) => x.a && x.a.total >= 3)
    .map((x) => ({ ...x, p: pct(x.a!.correct, x.a!.total) }))
    .filter((x) => x.p < 70)
    .sort((a, b) => a.p - b.p);

  // Overall completion blends lessons studied (60%) and question coverage (40%).
  const bankSize = allLessons.reduce((s, l) => { const q = questionsForLesson(l.id); return s + q.mcqs.length + q.trueFalse.length + q.fillBlanks.length; }, 0);
  const coverage = pct(Math.min(answered.length, bankSize), bankSize);
  const overall = Math.round(pct(done, allLessons.length) * 0.6 + coverage * 0.4);

  // Last 10 scores for the trend chart.
  const trend = p.quizzes.slice(-10).map((q) => pct(q.score, q.total));

  async function doCopy() {
    try {
      await navigator.clipboard.writeText(actions.exportData());
      setMsg('تم نسخ بيانات التقدم. الصقها في جهاز آخر عبر "استيراد".');
    } catch {
      setPanel('export');
      setMsg('تعذّر النسخ التلقائي، انسخ النص من المربع يدوياً.');
    }
  }
  function applyImport(text: string) {
    try {
      actions.importData(text);
      setMsg('تم استيراد التقدم بنجاح.');
      setPanel(null);
      setPaste('');
    } catch {
      setMsg('البيانات غير صالحة. تأكد من نسخها كاملة.');
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>لوحة التقدم</h1>
        <p className="muted">يُحفظ تقدمك على هذا الجهاز تلقائياً.</p>
      </header>

      <section className="progress-hero card">
        <div className="ph-ring">
          <ProgressRing value={overall} size={150} stroke={13} label="نسبة الإنجاز الكلية" />
          <p>نسبة الإنجاز الكلية</p>
          <p className="small muted">٦٠٪ الدروس المكتملة + ٤٠٪ تغطية بنك الأسئلة</p>
        </div>
        <div className="ph-stats">
          <div><strong>{ar(done)}/{ar(allLessons.length)}</strong><span>دروس مكتملة</span></div>
          <div><strong>{ar(answered.length)}</strong><span>سؤال تمت محاولته</span></div>
          <div><strong>{answered.length ? `${ar(pct(correctLast, answered.length))}%` : '—'}</strong><span>دقة الإجابات</span></div>
          <div><strong>{ar(p.quizzes.length)}</strong><span>اختبارات منجزة</span></div>
          <div><strong>{best === null ? '—' : `${ar(best)}%`}</strong><span>أفضل امتحان</span></div>
          <div><strong>{ar(knownCards)}</strong><span>بطاقات محفوظة من {ar(totalCards)}</span></div>
        </div>
      </section>

      <div className="analysis-grid">
        <section className="card">
          <h2 className="card-title">الدروس</h2>
          {chapters.map((c) => (
            <div key={c.id} className="prog-chapter">
              <h3>{c.icon} {c.title}</h3>
              {c.lessons.map((l) => {
                const a = acc[l.id];
                const ap = a ? pct(a.correct, a.total) : null;
                return (
                  <div key={l.id} className="prog-lesson">
                    <label className={`check ${p.completed[l.id] ? 'on' : ''}`}>
                      <input type="checkbox" checked={!!p.completed[l.id]} onChange={() => actions.toggleComplete(l.id)} aria-label={`إكمال ${l.title}`} />
                      <span className="box"><Icon name="check" size={12} /></span>
                    </label>
                    <a href={href(`/lesson/${l.id}`)} className="grow">{l.title}</a>
                    {ap !== null ? (
                      <span className={`pill pill-${ap >= 80 ? 'success' : ap >= 60 ? 'warn' : 'danger'}`} title="دقة الإجابات في أسئلة هذا الدرس">{ar(ap)}%</span>
                    ) : (
                      <span className="pill">لم يُختبر</span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </section>

        <div className="stack">
          <section className="card">
            <h2 className="card-title"><Icon name="alert" size={18} /> المواضيع الضعيفة</h2>
            {weak.length ? (
              <ul className="weak-list">
                {weak.map(({ l, p: wp }) => (
                  <li key={l.id}>
                    <div className="lesson-stat-top">
                      <a href={href(`/lesson/${l.id}`)}>{l.title}</a>
                      <span>{ar(wp)}%</span>
                    </div>
                    <Bar value={wp} tone="danger" />
                    <a className="btn btn-sm btn-outline" href={href(`/practice/${l.id}`)}>تدرّب على هذا الدرس</a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">لا توجد مواضيع ضعيفة حالياً. يُعتبر الدرس ضعيفاً إذا كانت دقتك فيه أقل من ٧٠٪ بعد ٣ أسئلة على الأقل.</p>
            )}
          </section>

          <section className="card">
            <h2 className="card-title">تطور الدرجات (آخر ١٠ اختبارات)</h2>
            {trend.length ? (
              <div className="trend" role="img" aria-label="مخطط الدرجات">
                {trend.map((v, i) => (
                  <div key={i} className="trend-col" title={`${v}%`}>
                    <span className={`trend-bar tone-${gradeLabel(v).tone}`} style={{ height: `${Math.max(4, v)}%` }} />
                    <small>{ar(v)}</small>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted small">لم تُنجز أي اختبار بعد.</p>
            )}
          </section>
        </div>
      </div>

      <section className="card">
        <h2 className="card-title">سجل الاختبارات</h2>
        {quizzes.length ? (
          <div className="table-scroll">
            <table className="history">
              <thead>
                <tr><th>التاريخ</th><th>النوع</th><th>النتيجة</th><th>النسبة</th><th>التقدير</th></tr>
              </thead>
              <tbody>
                {quizzes.slice(0, 30).map((q) => {
                  const qp = pct(q.score, q.total);
                  const g = gradeLabel(qp);
                  return (
                    <tr key={q.id}>
                      <td data-label="التاريخ">{formatDate(q.date)}</td>
                      <td data-label="النوع">{MODE_LABEL[q.mode]}</td>
                      <td data-label="النتيجة">{ar(q.score)}/{ar(q.total)}</td>
                      <td data-label="النسبة">{ar(qp)}%</td>
                      <td data-label="التقدير"><span className={`pill pill-${g.tone}`}>{g.label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">لا يوجد سجل بعد. <a href={href('/practice')}>ابدأ أول تدريب</a>.</p>
        )}
      </section>

      <section className="card data-card">
        <h2 className="card-title">إدارة البيانات</h2>
        <p className="muted small">انقل تقدمك إلى جهاز آخر: انسخ البيانات هنا ثم الصقها في "استيراد" على الجهاز الآخر.</p>
        <div className="row gap wrap">
          <button className="btn btn-outline" onClick={doCopy}><Icon name="download" size={18} /> نسخ بيانات التقدم</button>
          <button className="btn btn-outline" onClick={() => setPanel(panel === 'export' ? null : 'export')}><Icon name="eye" size={18} /> عرض البيانات</button>
          <button className="btn btn-outline" onClick={() => setPanel(panel === 'import' ? null : 'import')}><Icon name="upload" size={18} /> استيراد</button>
          <button className="btn btn-danger-ghost" onClick={() => setPanel('reset')}><Icon name="trash" size={18} /> تصفير التقدم</button>
        </div>
        {panel === 'export' && (
          <textarea className="data-box" readOnly value={actions.exportData()} onFocus={(e) => e.target.select()} aria-label="بيانات التقدم" />
        )}
        {panel === 'import' && (
          <div className="stack">
            <textarea className="data-box" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="الصق بيانات التقدم هنا…" aria-label="لصق بيانات التقدم" />
            <div className="row gap wrap">
              <button className="btn btn-primary" disabled={!paste.trim()} onClick={() => applyImport(paste)}>تطبيق</button>
              <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}>أو اختر ملفاً</button>
              <input ref={fileRef} type="file" accept="application/json,.json,.txt" hidden onChange={(e) => e.target.files?.[0]?.text().then(applyImport)} />
            </div>
          </div>
        )}
        {panel === 'reset' && (
          <div className="confirm-box" role="alertdialog" aria-label="تأكيد التصفير">
            <p><strong>هل أنت متأكد؟</strong> سيُحذف كل تقدمك ولا يمكن التراجع.</p>
            <div className="row gap">
              <button className="btn btn-danger" onClick={() => { actions.reset(); setPanel(null); setMsg('تم تصفير التقدم.'); }}>نعم، احذف التقدم</button>
              <button className="btn btn-ghost" onClick={() => setPanel(null)}>إلغاء</button>
            </div>
          </div>
        )}
        {msg && <p className="small" role="status">{msg}</p>}
      </section>
    </div>
  );
}
