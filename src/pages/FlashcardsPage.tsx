import { useEffect, useMemo, useState } from 'react';
import { allDefinitions, allLessons, allReasons } from '../data';
import { actions, useProgress } from '../lib/progress';
import { ar, shuffle } from '../lib/utils';
import { Icon } from '../components/Icon';
import { LessonPicker } from '../components/LessonPicker';
import { EmptyState } from '../components/Content';

type Deck = 'def' | 'term' | 'qa';

interface Card {
  id: string;
  lessonId: string;
  lessonTitle: string;
  frontLabel: string;
  front: string;
  frontSub?: string;
  back: string;
  backTitle?: string;
}

function buildCards(deck: Deck): Card[] {
  if (deck === 'def')
    return allDefinitions().map(({ item, lesson }) => ({
      id: `def:${item.id}`,
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      frontLabel: 'عرّف',
      front: item.term,
      frontSub: item.en,
      back: item.text,
    }));
  if (deck === 'term')
    return allDefinitions()
      .filter(({ item }) => item.en)
      .map(({ item, lesson }) => ({
        id: `term:${item.id}`,
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        frontLabel: 'ما المصطلح العربي؟',
        front: item.en!,
        back: item.text,
        backTitle: item.term,
      }));
  return allReasons().map(({ item, lesson }) => ({
    id: `rsn:${item.id}`,
    lessonId: lesson.id,
    lessonTitle: lesson.title,
    frontLabel: 'علّل',
    front: item.q,
    back: item.a,
  }));
}

export function FlashcardsPage() {
  const p = useProgress();
  const [deck, setDeck] = useState<Deck>('def');
  const [selected, setSelected] = useState<string[]>(allLessons.map((l) => l.id));
  const [onlyReview, setOnlyReview] = useState(false);
  const [order, setOrder] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showFilter, setShowFilter] = useState(false);

  const deckCards = useMemo(() => buildCards(deck), [deck]);
  const filtered = useMemo(() => {
    const sel = new Set(selected);
    return deckCards.filter((c) => sel.has(c.lessonId) && (!onlyReview || p.cards[c.id] !== 'known'));
    // p.cards intentionally read only when the filter changes, so marking a card doesn't reshuffle the deck mid-session
  }, [deckCards, selected, onlyReview]); // eslint-disable-line react-hooks/exhaustive-deps

  const cards = useMemo(() => {
    if (!order) return filtered;
    const byId = new Map(filtered.map((c) => [c.id, c]));
    return order.map((id) => byId.get(id)).filter(Boolean) as Card[];
  }, [filtered, order]);

  useEffect(() => {
    setIndex(0);
    setFlipped(false);
    setOrder(null);
  }, [deck, selected, onlyReview]);

  const card = cards[Math.min(index, cards.length - 1)];
  const known = cards.filter((c) => p.cards[c.id] === 'known').length;
  const review = cards.filter((c) => p.cards[c.id] === 'review').length;

  const go = (d: number) => {
    if (!cards.length) return;
    setFlipped(false);
    setIndex((i) => (i + d + cards.length) % cards.length);
  };
  const mark = (v: 'known' | 'review') => {
    if (!card) return;
    actions.setCard(card.id, v);
    go(1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || (tag === 'BUTTON' && (e.key === ' ' || e.key === 'Enter'))) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowLeft') go(1);
      else if (e.key === 'ArrowRight') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const decks: { k: Deck; label: string; n: number }[] = [
    { k: 'def', label: 'التعاريف', n: buildCards('def').length },
    { k: 'term', label: 'المصطلحات العلمية', n: buildCards('term').length },
    { k: 'qa', label: 'سؤال وجواب (علل)', n: buildCards('qa').length },
  ];

  return (
    <div className="page">
      <header className="page-head">
        <h1>البطاقات التعليمية</h1>
        <p className="muted">اقرأ وجه البطاقة وحاول تذكّر الجواب، ثم اقلبها للتحقق. صنّف كل بطاقة: "حفظتها" أو "أحتاج مراجعة".</p>
      </header>

      <div className="tabs" role="tablist">
        {decks.map((d) => (
          <button key={d.k} role="tab" aria-selected={deck === d.k} className={`tab ${deck === d.k ? 'on' : ''}`} onClick={() => setDeck(d.k)}>
            {d.label} <span className="count">{ar(d.n)}</span>
          </button>
        ))}
      </div>

      <div className="fc-toolbar">
        <button className="btn btn-sm btn-ghost" onClick={() => setShowFilter((s) => !s)} aria-expanded={showFilter}>
          <Icon name="list" size={16} /> الدروس ({ar(selected.length)})
        </button>
        <label className="toggle">
          <input type="checkbox" checked={onlyReview} onChange={(e) => setOnlyReview(e.target.checked)} />
          <span className="toggle-ui" /> غير المحفوظة فقط
        </label>
        <button className="btn btn-sm btn-ghost" onClick={() => { setOrder(shuffle(filtered.map((c) => c.id))); setIndex(0); setFlipped(false); }}>
          <Icon name="shuffle" size={16} /> خلط
        </button>
        <button className="btn btn-sm btn-ghost" onClick={() => actions.resetCards(cards.map((c) => c.id))}>
          <Icon name="refresh" size={16} /> تصفير التصنيف
        </button>
      </div>
      {showFilter && (
        <div className="card">
          <LessonPicker selected={selected} onChange={setSelected} />
        </div>
      )}

      {!card ? (
        <EmptyState icon="cards" title={onlyReview ? 'رائع! حفظت كل البطاقات المحددة' : 'لا توجد بطاقات'}>
          <p className="muted">{onlyReview ? 'ألغِ خيار "غير المحفوظة فقط" لعرض جميع البطاقات.' : 'اختر درساً واحداً على الأقل.'}</p>
        </EmptyState>
      ) : (
        <div className="fc-stage">
          <div className="fc-meta">
            <span>البطاقة {ar(index + 1)} من {ar(cards.length)}</span>
            <span className="pill pill-success">حفظتها {ar(known)}</span>
            <span className="pill pill-warn">للمراجعة {ar(review)}</span>
          </div>
          <div className="quiz-progress"><span style={{ width: `${((index + 1) / cards.length) * 100}%` }} /></div>

          <button
            type="button"
            className={`flashcard ${flipped ? 'flipped' : ''}`}
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? 'الوجه الخلفي، اضغط للقلب' : 'الوجه الأمامي، اضغط للقلب'}
          >
            <span className="fc-inner">
              <span className="fc-face fc-front">
                <span className="fc-label">{card.frontLabel}</span>
                <span className={`fc-main ${card.front.length > 60 ? 'long' : ''}`} dir={deck === 'term' ? 'ltr' : undefined}>{card.front}</span>
                {card.frontSub && <span className="en">{card.frontSub}</span>}
                <span className="fc-hint"><Icon name="refresh" size={14} /> اضغط للقلب</span>
                {p.cards[card.id] && <span className={`fc-status ${p.cards[card.id]}`}>{p.cards[card.id] === 'known' ? 'محفوظة' : 'للمراجعة'}</span>}
              </span>
              <span className="fc-face fc-back">
                {card.backTitle && <span className="fc-back-title">{card.backTitle}</span>}
                <span className={`fc-answer ${card.back.length > 220 ? 'long' : ''}`}>{card.back}</span>
                <span className="fc-lesson">{card.lessonTitle}</span>
              </span>
            </span>
          </button>

          <div className="fc-controls">
            <button className="icon-btn big" onClick={() => go(-1)} aria-label="السابقة"><Icon name="chevronRight" /></button>
            <button className="btn btn-warn" onClick={() => mark('review')}><Icon name="refresh" size={18} /> أحتاج مراجعة</button>
            <button className="btn btn-success" onClick={() => mark('known')}><Icon name="check" size={18} /> حفظتها</button>
            <button className="icon-btn big" onClick={() => go(1)} aria-label="التالية"><Icon name="chevronLeft" /></button>
          </div>
          <p className="muted small center">اختصارات: المسافة للقلب، والأسهم للتنقل.</p>
        </div>
      )}
    </div>
  );
}
