import { allLessons, chapters, getLesson, questionBank } from '../data';
import { lessonAccuracy, useProgress } from '../lib/progress';
import { href } from '../lib/router';
import { ar, pct } from '../lib/utils';
import { Icon } from '../components/Icon';
import { Bar, ProgressRing } from '../components/Content';

export function Dashboard() {
  const p = useProgress();
  const done = allLessons.filter((l) => p.completed[l.id]).length;
  const overall = pct(done, allLessons.length);
  const last = p.lastLesson ? getLesson(p.lastLesson) : undefined;
  const nextLesson = allLessons.find((l) => !p.completed[l.id]);
  const resume = last && !p.completed[last.id] ? last : nextLesson ?? last;
  const quizzes = p.quizzes;
  const avg = quizzes.length ? Math.round(quizzes.reduce((s, q) => s + pct(q.score, q.total), 0) / quizzes.length) : null;
  const acc = lessonAccuracy(p);
  const weak = allLessons
    .filter((l) => acc[l.id] && acc[l.id].total >= 3 && pct(acc[l.id].correct, acc[l.id].total) < 70)
    .slice(0, 3);
  const totalQ = questionBank.mcqs.length + questionBank.trueFalse.length;

  return (
    <div className="page">
      <section className="hero card">
        <div className="hero-text">
          <p className="eyebrow">الصف الخامس الإعدادي · مادة الأحياء</p>
          <h1>تعلّم التنفس والإخراج خطوة بخطوة</h1>
          <p className="muted">
            دروس منظمة مبنية على المادة المصدر، مع شرح إضافي مبسط، وأسئلة تعليل ومقارنات، واختبارات تفاعلية ومحاكي امتحان.
          </p>
          <div className="row gap wrap">
            {resume && (
              <a className="btn btn-primary btn-lg" href={href(`/lesson/${resume.id}`)}>
                <Icon name="play" size={18} /> {p.lastLesson ? 'متابعة التعلم' : 'ابدأ الدرس الأول'}
              </a>
            )}
            <a className="btn btn-outline btn-lg" href={href('/exam')}>
              <Icon name="timer" size={18} /> امتحان تجريبي
            </a>
          </div>
          {resume && <p className="small muted resume-note">التالي: {resume.title}</p>}
        </div>
        <div className="hero-stat">
          <ProgressRing value={overall} size={140} stroke={12} label="نسبة الإنجاز" />
          <p>نسبة إنجاز المنهج</p>
        </div>
      </section>

      <section className="stats-grid">
        <div className="stat card">
          <Icon name="book" />
          <div>
            <strong>{ar(done)} / {ar(allLessons.length)}</strong>
            <span>دروس مكتملة</span>
          </div>
        </div>
        <div className="stat card">
          <Icon name="quiz" />
          <div>
            <strong>{ar(quizzes.length)}</strong>
            <span>اختبارات منجزة</span>
          </div>
        </div>
        <div className="stat card">
          <Icon name="target" />
          <div>
            <strong>{avg === null ? '—' : `${ar(avg)}%`}</strong>
            <span>متوسط الدرجات</span>
          </div>
        </div>
        <div className="stat card">
          <Icon name="cards" />
          <div>
            <strong>{ar(Object.values(p.cards).filter((v) => v === 'known').length)}</strong>
            <span>بطاقات محفوظة</span>
          </div>
        </div>
      </section>

      <div className="dash-grid">
        <section>
          <h2 className="section-title">فصول المنهج</h2>
          <div className="chapter-list">
            {chapters.map((c) => {
              const cd = c.lessons.filter((l) => p.completed[l.id]).length;
              return (
                <div key={c.id} className={`chapter-card card tone-${c.color}`}>
                  <div className="chapter-head">
                    <span className="chapter-icon">{c.icon}</span>
                    <div>
                      <p className="eyebrow">الفصل {c.number === 2 ? 'الثاني' : c.number === 3 ? 'الثالث' : ar(c.number)}</p>
                      <h3>{c.title}</h3>
                      <p className="muted small">{c.subtitle}</p>
                    </div>
                  </div>
                  <Bar value={pct(cd, c.lessons.length)} />
                  <p className="small muted">{ar(cd)} من {ar(c.lessons.length)} دروس مكتملة</p>
                  <ol className="lesson-mini">
                    {c.lessons.map((l, i) => (
                      <li key={l.id}>
                        <a href={href(`/lesson/${l.id}`)}>
                          <span className={`dot ${p.completed[l.id] ? 'done' : p.visited[l.id] ? 'seen' : ''}`}>
                            {p.completed[l.id] ? <Icon name="check" size={12} /> : ar(i + 1)}
                          </span>
                          {l.title}
                        </a>
                      </li>
                    ))}
                  </ol>
                </div>
              );
            })}
          </div>
        </section>

        <aside className="dash-side">
          <h2 className="section-title">أدوات التعلم</h2>
          <div className="tool-grid">
            <a className="tool card" href={href('/practice')}>
              <Icon name="quiz" size={26} />
              <strong>تدريب الاختيارات</strong>
              <span>{ar(totalQ)} سؤالاً مع تصحيح فوري</span>
            </a>
            <a className="tool card" href={href('/flashcards')}>
              <Icon name="cards" size={26} />
              <strong>البطاقات التعليمية</strong>
              <span>تعاريف وتعليلات بقلب البطاقة</span>
            </a>
            <a className="tool card" href={href('/exam')}>
              <Icon name="timer" size={26} />
              <strong>محاكي الامتحان</strong>
              <span>امتحان موقّت وتحليل الأداء</span>
            </a>
            <a className="tool card" href={href('/revision')}>
              <Icon name="layers" size={26} />
              <strong>مركز المراجعة</strong>
              <span>تعاريف، علل، مقارنات، فراغات</span>
            </a>
          </div>

          <div className="card weak-card">
            <h3><Icon name="alert" size={18} /> مواضيع تحتاج تقوية</h3>
            {weak.length ? (
              <ul>
                {weak.map((l) => (
                  <li key={l.id}>
                    <a href={href(`/lesson/${l.id}`)}>{l.title}</a>
                    <span className="pill pill-danger">{ar(pct(acc[l.id].correct, acc[l.id].total))}%</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">ستظهر هنا الدروس التي تقل دقتك فيها عن ٧٠٪ بعد حل بعض الأسئلة.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
