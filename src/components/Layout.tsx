import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { href } from '../lib/router';
import { actions, useProgress } from '../lib/progress';

const NAV = [
  { path: '/', key: '', label: 'الرئيسية', icon: 'home' },
  { path: '/course', key: 'course', label: 'الدروس', icon: 'book' },
  { path: '/practice', key: 'practice', label: 'تدريب الاختيارات', icon: 'quiz' },
  { path: '/flashcards', key: 'flashcards', label: 'البطاقات التعليمية', icon: 'cards' },
  { path: '/exam', key: 'exam', label: 'محاكي الامتحان', icon: 'timer' },
  { path: '/revision', key: 'revision', label: 'مركز المراجعة', icon: 'layers' },
  { path: '/progress', key: 'progress', label: 'تقدّمي', icon: 'chart' },
];

export function Layout({ route, children }: { route: string[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const p = useProgress();
  const dark = p.theme === 'dark' || (!p.theme && document.documentElement.dataset.theme === 'dark');
  const active = route[0] === 'lesson' ? 'course' : route[0] ?? '';

  useEffect(() => setOpen(false), [route.join('/')]);
  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(p.fontScale));
  }, [p.fontScale]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [route.join('/')]);

  return (
    <div className="app">
      <button type="button" className="skip-link" onClick={() => document.getElementById('main')?.focus()}>تخطَّ إلى المحتوى</button>
      <header className="topbar">
        <button className="icon-btn only-mobile" aria-label="القائمة" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name={open ? 'close' : 'menu'} />
        </button>
        <a className="brand" href={href('/')}>
          <span className="brand-logo">🧬</span>
          <span>
            <strong>أحياء الخامس الإعدادي</strong>
            <small>التنفس والإخراج</small>
          </span>
        </a>
        <div className="topbar-actions">
          <div className="font-ctrl" role="group" aria-label="حجم الخط">
            <button className="icon-btn" aria-label="تصغير الخط" onClick={() => actions.setFontScale(Math.max(0.85, +(p.fontScale - 0.05).toFixed(2)))}>
              <span className="a-small">أ-</span>
            </button>
            <button className="icon-btn" aria-label="تكبير الخط" onClick={() => actions.setFontScale(Math.min(1.3, +(p.fontScale + 0.05).toFixed(2)))}>
              <span className="a-big">أ+</span>
            </button>
          </div>
          <button className="icon-btn" aria-label={dark ? 'الوضع الفاتح' : 'الوضع الداكن'} title={dark ? 'الوضع الفاتح' : 'الوضع الداكن'} onClick={() => actions.setTheme(dark ? 'light' : 'dark')}>
            <Icon name={dark ? 'sun' : 'moon'} />
          </button>
        </div>
      </header>
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="التنقل الرئيسي">
        <nav>
          {NAV.map((n) => (
            <a key={n.key} href={href(n.path)} className={`nav-link ${active === n.key ? 'active' : ''}`} aria-current={active === n.key ? 'page' : undefined}>
              <Icon name={n.icon} />
              <span>{n.label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-note">
          <Icon name="alert" size={16} />
          <p>المحتوى مبني على الملف المرفق (الفصل الثاني والثالث). الأسئلة تدريبية أُعدّت من المحتوى وليست أسئلة وزارية رسمية.</p>
        </div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <main id="main" className="main" tabIndex={-1}>
        {children}
      </main>
      <nav className="bottom-nav only-mobile" aria-label="تنقل سريع">
        {NAV.filter((n) => ['', 'course', 'practice', 'flashcards', 'exam'].includes(n.key)).map((n) => (
          <a key={n.key} href={href(n.path)} className={active === n.key ? 'active' : ''}>
            <Icon name={n.icon} size={20} />
            <span>{n.label.split(' ')[0]}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
