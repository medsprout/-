import { chapters } from '../data';
import { ar } from '../lib/utils';
import { Icon } from './Icon';

/** Select lessons, grouped by chapter, with per-chapter toggles. */
export function LessonPicker({
  selected,
  onChange,
  counts,
}: {
  selected: string[];
  onChange: (ids: string[]) => void;
  counts?: Record<string, number>;
}) {
  const set = new Set(selected);
  const toggle = (id: string) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    onChange([...n]);
  };
  const toggleChapter = (ids: string[]) => {
    const all = ids.every((i) => set.has(i));
    const n = new Set(set);
    ids.forEach((i) => (all ? n.delete(i) : n.add(i)));
    onChange([...n]);
  };
  const allIds = chapters.flatMap((c) => c.lessons.map((l) => l.id));
  return (
    <div className="picker">
      <div className="picker-top">
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange(allIds)}>تحديد الكل</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange([])}>إلغاء التحديد</button>
      </div>
      {chapters.map((c) => {
        const ids = c.lessons.map((l) => l.id);
        const all = ids.every((i) => set.has(i));
        return (
          <fieldset key={c.id} className="picker-group">
            <legend>
              <button type="button" className={`chip ${all ? 'on' : ''}`} onClick={() => toggleChapter(ids)} aria-pressed={all}>
                {c.icon} {c.title}
              </button>
            </legend>
            <div className="picker-lessons">
              {c.lessons.map((l) => (
                <label key={l.id} className={`check ${set.has(l.id) ? 'on' : ''}`}>
                  <input type="checkbox" checked={set.has(l.id)} onChange={() => toggle(l.id)} />
                  <span className="box"><Icon name="check" size={12} /></span>
                  <span>{l.title}</span>
                  {counts && <span className="count">{ar(counts[l.id] ?? 0)}</span>}
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
