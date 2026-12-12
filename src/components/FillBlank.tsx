import { useState } from 'react';
import type { FillBlank } from '../types';
import { ar, normalizeArabic } from '../lib/utils';
import { actions } from '../lib/progress';
import { Icon } from './Icon';

export function isFillCorrect(item: FillBlank, value: string) {
  const v = normalizeArabic(value);
  if (!v) return false;
  return [item.answer, ...(item.accept ?? [])].some((a) => normalizeArabic(a) === v);
}

function FillRow({ item, index }: { item: FillBlank; index: number }) {
  const [value, setValue] = useState('');
  const [state, setState] = useState<'idle' | 'ok' | 'bad' | 'shown'>('idle');
  const [before, after] = item.q.split('____');

  function check() {
    if (!value.trim()) return;
    const ok = isFillCorrect(item, value);
    setState(ok ? 'ok' : 'bad');
    actions.recordAnswer(item.id, item.lessonId, ok);
  }

  return (
    <li className={`fill-row fill-${state}`}>
      <span className="fill-num">{ar(index + 1)}</span>
      <div className="fill-body">
        <p>
          {before}
          <input
            className="fill-input"
            value={value}
            aria-label={`الفراغ رقم ${index + 1}`}
            onChange={(e) => {
              setValue(e.target.value);
              if (state !== 'idle') setState('idle');
            }}
            onKeyDown={(e) => e.key === 'Enter' && check()}
            placeholder="……"
            size={Math.max(8, item.answer.length + 2)}
          />
          {after}
        </p>
        <div className="fill-actions">
          <button type="button" className="btn btn-sm btn-outline" onClick={check} disabled={!value.trim()}>تحقق</button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setState('shown')}>
            <Icon name="eye" size={14} /> الجواب
          </button>
          {state === 'ok' && <span className="ok-text"><Icon name="check" size={16} /> صحيح</span>}
          {state === 'bad' && <span className="bad-text"><Icon name="x" size={16} /> حاول مجدداً</span>}
          {state === 'shown' && <span className="shown-text">الجواب: <strong>{item.answer}</strong></span>}
        </div>
      </div>
    </li>
  );
}

export function FillBlankList({ items }: { items: FillBlank[] }) {
  return (
    <ol className="fill-list">
      {items.map((it, i) => (
        <FillRow key={it.id} item={it} index={i} />
      ))}
    </ol>
  );
}
