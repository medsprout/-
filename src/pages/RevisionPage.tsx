import { useMemo, useState } from 'react';
import { allComparisons, allDefinitions, allReasons, chapters, questionBank, getLesson } from '../data';
import type { TrueFalse } from '../types';
import { actions, useProgress } from '../lib/progress';
import { ar, normalizeArabic, shuffle } from '../lib/utils';
import { navigate } from '../lib/router';
import { Icon } from '../components/Icon';
import { ComparisonTable, DefinitionCard, EmptyState, ReasonCard, SaveButton } from '../components/Content';
import { FillBlankList } from '../components/FillBlank';

const TABS = [
  { k: 'definitions', label: 'التعاريف المهمة', icon: 'book' },
  { k: 'reasons', label: 'أسئلة علل', icon: 'quiz' },
  { k: 'comparisons', label: 'المقارنات', icon: 'table' },
  { k: 'fill', label: 'املأ الفراغ', icon: 'edit' },
  { k: 'tf', label: 'صح أم خطأ', icon: 'check' },
  { k: 'saved', label: 'محفوظاتي', icon: 'star' },
] as const;
type Tab = (typeof TABS)[number]['k'];

function TFItem({ item, index }: { item: TrueFalse; index: number }) {
  const [ans, setAns] = useState<boolean | null>(null);
  const ok = ans === item.answer;
  const choose = (v: boolean) => {
    if (ans !== null) return;
    setAns(v);
    actions.recordAnswer(item.id, item.lessonId, v === item.answer);
  };
  return (
    <li className={`tf-item ${ans === null ? '' : ok ? 'ok' : 'bad'}`}>
      <div className="tf-q">
        <span className="fill-num">{ar(index + 1)}</span>
        <p>{item.q}</p>
      </div>
      <div className="tf-actions">
        <button className={`btn btn-sm ${ans === true ? (ok ? 'btn-success' : 'btn-danger') : 'btn-outline'}`} onClick={() => choose(true)} disabled={ans !== null}>صح</button>
        <button className={`btn btn-sm ${ans === false ? (ok ? 'btn-success' : 'btn-danger') : 'btn-outline'}`} onClick={() => choose(false)} disabled={ans !== null}>خطأ</button>
        {ans !== null && (
          <>
            <span className={ok ? 'ok-text' : 'bad-text'}>{ok ? '✔ صحيح' : `✘ الجواب: ${item.answer ? 'صح' : 'خطأ'}`}</span>
            <button className="btn btn-sm btn-ghost" onClick={() => setAns(null)}><Icon name="refresh" size={14} /> إعادة</button>
          </>
        )}
      </div>
      {ans !== null && <p className="tf-explain small">{item.explain}</p>}
    </li>
  );
}

export function RevisionPage({ initialTab }: { initialTab?: string }) {
  const tab: Tab = (TABS.find((t) => t.k === initialTab)?.k ?? 'definitions') as Tab;
  const p = useProgress();
  const [chapterId, setChapterId] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [hideAnswers, setHideAnswers] = useState(false);
  const [seed, setSeed] = useState(0);

  const q = normalizeArabic(query);
  const matchChapter = (cid: string) => chapterId === 'all' || cid === chapterId;
  const matchText = (...texts: string[]) => !q || texts.some((t) => normalizeArabic(t).includes(q));

  const defs = allDefinitions().filter(({ item, chapter }) => matchChapter(chapter.id) && matchText(item.term, item.text, item.en ?? ''));
  const reasons = allReasons().filter(({ item, chapter }) => matchChapter(chapter.id) && matchText(item.q, item.a));
  const tables = allComparisons().filter(({ item, chapter }) => matchChapter(chapter.id) && matchText(item.title, ...item.rows.flat()));
  const lessonChapter = (lessonId: string) => getLesson(lessonId)?.chapterId ?? '';
  const fills = useMemo(
    () => shuffle(questionBank.fillBlanks).filter((f) => matchChapter(lessonChapter(f.lessonId)) && matchText(f.q, f.answer)),
    [seed, chapterId, q], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const tfs = useMemo(
    () => shuffle(questionBank.trueFalse).filter((f) => matchChapter(lessonChapter(f.lessonId)) && matchText(f.q)),
    [seed, chapterId, q], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const savedDefs = allDefinitions().filter(({ item }) => p.saved[`def:${item.id}`]);
  const savedReasons = allReasons().filter(({ item }) => p.saved[`rsn:${item.id}`]);

  const counts: Record<Tab, number> = {
    definitions: defs.length,
    reasons: reasons.length,
    comparisons: tables.length,
    fill: fills.length,
    tf: tfs.length,
    saved: savedDefs.length + savedReasons.length,
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>مركز المراجعة</h1>
        <p className="muted">كل ما تحتاجه للمراجعة السريعة قبل الامتحان في مكان واحد. استخدم البحث والتصفية للوصول إلى ما تريد.</p>
      </header>

      <div className="tabs scroll" role="tablist">
        {TABS.map((t) => (
          <button key={t.k} role="tab" aria-selected={tab === t.k} className={`tab ${tab === t.k ? 'on' : ''}`} onClick={() => navigate(`/revision/${t.k}`)}>
            <Icon name={t.icon} size={16} /> {t.label} <span className="count">{ar(counts[t.k])}</span>
          </button>
        ))}
      </div>

      <div className="filters">
        <div className="search">
          <Icon name="search" size={18} />
          <input type="search" placeholder="ابحث في المراجعة…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="بحث" />
        </div>
        <select value={chapterId} onChange={(e) => setChapterId(e.target.value)} aria-label="الفصل">
          <option value="all">جميع الفصول</option>
          {chapters.map((c) => (
            <option key={c.id} value={c.id}>{c.title}</option>
          ))}
        </select>
        {(tab === 'definitions' || tab === 'reasons') && (
          <label className="toggle">
            <input type="checkbox" checked={hideAnswers} onChange={(e) => setHideAnswers(e.target.checked)} />
            <span className="toggle-ui" /> وضع الاختبار الذاتي (إخفاء الأجوبة)
          </label>
        )}
        {(tab === 'fill' || tab === 'tf') && (
          <button className="btn btn-sm btn-ghost" onClick={() => setSeed((s) => s + 1)}><Icon name="shuffle" size={16} /> ترتيب جديد</button>
        )}
      </div>

      {tab === 'definitions' &&
        (defs.length ? (
          <div className="rev-grid">
            {defs.map(({ item, lesson }) =>
              hideAnswers ? (
                <HiddenDef key={item.id} term={item.term} en={item.en} text={item.text} id={item.id} lesson={lesson.title} />
              ) : (
                <div key={item.id}>
                  <DefinitionCard def={item} />
                  <span className="tag">{lesson.title}</span>
                </div>
              ),
            )}
          </div>
        ) : <EmptyState icon="search" title="لا توجد نتائج" />)}

      {tab === 'reasons' &&
        (reasons.length ? (
          <div className="rev-list">
            {reasons.map(({ item, lesson }) => (
              <div key={item.id + String(hideAnswers)}>
                <ReasonCard reason={item} hideable={hideAnswers} />
                <span className="tag">{lesson.title}</span>
              </div>
            ))}
          </div>
        ) : <EmptyState icon="search" title="لا توجد نتائج" />)}

      {tab === 'comparisons' &&
        (tables.length ? (
          <div className="rev-list">
            {tables.map(({ item, lesson }) => (
              <div key={item.id}>
                <ComparisonTable table={item} />
                <span className="tag">{lesson.title}</span>
              </div>
            ))}
          </div>
        ) : <EmptyState icon="search" title="لا توجد نتائج" />)}

      {tab === 'fill' && (
        <div className="card">
          <p className="muted small">اكتب الكلمة المناسبة ثم اضغط "تحقق" أو Enter. التحقق يتجاهل الهمزات و"ال" التعريف. (أسئلة تدريبية من إعداد المنصة)</p>
          {fills.length ? <FillBlankList key={seed + chapterId + q} items={fills} /> : <EmptyState icon="search" title="لا توجد نتائج" />}
        </div>
      )}

      {tab === 'tf' && (
        <div className="card">
          <p className="muted small">حدّد صحة كل عبارة، وستظهر لك التصحيح مع التوضيح. (أسئلة تدريبية من إعداد المنصة)</p>
          {tfs.length ? (
            <ol className="tf-list" key={seed + chapterId + q}>
              {tfs.map((t, i) => <TFItem key={t.id} item={t} index={i} />)}
            </ol>
          ) : <EmptyState icon="search" title="لا توجد نتائج" />}
        </div>
      )}

      {tab === 'saved' &&
        (counts.saved ? (
          <div className="rev-list">
            {savedDefs.map(({ item }) => <DefinitionCard key={item.id} def={item} />)}
            {savedReasons.map(({ item }) => <ReasonCard key={item.id} reason={item} hideable={false} />)}
          </div>
        ) : (
          <EmptyState icon="star" title="لا توجد عناصر محفوظة">
            <p className="muted">اضغط على النجمة ★ بجانب أي تعريف أو سؤال علل لحفظه هنا.</p>
          </EmptyState>
        ))}
    </div>
  );
}

function HiddenDef({ id, term, en, text, lesson }: { id: string; term: string; en?: string; text: string; lesson: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="def-card">
        <div className="def-head">
          <span className="def-label">عرّف</span>
          <h4>{term}{en && <span className="en">{en}</span>}</h4>
          <SaveButton id={`def:${id}`} />
        </div>
        {open ? <p>{text}</p> : (
          <button className="btn btn-ghost btn-sm reveal" onClick={() => setOpen(true)}><Icon name="eye" size={16} /> اعرض التعريف</button>
        )}
      </div>
      <span className="tag">{lesson}</span>
    </div>
  );
}
