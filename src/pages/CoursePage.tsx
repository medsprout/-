import { chapters, questionsForLesson } from '../data';
import { lessonAccuracy, useProgress } from '../lib/progress';
import { href } from '../lib/router';
import { ar, pagesLabel, pct } from '../lib/utils';
import { Icon } from '../components/Icon';
import { Bar } from '../components/Content';

export function CoursePage() {
  const p = useProgress();
  const acc = lessonAccuracy(p);
  return (
    <div className="page">
      <header className="page-head">
        <h1>الدروس</h1>
        <p className="muted">اختر درساً للبدء. كل درس يحتوي على الأهداف والشرح والتعاريف والتعليلات والمقارنات وتدريب في نهايته.</p>
      </header>
      {chapters.map((c) => {
        const cd = c.lessons.filter((l) => p.completed[l.id]).length;
        return (
          <section key={c.id} className="course-chapter">
            <div className={`course-chapter-head tone-${c.color}`}>
              <span className="chapter-icon">{c.icon}</span>
              <div className="grow">
                <p className="eyebrow">الفصل {c.number === 2 ? 'الثاني' : 'الثالث'}</p>
                <h2>{c.title}</h2>
                <Bar value={pct(cd, c.lessons.length)} />
              </div>
              <span className="pill">{ar(cd)}/{ar(c.lessons.length)}</span>
            </div>
            <div className="lesson-grid">
              {c.lessons.map((l, i) => {
                const q = questionsForLesson(l.id);
                const a = acc[l.id];
                return (
                  <a key={l.id} href={href(`/lesson/${l.id}`)} className={`lesson-card card ${p.completed[l.id] ? 'is-done' : ''}`}>
                    <div className="lesson-card-top">
                      <span className="lesson-num">{ar(i + 1)}</span>
                      {p.completed[l.id] ? (
                        <span className="pill pill-success"><Icon name="check" size={14} /> مكتمل</span>
                      ) : p.visited[l.id] ? (
                        <span className="pill pill-info">قيد الدراسة</span>
                      ) : null}
                    </div>
                    <h3>{l.title}</h3>
                    <ul className="meta">
                      <li><Icon name="clock" size={14} /> {ar(l.minutes)} دقيقة</li>
                      <li><Icon name="book" size={14} /> {pagesLabel(l.pages)}</li>
                      <li><Icon name="quiz" size={14} /> {ar(q.mcqs.length + q.trueFalse.length)} سؤال</li>
                    </ul>
                    {a && <p className="small muted">دقة إجاباتك: {ar(pct(a.correct, a.total))}%</p>}
                  </a>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
