import { useEffect, useMemo, useState } from 'react';
import type { Block, Lesson } from '../types';
import { getChapter, getLesson, lessonNeighbours, questionsForLesson } from '../data';
import { actions, useProgress } from '../lib/progress';
import { href } from '../lib/router';
import { ar, pagesLabel } from '../lib/utils';
import { Icon } from '../components/Icon';
import { ComparisonTable, DefinitionCard, EmptyState, FigureView, FlowChart, ReasonCard, SourceBadge } from '../components/Content';
import { QuizRunner } from '../components/QuizRunner';
import { FillBlankList } from '../components/FillBlank';

function BlockView({ block, lesson }: { block: Block; lesson: Lesson }) {
  switch (block.kind) {
    case 'text':
      return (
        <div className={`block block-${block.source}`}>
          <div className="block-head">
            {block.title && <h4>{block.title}</h4>}
            <SourceBadge source={block.source} />
          </div>
          <p>{block.text}</p>
        </div>
      );
    case 'list':
    case 'steps': {
      const items = block.kind === 'list' ? block.items : block.steps;
      const ordered = block.kind === 'steps' || block.ordered;
      const Tag = ordered ? 'ol' : 'ul';
      return (
        <div className={`block block-${block.source} ${block.kind === 'steps' ? 'block-steps' : ''}`}>
          <div className="block-head">
            {block.title && <h4>{block.title}</h4>}
            <SourceBadge source={block.source} />
          </div>
          <Tag className={block.kind === 'steps' ? 'steps' : 'content-list'}>
            {items.map((it, i) => (
              <li key={i}>{it}</li>
            ))}
          </Tag>
        </div>
      );
    }
    case 'definition': {
      const d = lesson.definitions.find((x) => x.id === block.termId);
      return d ? <DefinitionCard def={d} /> : null;
    }
    case 'reason': {
      const r = lesson.reasons.find((x) => x.id === block.reasonId);
      return r ? <ReasonCard reason={r} /> : null;
    }
    case 'figure': {
      const f = lesson.figures.find((x) => x.id === block.figureId);
      return f ? <FigureView fig={f} /> : null;
    }
    case 'table': {
      const t = lesson.comparisons.find((x) => x.id === block.tableId);
      return t ? <ComparisonTable table={t} /> : null;
    }
    case 'analogy':
      return (
        <div className="analogy">
          <div className="block-head">
            <h4><Icon name="bulb" size={18} /> تشبيه يقرّب الفكرة</h4>
            <SourceBadge source="extra" />
          </div>
          <p>{block.text}</p>
        </div>
      );
    case 'note':
      return (
        <div className={`note note-${block.source}`}>
          <div className="block-head">
            <h4><Icon name="alert" size={16} /> {block.source === 'extra' ? 'ملاحظة للفهم' : 'ملاحظة'}</h4>
            <SourceBadge source={block.source} />
          </div>
          <p>{block.text}</p>
        </div>
      );
    case 'flow':
      return <FlowChart nodes={block.nodes} title={block.title} source={block.source} />;
  }
}

/** Collect ids referenced inline so the rest can be shown in "extra" sections. */
function referenced(lesson: Lesson) {
  const defs = new Set<string>();
  const reasons = new Set<string>();
  const tables = new Set<string>();
  for (const s of lesson.sections)
    for (const b of s.blocks) {
      if (b.kind === 'definition') defs.add(b.termId);
      if (b.kind === 'reason') reasons.add(b.reasonId);
      if (b.kind === 'table') tables.add(b.tableId);
    }
  return {
    defs: lesson.definitions.filter((d) => !defs.has(d.id)),
    reasons: lesson.reasons.filter((r) => !reasons.has(r.id)),
    tables: lesson.comparisons.filter((t) => !tables.has(t.id)),
  };
}

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

export function LessonPage({ id }: { id?: string }) {
  const lesson = id ? getLesson(id) : undefined;
  const p = useProgress();
  const [quizOpen, setQuizOpen] = useState(false);

  useEffect(() => {
    if (lesson) actions.visitLesson(lesson.id);
  }, [lesson]);

  const extra = useMemo(() => (lesson ? referenced(lesson) : null), [lesson]);

  if (!lesson || !extra) {
    return (
      <EmptyState icon="alert" title="الدرس غير موجود">
        <a className="btn btn-primary" href={href('/course')}>عرض الدروس</a>
      </EmptyState>
    );
  }

  const chapter = getChapter(lesson.chapterId)!;
  const { prev, next } = lessonNeighbours(lesson.id);
  const qs = questionsForLesson(lesson.id);
  const practice = [...qs.mcqs, ...qs.trueFalse];
  const done = !!p.completed[lesson.id];

  const toc: { id: string; label: string }[] = [
    { id: 'objectives', label: 'أهداف الدرس' },
    { id: 'intro', label: 'مقدمة' },
    ...lesson.sections.map((s, i) => ({ id: `sec-${i}`, label: s.title })),
    ...(extra.defs.length ? [{ id: 'more-defs', label: 'مصطلحات علمية' }] : []),
    ...(extra.reasons.length ? [{ id: 'more-reasons', label: 'أسئلة علل للمراجعة' }] : []),
    ...(extra.tables.length ? [{ id: 'more-tables', label: 'جداول المقارنة' }] : []),
    { id: 'summary', label: 'خلاصة الدرس' },
    { id: 'practice', label: 'تدريب' },
  ];

  return (
    <div className="page lesson-page">
      <nav className="breadcrumb" aria-label="مسار التنقل">
        <a href={href('/course')}>الدروس</a>
        <Icon name="chevronLeft" size={14} />
        <span>{chapter.title}</span>
      </nav>

      <header className={`lesson-hero tone-${chapter.color}`}>
        <div>
          <p className="eyebrow">{chapter.icon} الفصل {chapter.number === 2 ? 'الثاني' : 'الثالث'} · {chapter.title}</p>
          <h1>{lesson.title}</h1>
          <ul className="meta">
            <li><Icon name="clock" size={15} /> {ar(lesson.minutes)} دقيقة</li>
            <li><Icon name="book" size={15} /> {pagesLabel(lesson.pages)}</li>
            <li><Icon name="quiz" size={15} /> {ar(practice.length)} سؤال تدريبي</li>
          </ul>
        </div>
        <button className={`btn ${done ? 'btn-success' : 'btn-outline'}`} onClick={() => actions.toggleComplete(lesson.id)} aria-pressed={done}>
          <Icon name="check" size={18} /> {done ? 'تم إكمال الدرس' : 'تحديد كمكتمل'}
        </button>
      </header>

      <div className="legend">
        <span>دليل الألوان:</span>
        <SourceBadge source="book" /> <span className="muted small">نص مأخوذ من المادة المصدر</span>
        <SourceBadge source="extra" /> <span className="muted small">شرح مبسّط إضافي لتسهيل الفهم (ليس من المنهج)</span>
      </div>

      <div className="lesson-layout">
        <aside className="toc" aria-label="محتويات الدرس">
          <p className="toc-title">محتويات الدرس</p>
          <ol>
            {toc.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => scrollTo(t.id)}>{t.label}</button>
              </li>
            ))}
          </ol>
        </aside>

        <article className="lesson-body">
          <section id="objectives" className="card objectives">
            <h2><Icon name="target" /> أهداف الدرس</h2>
            <p className="muted small">بعد إنهاء هذا الدرس ينبغي أن تكون قادراً على:</p>
            <ul className="check-list">
              {lesson.objectives.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </section>

          <section id="intro" className="intro card">
            <div className="block-head">
              <h2>مقدمة</h2>
              <SourceBadge source="extra" />
            </div>
            <p>{lesson.intro}</p>
          </section>

          {lesson.sections.map((s, i) => (
            <section key={i} id={`sec-${i}`} className="lesson-section">
              <h2 className="sec-title"><span className="sec-num">{ar(i + 1)}</span>{s.title}</h2>
              {s.blocks.map((b, j) => (
                <BlockView key={j} block={b} lesson={lesson} />
              ))}
            </section>
          ))}

          {extra.defs.length > 0 && (
            <section id="more-defs" className="lesson-section">
              <h2 className="sec-title"><Icon name="book" /> مصطلحات علمية مهمة</h2>
              <p className="muted small">مصطلحات وردت في الدرس صيغت بشكل تعريف لتسهيل الحفظ.</p>
              {extra.defs.map((d) => (
                <DefinitionCard key={d.id} def={d} />
              ))}
            </section>
          )}

          {extra.reasons.length > 0 && (
            <section id="more-reasons" className="lesson-section">
              <h2 className="sec-title"><Icon name="quiz" /> أسئلة علل للمراجعة</h2>
              {extra.reasons.map((r) => (
                <ReasonCard key={r.id} reason={r} />
              ))}
            </section>
          )}

          {extra.tables.length > 0 && (
            <section id="more-tables" className="lesson-section">
              <h2 className="sec-title"><Icon name="table" /> جداول المقارنة</h2>
              {extra.tables.map((t) => (
                <ComparisonTable key={t.id} table={t} />
              ))}
            </section>
          )}

          <section id="summary" className="card summary">
            <h2><Icon name="list" /> خلاصة النقاط الأساسية</h2>
            <ul className="check-list">
              {lesson.summary.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </section>

          <section id="practice" className="lesson-section">
            <h2 className="sec-title"><Icon name="edit" /> تدريب على الدرس</h2>
            <p className="muted small">أسئلة تدريبية أُعدّت من محتوى الدرس، وليست أسئلة وزارية رسمية.</p>
            {quizOpen ? (
              <QuizRunner
                questions={practice}
                mode="lesson"
                title={lesson.title}
                onExit={() => setQuizOpen(false)}
                exitLabel="إغلاق التدريب"
              />
            ) : (
              <div className="card practice-cta">
                <div>
                  <h3>اختبر فهمك</h3>
                  <p className="muted">{ar(qs.mcqs.length)} سؤال اختيار من متعدد و{ar(qs.trueFalse.length)} أسئلة صح أم خطأ مع تصحيح فوري وشرح.</p>
                </div>
                <button className="btn btn-primary" onClick={() => setQuizOpen(true)}>
                  <Icon name="play" size={18} /> ابدأ التدريب
                </button>
              </div>
            )}
            {qs.fillBlanks.length > 0 && (
              <div className="card">
                <h3>أكمل الفراغات</h3>
                <FillBlankList items={qs.fillBlanks} />
              </div>
            )}
          </section>

          <div className="lesson-footer">
            {!done && (
              <button className="btn btn-success btn-lg" onClick={() => actions.markComplete(lesson.id)}>
                <Icon name="check" size={18} /> أنهيت هذا الدرس
              </button>
            )}
            <div className="pager">
              {prev ? (
                <a className="pager-link" href={href(`/lesson/${prev.id}`)}>
                  <Icon name="arrowRight" size={18} />
                  <span><small>الدرس السابق</small>{prev.title}</span>
                </a>
              ) : <span />}
              {next ? (
                <a className="pager-link next" href={href(`/lesson/${next.id}`)}>
                  <span><small>الدرس التالي</small>{next.title}</span>
                  <Icon name="arrowLeft" size={18} />
                </a>
              ) : (
                <a className="pager-link next" href={href('/exam')}>
                  <span><small>أنهيت الدروس!</small>جرّب محاكي الامتحان</span>
                  <Icon name="arrowLeft" size={18} />
                </a>
              )}
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
