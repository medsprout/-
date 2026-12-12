import { useState } from 'react';
import type { Comparison, Definition, Figure, Reason, Source } from '../types';
import { Icon } from './Icon';
import { actions, useProgress } from '../lib/progress';
import { ar } from '../lib/utils';

export function SourceBadge({ source }: { source: Source }) {
  return source === 'book' ? (
    <span className="badge badge-book" title="محتوى مأخوذ من المادة المصدر (الملف المرفق)">
      <Icon name="book" size={13} /> من المنهج
    </span>
  ) : (
    <span className="badge badge-extra" title="شرح إضافي كُتب لهذه المنصة لتسهيل الفهم، وليس نصاً من المنهج">
      <Icon name="bulb" size={13} /> شرح إضافي
    </span>
  );
}

export function SaveButton({ id }: { id: string }) {
  const { saved } = useProgress();
  const on = !!saved[id];
  return (
    <button
      type="button"
      className={`icon-btn save-btn ${on ? 'on' : ''}`}
      onClick={() => actions.toggleSaved(id)}
      aria-pressed={on}
      title={on ? 'إزالة من المحفوظات' : 'حفظ للمراجعة'}
    >
      <Icon name="star" size={16} />
    </button>
  );
}

export function DefinitionCard({ def }: { def: Definition }) {
  return (
    <div className="def-card">
      <div className="def-head">
        <span className="def-label">عرّف</span>
        <h4>
          {def.term}
          {def.en && <span className="en">{def.en}</span>}
        </h4>
        <SourceBadge source="book" />
        <SaveButton id={`def:${def.id}`} />
      </div>
      <p>{def.text}</p>
    </div>
  );
}

export function ReasonCard({ reason, hideable = true }: { reason: Reason; hideable?: boolean }) {
  const [open, setOpen] = useState(!hideable);
  return (
    <div className="reason-card">
      <div className="reason-q">
        <span className="reason-label">علّل</span>
        <p>{reason.q}</p>
        <SourceBadge source="book" />
        <SaveButton id={`rsn:${reason.id}`} />
      </div>
      {open ? (
        <div className="reason-a">
          <span className="ans-label">ج/</span>
          <p>{reason.a}</p>
        </div>
      ) : (
        <button type="button" className="btn btn-ghost btn-sm reveal" onClick={() => setOpen(true)}>
          <Icon name="eye" size={16} /> فكّر أولاً… ثم اعرض الجواب
        </button>
      )}
    </div>
  );
}

export function ComparisonTable({ table }: { table: Comparison }) {
  return (
    <div className="table-card">
      <div className="table-title">
        <Icon name="table" size={18} />
        <h4>{table.title}</h4>
        <SourceBadge source={table.source ?? 'book'} />
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {table.headers.map((h) => (
                <th key={h} scope="col">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j} data-label={table.headers[j]}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function FigureView({ fig }: { fig: Figure }) {
  const [zoom, setZoom] = useState(false);
  return (
    <figure className="figure-card">
      <button type="button" className="figure-img" onClick={() => setZoom(true)} aria-label={`تكبير: ${fig.caption}`}>
        <img src={fig.src} alt={fig.caption} loading="lazy" />
        <span className="zoom-hint"><Icon name="zoom" size={16} /> تكبير</span>
      </button>
      <figcaption>
        <div className="fig-caption">
          <strong>{fig.caption}</strong>
          {fig.original && <span className="badge badge-book"><Icon name="image" size={13} /> شكل من المصدر</span>}
        </div>
        <p className="fig-explain">
          <SourceBadge source="extra" /> {fig.explain}
        </p>
      </figcaption>
      {zoom && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label={fig.caption} onClick={() => setZoom(false)}>
          <button type="button" className="icon-btn lightbox-close" aria-label="إغلاق" onClick={() => setZoom(false)}>
            <Icon name="close" />
          </button>
          <img src={fig.src} alt={fig.caption} onClick={(e) => e.stopPropagation()} />
          <p>{fig.caption}</p>
        </div>
      )}
    </figure>
  );
}

export function FlowChart({ nodes, title, source }: { nodes: string[]; title?: string; source: Source }) {
  return (
    <div className="flow-card">
      <div className="block-head">
        {title && <h4>{title}</h4>}
        <SourceBadge source={source} />
      </div>
      <ol className="flow">
        {nodes.map((n, i) => (
          <li key={i}>
            <span className="flow-node">{n}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ProgressRing({ value, size = 96, stroke = 9, label }: { value: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`${label ?? 'التقدم'}: ${value}%`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} className="ring-bg" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          className="ring-fg"
          strokeDasharray={c}
          strokeDashoffset={c - (c * Math.min(100, value)) / 100}
        />
      </svg>
      <span className="ring-text">{ar(value)}٪</span>
    </div>
  );
}

export function Bar({ value, tone }: { value: number; tone?: string }) {
  return (
    <div className={`bar ${tone ? `bar-${tone}` : ''}`} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={36} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
