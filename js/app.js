// UI layer: routing, rendering and event handling. Lecture content shown here
// always comes from the user's uploaded PDFs (stored in IndexedDB).

import { lectureStore, aiCache, settingsStore, storageEstimate, persistence } from './storage.js';
import { processPdfFile, PdfReadError } from './pdf-processor.js';
import { StudyState, STAGES } from './study-state.js';
import { buildTermPool, focusedView, memorization, highlightTerms } from './content-engine.js';
import { questionsFor, ensureQuizState, submitAnswer, retryMistake, openMistakes, sectionQuizSummary } from './quiz-engine.js';
import { MODELS, testConnection, explainSection, generateQuestions, memorizeSection, detectHost, host, activeProvider } from './ai-client.js';
import { escapeHtml as esc, escapeRegExp } from './util.js';

const app = {
  lectures: [],
  pools: new Map(),
  state: new StudyState(),
  settings: settingsStore.load(),
  uploads: [],
  busy: {},           // keys of AI requests in flight
  aiErrors: {},       // key -> message
  pending: {},        // question id -> chosen index (before submit)
  review: null,       // mistakes review session
  renderToken: 0,
};

const view = document.getElementById('view');

/* ---------------- helpers ---------------- */

function aiReady() { return !!activeProvider(app.settings); }
const inClaudeViewer = (() => { try { return !!(window.claude && typeof window.claude.use === 'function'); } catch { return false; } })();

function poolFor(lecture) {
  if (!app.pools.has(lecture.id)) app.pools.set(lecture.id, buildTermPool(lecture));
  return app.pools.get(lecture.id);
}

function lectureById(id) { return app.lectures.find(l => l.id === id); }

/** In-page replacement for confirm()/prompt() (those are blocked in some embeds). */
function ask({ title, message = '', input = null, ok = 'موافق', danger = false }) {
  return new Promise(resolve => {
    const dlg = document.createElement('div');
    dlg.className = 'modal-backdrop';
    dlg.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-title">
      <h2 id="m-title">${esc(title)}</h2>
      ${message ? `<p dir="auto">${esc(message)}</p>` : ''}
      ${input !== null ? `<input type="text" id="m-input" dir="auto" value="${esc(input)}">` : ''}
      <div class="form-actions"><button class="btn ${danger ? 'danger-solid' : 'primary'}" data-m="ok">${esc(ok)}</button>
      <button class="btn ghost" data-m="cancel">إلغاء</button></div></div>`;
    const prevFocus = document.activeElement;
    const cancelVal = input !== null ? null : false;
    const okVal = () => (input !== null ? dlg.querySelector('#m-input').value : true);
    const onKey = e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(cancelVal); }
      else if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); close(okVal()); }
    };
    const close = val => { dlg.remove(); document.removeEventListener('keydown', onKey, true); prevFocus?.focus?.(); resolve(val); };
    dlg.addEventListener('click', e => {
      e.stopPropagation();
      const b = e.target.closest('[data-m]');
      if (e.target === dlg || b?.dataset.m === 'cancel') close(cancelVal);
      else if (b?.dataset.m === 'ok') close(okVal());
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(dlg);
    (dlg.querySelector('#m-input') || dlg.querySelector('[data-m=ok]')).focus();
  });
}

function toast(msg, kind = 'info', ms = 3500) {
  const host = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => { el.classList.add('hide'); setTimeout(() => el.remove(), 300); }, ms);
}

function bar(percent, label) {
  return `<div class="progress" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(label || '')}"><div class="progress-fill" style="width:${percent}%"></div></div>`;
}

function pct(a, b) { return b ? Math.round((a / b) * 100) : 0; }

function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

// Plain #name routes (letters, digits, hyphens) so links also work when the
// app is embedded in hosts that only pass simple hashes:
//   (none)/#home dashboard · #study-<lectureId>-<index> · #mistakes[-<lectureId>] · #ai-setup
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const parts = h.split('-').filter(Boolean);
  if (parts[0] === 'study') return { name: 'study', args: [parts[1], parts[2]] };
  if (parts[0] === 'mistakes') return { name: 'mistakes', args: parts[1] ? [parts[1]] : [] };
  if (h === 'ai-setup') return { name: 'settings', args: [] };
  return { name: 'dashboard', args: [] };
}

const H = {
  home: '#home',
  study: (id, i) => `#study-${id}-${i}`,
  mistakes: id => (id ? `#mistakes-${id}` : '#mistakes'),
  settings: '#ai-setup',
};

function ltr(html) { return `<span dir="ltr" class="ltr">${html}</span>`; }

function highlightAnswer(text, answer) {
  const safe = esc(text);
  if (!answer) return safe;
  const re = new RegExp(`(${escapeRegExp(esc(answer))})`, 'i');
  return safe.replace(re, '<mark class="answer">$1</mark>');
}

/* ---------------- header ---------------- */

function renderHeader() {
  const r = route().name;
  const open = openMistakes(app.state.progress).length;
  const link = (hash, name, label, extra = '') =>
    `<a href="${hash}" class="nav-link ${r === name ? 'active' : ''}" ${r === name ? 'aria-current="page"' : ''}>${label}${extra}</a>`;
  document.getElementById('nav').innerHTML = [
    link(H.home, 'dashboard', 'لوحة الدراسة'),
    link(H.mistakes(), 'mistakes', 'مراجعة الأخطاء', open ? ` <span class="badge">${open}</span>` : ''),
    link(H.settings, 'settings', 'الإعدادات و AI'),
  ].join('');
  const pill = document.getElementById('ai-pill');
  if (activeProvider(app.settings) === 'host') {
    pill.className = 'ai-pill on';
    pill.textContent = 'AI متاح (Claude)';
    pill.title = 'يُستخدم Claude من حسابك على claude.ai عند الضغط على أزرار التوليد';
  } else if (aiReady()) {
    pill.className = 'ai-pill on';
    pill.textContent = 'AI متصل';
    pill.title = `متصل بنموذج ${app.settings.model}`;
  } else {
    pill.className = 'ai-pill off';
    pill.textContent = 'AI غير متصل';
    pill.title = 'الشرح العربي والأسئلة المولّدة بالذكاء الاصطناعي غير متاحة حتى تربط مفتاح API من الإعدادات';
  }
}

/* ---------------- dashboard ---------------- */

function renderDashboard() {
  const lectures = app.lectures;
  lectures.forEach(l => app.state.syncLecture(l));
  const overall = app.state.overall(lectures);
  const stats = app.state.progress.stats;
  const target = app.state.continueTarget(lectures);
  const curLecture = lectureById(app.state.progress.currentLectureId);
  let currentInfo = '<p class="muted">لم تبدأ الدراسة بعد.</p>';
  if (curLecture) {
    const lp = app.state.progress.lectures[curLecture.id];
    const sec = curLecture.sections[lp.currentSection] || curLecture.sections[0];
    const sp = lp.sections[sec.id];
    const stage = STAGES[(sp?.stage || 1) - 1];
    currentInfo = `
      <dl class="current-grid">
        <div><dt>المحاضرة الحالية</dt><dd>${esc(curLecture.name)}</dd></div>
        <div><dt>القسم الحالي</dt><dd>${ltr(esc(sec.title))} <span class="muted">(${lp.currentSection + 1}/${curLecture.sections.length})</span></dd></div>
        <div><dt>المرحلة الحالية</dt><dd>${sp?.completed ? 'مكتمل ✓' : `${stage.n}. ${stage.label}`}</dd></div>
      </dl>`;
  }
  const open = openMistakes(app.state.progress).length;

  view.innerHTML = `
    <section class="hero card">
      <div class="hero-main">
        <h1>Pathology Study Desk</h1>
        <p class="muted">ارفع محاضراتك بصيغة PDF وراجعها قسماً قسماً: شرح مركّز ← اختبار MCQ ← حفظ ← إنهاء.</p>
        ${currentInfo}
        <div class="hero-actions">
          <button class="btn primary lg" data-action="continue" ${target ? '' : 'disabled'}>
            ${target ? 'متابعة المراجعة (Continue Review)' : (lectures.length ? 'اكتملت جميع الأقسام 🎉' : 'ارفع محاضرة للبدء')}
          </button>
          <a class="btn" href="${H.mistakes()}">مراجعة الأخطاء <span class="badge">${open}</span></a>
        </div>
      </div>
      <div class="hero-stats">
        <div class="stat"><span class="stat-num">${overall.percent}%</span><span class="stat-label">الإنجاز الكلي</span></div>
        ${bar(overall.percent, 'الإنجاز الكلي')}
        <div class="stat-row">
          <div class="stat small"><span class="stat-num">${overall.completed}<small>/${overall.total}</small></span><span class="stat-label">أقسام مكتملة</span></div>
          <div class="stat small"><span class="stat-num">${overall.total - overall.completed}</span><span class="stat-label">أقسام متبقية</span></div>
          <div class="stat small"><span class="stat-num">${stats.correct}<small>/${stats.answered}</small></span><span class="stat-label">نتيجة MCQ (${pct(stats.correct, stats.answered)}%)</span></div>
        </div>
      </div>
    </section>

    ${persistence.indexedDb ? '' : `<div class="notice" role="alert"><strong>التخزين الدائم غير متاح في هذا المتصفح/العرض.</strong> ستعمل المحاضرات المرفوعة الآن، لكنها ستُفقد عند إغلاق الصفحة وتحتاج لإعادة رفعها.</div>`}
    <section class="card">
      <h2>رفع ملفات PDF</h2>
      <label class="dropzone" id="dropzone" tabindex="0">
        <input type="file" id="file-input" accept="application/pdf,.pdf" multiple hidden>
        <span class="dz-icon" aria-hidden="true">📄</span>
        <span><strong>اسحب ملفات PDF هنا</strong> أو انقر للاختيار</span>
        <span class="muted small">يمكن رفع عدة ملفات. يُستخرج النص داخل متصفحك فقط ولا يُرسل إلى أي خادم.</span>
      </label>
      <ul class="upload-list" id="upload-list">${renderUploads()}</ul>
    </section>

    <section>
      <h2 class="section-title">المحاضرات <span class="muted">(${lectures.length})</span></h2>
      ${lectures.length ? `<div class="lecture-grid">${lectures.map(renderLectureCard).join('')}</div>` :
        '<div class="card empty">لا توجد محاضرات بعد. ارفع ملف PDF من الأعلى.</div>'}
    </section>`;
  bindDropzone();
}

function renderUploads() {
  return app.uploads.map(u => `
    <li class="upload ${u.status}">
      <span class="upload-name" dir="auto">${esc(u.name)}</span>
      <span class="upload-msg">${esc(u.message || '')}</span>
      ${u.status === 'working' ? bar(Math.round((u.ratio || 0) * 100), 'تقدم الاستخراج') : ''}
    </li>`).join('');
}

function renderLectureCard(l) {
  const p = app.state.lectureProgress(l);
  const lp = app.state.progress.lectures[l.id];
  const ls = lp?.stats || { answered: 0, correct: 0 };
  const items = l.sections.map((s, i) => {
    const sp = lp?.sections[s.id];
    const status = sp?.completed ? 'done' : (lp?.currentSection === i ? 'current' : 'todo');
    const icon = status === 'done' ? '✓' : status === 'current' ? '●' : '○';
    return `<li class="sec-item ${status}"><a href="${H.study(l.id, i)}"><span class="sec-icon">${icon}</span>${ltr(esc(s.title))}</a></li>`;
  }).join('');
  return `
    <article class="card lecture-card">
      <header>
        <h3 dir="auto">${esc(l.name)}</h3>
        <span class="muted small">${l.pageCount} صفحة · ${l.sections.length} قسم</span>
      </header>
      ${bar(p.percent, 'تقدم المحاضرة')}
      <div class="lc-stats">
        <span><strong>${p.percent}%</strong> مكتمل</span>
        <span>✓ ${p.completed} مكتمل</span>
        <span>○ ${p.remaining} متبقٍ</span>
        <span>MCQ ${ls.correct}/${ls.answered}</span>
      </div>
      <details>
        <summary>الأقسام</summary>
        <ol class="sec-list">${items}</ol>
      </details>
      <div class="lc-actions">
        <button class="btn primary" data-action="open-lecture" data-id="${esc(l.id)}">${p.completed === p.total ? 'مراجعة' : (p.completed ? 'متابعة' : 'ابدأ')}</button>
        <button class="btn ghost" data-action="rename-lecture" data-id="${esc(l.id)}">إعادة تسمية</button>
        <button class="btn ghost" data-action="reset-lecture" data-id="${esc(l.id)}">تصفير التقدم</button>
        <button class="btn ghost danger" data-action="remove-lecture" data-id="${esc(l.id)}">حذف</button>
      </div>
    </article>`;
}

function bindDropzone() {
  const dz = document.getElementById('dropzone');
  const input = document.getElementById('file-input');
  if (!dz) return;
  input.addEventListener('change', () => { handleFiles([...input.files]); input.value = ''; });
  dz.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', e => handleFiles([...(e.dataTransfer?.files || [])]));
}

function refreshUploads() {
  const ul = document.getElementById('upload-list');
  if (ul) ul.innerHTML = renderUploads();
}

async function handleFiles(files) {
  if (!files.length) return;
  for (const file of files) {
    const u = { name: file.name, status: 'working', message: 'جارٍ القراءة…', ratio: 0 };
    app.uploads.unshift(u);
    refreshUploads();
    try {
      const lecture = await processPdfFile(file, p => {
        u.ratio = p.ratio || 0;
        u.message = p.phase === 'extracting' ? `استخراج النص: صفحة ${p.page} من ${p.pages}` : p.phase === 'structuring' ? 'تنظيم الأقسام…' : 'تحميل الملف…';
        refreshUploads();
      });
      if (lectureById(lecture.id)) {
        u.status = 'warn';
        u.message = 'هذا الملف مرفوع مسبقاً، لم تتم إضافته مرة أخرى.';
      } else {
        await lectureStore.put(lecture);
        app.lectures.push(lecture);
        app.state.syncLecture(lecture);
        app.state.save();
        u.status = 'ok';
        u.message = `تمت الإضافة: ${lecture.pageCount} صفحة، ${lecture.sections.length} قسم.`;
      }
    } catch (err) {
      if (!(err instanceof PdfReadError)) console.error(err);
      else if (err.cause) console.warn(err.message, err.cause);
      u.status = 'error';
      u.message = err instanceof PdfReadError ? err.message :
        (/quota|storage/i.test(String(err?.message)) ? 'مساحة التخزين في المتصفح ممتلئة.' : `تعذّرت قراءة الملف: ${err?.message || err}`);
    }
    refreshUploads();
  }
  render();
}

/* ---------------- study view ---------------- */

async function renderStudy(lectureId, sectionArg, token) {
  const lecture = lectureById(lectureId);
  if (!lecture) {
    view.innerHTML = `<div class="card empty"><p>المحاضرة غير موجودة (ربما حُذفت).</p><a class="btn" href="${H.home}">العودة للوحة</a></div>`;
    return;
  }
  const lp = app.state.syncLecture(lecture);
  let idx = sectionArg !== undefined && sectionArg !== '' ? parseInt(sectionArg, 10) : lp.currentSection;
  if (!Number.isFinite(idx) || idx < 0 || idx >= lecture.sections.length) idx = 0;
  if (lp.currentSection !== idx || app.state.progress.currentLectureId !== lecture.id) app.state.setCurrent(lecture, idx);

  const section = lecture.sections[idx];
  const sp = lp.sections[section.id];
  const stage = sp.stage || 1;
  const pool = poolFor(lecture);
  const prefix = `${lecture.id}:${section.id}`;
  const [aiExplain, aiMcq, aiMemo] = await Promise.all([
    aiCache.get('explain:' + prefix), aiCache.get('mcq:' + prefix), aiCache.get('memo:' + prefix),
  ]);
  if (token !== app.renderToken) return;
  const questions = questionsFor(lecture, section, pool, aiMcq?.questions);
  const p = app.state.lectureProgress(lecture);
  const ctx = { lecture, section, idx, sp, stage, pool, prefix, aiExplain, aiMcq, aiMemo, questions };

  const sideItems = lecture.sections.map((s, i) => {
    const ss = lp.sections[s.id];
    const st = ss.completed ? 'done' : i === idx ? 'current' : 'todo';
    return `<li class="sec-item ${st} ${i === idx ? 'active' : ''}">
      <a href="${H.study(lecture.id, i)}" ${i === idx ? 'aria-current="true"' : ''}>
        <span class="sec-icon">${ss.completed ? '✓' : i === idx ? '●' : '○'}</span>
        <span class="sec-title">${ltr(esc(s.title))}</span>
        ${!ss.completed && (ss.maxStage || 1) > 1 ? `<span class="sec-stage">م${ss.stage}</span>` : ''}
      </a></li>`;
  }).join('');

  const stepper = STAGES.map(s => {
    const reachable = sp.completed || s.n <= (sp.maxStage || 1);
    const cls = s.n === stage ? 'active' : (s.n < (sp.maxStage || 1) || sp.completed) ? 'visited' : '';
    return `<li><button class="step ${cls}" data-action="go-stage" data-stage="${s.n}" ${reachable ? '' : 'disabled'} ${s.n === stage ? 'aria-current="step"' : ''}>
      <span class="step-n">${s.n}</span><span class="step-label">${s.label}<small>${s.en}</small></span></button></li>`;
  }).join('');

  let body = '';
  if (stage === 1) body = stageExplain(ctx);
  else if (stage === 2) body = stageQuiz(ctx);
  else if (stage === 3) body = stageMemorize(ctx);
  else body = stageComplete(ctx);

  const quizSum = sectionQuizSummary(sp, questions);
  const nextLabel = stage < 4 ? 'التالي ←' : (idx < lecture.sections.length - 1 ? 'القسم التالي ←' : 'إنهاء المحاضرة');
  const nextDisabled = stage === 2 && questions.length > 0 && !quizSum.done;

  view.innerHTML = `
    <div class="study">
      <aside class="study-side card">
        <a href="${H.home}" class="back">→ لوحة الدراسة</a>
        <h2 dir="auto" class="side-title">${esc(lecture.name)}</h2>
        ${bar(p.percent, 'تقدم المحاضرة')}
        <p class="small muted">${p.completed}/${p.total} أقسام مكتملة · ${p.percent}%</p>
        <details class="side-sections" ${window.innerWidth > 900 ? 'open' : ''}>
          <summary>قائمة الأقسام</summary>
          <ol class="sec-list">${sideItems}</ol>
        </details>
      </aside>
      <section class="study-main">
        <div class="card study-head">
          <div class="study-meta">
            <span class="chip">القسم ${idx + 1} من ${lecture.sections.length}</span>
            <span class="chip">صفحات ${section.pageFrom}${section.pageTo !== section.pageFrom ? '–' + section.pageTo : ''}</span>
            ${sp.completed ? '<span class="chip ok">مكتمل ✓</span>' : ''}
          </div>
          <h1 class="section-h" dir="ltr">${esc(section.title)}</h1>
          <ol class="stepper">${stepper}</ol>
        </div>
        <div class="card stage-body">${body}</div>
        <nav class="study-nav" aria-label="التنقل">
          <button class="btn" data-action="prev" ${idx === 0 && stage === 1 ? 'disabled' : ''}>→ السابق</button>
          <span class="nav-status muted small">${STAGES[stage - 1].label}${stage === 2 && questions.length ? ` · ${quizSum.answered}/${quizSum.total} مُجاب` : ''}</span>
          <button class="btn primary" data-action="next" ${nextDisabled ? 'disabled title="أجب على جميع الأسئلة أولاً"' : ''}>${nextLabel}</button>
        </nav>
      </section>
    </div>`;
  app.ctx = ctx;
  const note = document.getElementById('note');
  if (note) {
    let t;
    note.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => { app.state.setNote(lecture.id, section.id, note.value); const s = document.getElementById('note-status'); if (s) s.textContent = 'تم الحفظ'; }, 500);
    });
  }
}

function aiNotice() {
  if (inClaudeViewer && !host.checked) return `<div class="notice"><span class="spinner"></span> جارٍ التحقق من توفر Claude لهذه الصفحة… يُعرض النص الأصلي أدناه.</div>`;
  if (host.declined) return `<div class="notice"><strong>لم يُسمح باستخدام Claude لهذه الصفحة،</strong> لذلك لا يتوفر الشرح العربي المولّد. يُعرض أدناه نص المحاضرة الأصلي مع إبراز المصطلحات والنقاط المهمة. أعد تحميل الصفحة واختر «السماح» إذا أردت تفعيله.</div>`;
  return `<div class="notice">
    <strong>الشرح العربي المبسّط غير متاح حالياً.</strong>
    توليد شرح بالعربية يتطلب ربط نموذج ذكاء اصطناعي (Claude API) بمفتاحك الخاص، وهو غير مربوط الآن.
    لذلك يعرض التطبيق أدناه <strong>نص المحاضرة الأصلي كما هو</strong>، منظماً في نقاط، مع إبراز المصطلحات وتعليم النقاط عالية الأهمية (★) آلياً.
    <a href="${H.settings}">ربط AI من الإعدادات</a>
  </div>`;
}

function aiButton(kind, ctx, label) {
  const key = `${kind}:${ctx.prefix}`;
  if (app.busy[key]) return `<button class="btn" disabled><span class="spinner"></span> جارٍ التوليد…</button>`;
  const err = app.aiErrors[key] ? `<p class="error-text" role="alert">${esc(app.aiErrors[key])}</p>` : '';
  return `${err}<button class="btn accent" data-action="ai-generate" data-kind="${kind}">${label}</button>`;
}

function stageExplain(ctx) {
  const fv = focusedView(ctx.section, ctx.pool);
  let ai = '';
  if (ctx.aiExplain) {
    const e = ctx.aiExplain;
    ai = `<div class="ai-block">
      <div class="ai-head"><h3>الشرح المبسّط</h3><span class="chip ai">مولّد بالذكاء الاصطناعي من نص هذا القسم · ${esc(e.model || '')}</span>
      <button class="btn ghost small" data-action="ai-generate" data-kind="explain" ${app.busy['explain:' + ctx.prefix] ? 'disabled' : ''}>إعادة التوليد</button></div>
      <ol class="explain-list">${(e.points || []).map(pt => `<li><h4 dir="ltr">${esc(pt.heading)}</h4><p dir="auto">${esc(pt.explanation)}</p></li>`).join('')}</ol>
      ${e.table && e.table.useful && e.table.headers?.length ? `<div class="table-wrap"><table><caption>${esc(e.table.title)}</caption>
        <thead><tr>${e.table.headers.map(h => `<th dir="auto">${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${e.table.rows.map(r => `<tr>${r.map(c => `<td dir="auto">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
      ${e.high_yield?.length ? `<div class="hy"><h4>نقاط عالية الأهمية للامتحان</h4><ul>${e.high_yield.map(h => `<li dir="auto">${esc(h)}</li>`).join('')}</ul></div>` : ''}
      <p class="small muted">راجع الشرح مقابل النص الأصلي أدناه؛ النص الأصلي هو المرجع.</p>
    </div>`;
  } else if (aiReady()) {
    ai = `<div class="ai-block empty-ai"><p>يمكنك توليد شرح عربي مبسّط لهذا القسم اعتماداً على نصه فقط.</p>${aiButton('explain', ctx, 'توليد الشرح العربي (AI)')}</div>`;
  } else {
    ai = aiNotice();
  }

  const blocks = fv.blocks.map(b => {
    const html = highlightTerms(esc(b.text), fv.terms);
    if (b.type === 'subheading') return `<h4 class="src-sub">${html}</h4>`;
    const star = b.highYield ? '<span class="hy-star" title="نقطة عالية الأهمية (تحديد آلي)">★</span>' : '';
    if (b.type === 'bullet') return `<li class="src-bullet lvl${b.level || 1} ${b.highYield ? 'hy-line' : ''}">${star}${html}</li>`;
    return `<p class="src-text ${b.highYield ? 'hy-line' : ''}">${star}${html}</p>`;
  });
  // Wrap consecutive <li> into <ul>
  const merged = [];
  let buf = [];
  for (const h of blocks) {
    if (h.startsWith('<li')) { buf.push(h); continue; }
    if (buf.length) { merged.push(`<ul class="src-list">${buf.join('')}</ul>`); buf = []; }
    merged.push(h);
  }
  if (buf.length) merged.push(`<ul class="src-list">${buf.join('')}</ul>`);

  const comp = fv.comparison ? `
    <div class="compare">
      <h3>مقارنة جنباً إلى جنب</h3>
      <p class="small muted">النقاط كما وردت تحت كل عنوان فرعي في هذا القسم (بدون إعادة صياغة).</p>
      <div class="table-wrap"><table dir="ltr"><thead><tr>${fv.comparison.map(g => `<th>${esc(g.title)}</th>`).join('')}</tr></thead>
      <tbody><tr>${fv.comparison.map(g => `<td><ul>${g.points.map(pt => `<li>${highlightTerms(esc(pt), fv.terms)}</li>`).join('')}</ul></td>`).join('')}</tr></tbody></table></div>
    </div>` : '';

  return `
    <h2 class="stage-title">المرحلة 1 · الشرح المركّز</h2>
    ${ai}
    <div class="source">
      <div class="source-head"><h3>نص المحاضرة (الأصل)</h3><span class="small muted">صفحات ${ctx.section.pageFrom}–${ctx.section.pageTo} · ★ = نقطة عالية الأهمية</span></div>
      <div class="source-body" dir="ltr">${merged.join('')}</div>
    </div>
    ${comp}
    ${fv.terms.length ? `<div class="terms"><h3>المصطلحات في هذا القسم</h3><div class="chips" dir="ltr">${fv.terms.slice(0, 30).map(t => `<span class="chip term-chip">${esc(t)}</span>`).join('')}</div></div>` : ''}`;
}

function questionCard(q, { answered, chosen, pendingIndex, actionPick, actionSubmit, extraData = '' }) {
  const showResult = answered != null;
  const opts = q.options.map((o, i) => {
    let cls = 'opt';
    if (showResult) {
      if (i === q.correctIndex) cls += ' correct';
      else if (i === chosen) cls += ' wrong';
    } else if (i === pendingIndex) cls += ' selected';
    return `<li><button class="${cls}" data-action="${actionPick}" data-index="${i}" ${extraData} ${showResult ? 'disabled' : ''} aria-pressed="${!showResult && i === pendingIndex}">
      <span class="opt-key">${String.fromCharCode(65 + i)}</span><span dir="ltr" class="opt-text">${esc(o)}</span></button></li>`;
  }).join('');
  let feedback = '';
  if (showResult) {
    const ok = chosen === q.correctIndex;
    feedback = `<div class="feedback ${ok ? 'ok' : 'bad'}" role="status">
      <strong>${ok ? '✓ إجابة صحيحة' : '✗ إجابة خاطئة'}</strong> — الإجابة الصحيحة: <span dir="ltr">${esc(q.options[q.correctIndex])}</span>
      ${q.explanation ? `<p dir="auto">${esc(q.explanation)}</p>` : ''}
      ${q.sourceQuote ? `<blockquote dir="ltr"><span class="q-src">From the lecture${q.page ? ` (p. ${q.page})` : ''}:</span> ${highlightAnswer(q.sourceQuote, q.answerTerm || q.options[q.correctIndex])}</blockquote>` : ''}
    </div>`;
  }
  return `
    ${q.prompt ? `<p class="q-prompt">${esc(q.prompt)}</p>` : ''}
    <p class="q-stem" dir="ltr">${esc(q.stem)}</p>
    <ol class="options">${opts}</ol>
    ${showResult ? feedback : `<button class="btn primary" data-action="${actionSubmit}" ${extraData} ${pendingIndex == null ? 'disabled' : ''}>تأكيد الإجابة</button>`}`;
}

function stageQuiz(ctx) {
  const { questions, sp } = ctx;
  const quiz = ensureQuizState(sp);
  const sum = sectionQuizSummary(sp, questions);
  const srcNote = ctx.aiMcq ? `<span class="chip ai">أسئلة مولّدة بالذكاء الاصطناعي من نص القسم${ctx.aiMcq.rejected ? ` (استُبعد ${ctx.aiMcq.rejected} سؤال لم يُعثر على مصدره في النص)` : ''}</span>`
    : `<span class="chip">أسئلة مستخرجة آلياً من جمل المحاضرة نفسها</span>`;
  const aiCtl = aiReady() ? (ctx.aiMcq
    ? `<button class="btn ghost small" data-action="ai-clear-mcq">العودة للأسئلة المستخرجة</button>`
    : aiButton('mcq', ctx, 'توليد أسئلة بالذكاء الاصطناعي')) : '';
  if (!questions.length) {
    return `<h2 class="stage-title">المرحلة 2 · اختبار MCQ</h2>
      <div class="notice">لم يتمكن التطبيق من بناء أسئلة موثوقة من نص هذا القسم (النص قصير أو لا يحتوي مصطلحات كافية). يمكنك المتابعة إلى المرحلة التالية.${aiReady() ? '' : ' ربط AI قد يتيح أسئلة إضافية.'}</div>${aiCtl}`;
  }
  if (quiz.index >= questions.length) quiz.index = questions.length - 1;
  const q = questions[quiz.index];
  const ans = quiz.answers[q.id];
  const dots = questions.map((qq, i) => {
    const a = quiz.answers[qq.id];
    return `<button class="dot ${a ? (a.correct ? 'ok' : 'bad') : ''} ${i === quiz.index ? 'cur' : ''}" data-action="quiz-jump" data-index="${i}" aria-label="سؤال ${i + 1}">${i + 1}</button>`;
  }).join('');
  return `
    <h2 class="stage-title">المرحلة 2 · اختبار MCQ</h2>
    <div class="quiz-top">
      <div>${srcNote}</div>
      <div class="score">النتيجة: <strong>${sum.correct}/${sum.answered}</strong> · المُجاب ${sum.answered}/${sum.total}</div>
    </div>
    ${aiCtl ? `<div class="ai-row">${aiCtl}</div>` : ''}
    <div class="dots">${dots}</div>
    <div class="question" data-qid="${esc(q.id)}">
      <p class="q-count">سؤال ${quiz.index + 1} من ${questions.length}</p>
      ${questionCard(q, { answered: ans ? true : null, chosen: ans?.chosen, pendingIndex: app.pending[q.id], actionPick: 'pick', actionSubmit: 'submit-answer' })}
    </div>
    <div class="q-nav">
      <button class="btn ghost" data-action="quiz-prev" ${quiz.index === 0 ? 'disabled' : ''}>→ السؤال السابق</button>
      <button class="btn ghost" data-action="quiz-next" ${quiz.index >= questions.length - 1 ? 'disabled' : ''}>السؤال التالي ←</button>
    </div>
    ${sum.done ? `<div class="feedback ${sum.correct === sum.total ? 'ok' : 'neutral'}">أنهيت أسئلة هذا القسم: ${sum.correct} من ${sum.total} صحيحة. ${sum.correct < sum.total ? 'أُضيفت الأخطاء إلى قائمة مراجعة الأخطاء.' : ''} اضغط «التالي» للانتقال لمرحلة الحفظ.</div>` : ''}`;
}

function stageMemorize(ctx) {
  const m = memorization(ctx.section, ctx.pool);
  let ai = '';
  if (ctx.aiMemo) {
    const a = ctx.aiMemo;
    ai = `<div class="ai-block">
      <div class="ai-head"><h3>ملخص الحفظ</h3><span class="chip ai">مولّد بالذكاء الاصطناعي من نص هذا القسم</span>
      <button class="btn ghost small" data-action="ai-generate" data-kind="memo">إعادة التوليد</button></div>
      <ul class="memo-list">${(a.summary || []).map(x => `<li dir="auto">${esc(x)}</li>`).join('')}</ul>
      ${a.associations?.length ? `<h4>ارتباطات مهمة</h4><ul class="assoc">${a.associations.map(x => `<li><span dir="ltr" class="assoc-a">${esc(x.a)}</span><span class="arrow">⟷</span><span dir="ltr" class="assoc-b">${esc(x.b)}</span>${x.note ? `<small dir="auto">${esc(x.note)}</small>` : ''}</li>`).join('')}</ul>` : ''}
      ${a.confusions?.length ? `<h4>أخطاء شائعة / التباسات</h4><ul class="confuse">${a.confusions.map(x => `<li><span dir="ltr">${esc(x.a)}</span> ≠ <span dir="ltr">${esc(x.b)}</span><p dir="auto">${esc(x.difference)}</p></li>`).join('')}</ul>` : ''}
    </div>`;
  } else if (aiReady()) {
    ai = `<div class="ai-block empty-ai"><p>يمكن توليد ملخص حفظ بالعربية من نص هذا القسم فقط.</p>${aiButton('memo', ctx, 'توليد ملخص الحفظ (AI)')}</div>`;
  }
  const terms = m.terms;
  const facts = m.keyFacts.map(f => `<li>${highlightTerms(esc(f.text), terms)} ${f.page ? `<span class="pg">p.${f.page}</span>` : ''}</li>`).join('');
  const assoc = m.associations.map(a => `<li><span class="assoc-a">${highlightTerms(esc(a.a), terms)}</span><span class="arrow" title="${esc(a.link)}">⟷</span><span class="assoc-b">${highlightTerms(esc(a.b), terms)}</span></li>`).join('');
  const conf = m.confusions.map(c => {
    if (c.kind === 'groups') return `<li class="conf-groups"><strong>لا تخلط بين:</strong> ${c.groups.map(g => `<span class="chip" dir="ltr">${esc(g.title)}</span>`).join(' ')}
      <div class="small muted">راجع جدول المقارنة في المرحلة 1.</div></li>`;
    if (c.kind === 'contrast') return `<li><span class="warn-ico">⚠</span> <span dir="ltr">${highlightTerms(esc(c.text), terms)}</span></li>`;
    return `<li><span class="warn-ico">≈</span> مصطلحان متشابهان: <span dir="ltr" class="chip">${esc(c.a)}</span> / <span dir="ltr" class="chip">${esc(c.b)}</span></li>`;
  }).join('');
  return `
    <h2 class="stage-title">المرحلة 3 · الحفظ والتثبيت</h2>
    ${ai}
    <div class="memo-grid">
      <div class="memo-card">
        <h3>حقائق أساسية <small class="muted">(جمل من المحاضرة نفسها)</small></h3>
        ${facts ? `<ol class="facts" dir="ltr">${facts}</ol>` : '<p class="muted">لا توجد جمل كافية.</p>'}
      </div>
      <div class="memo-card">
        <h3>ارتباطات مهمة</h3>
        ${assoc ? `<ul class="assoc" dir="ltr">${assoc}</ul>` : '<p class="muted small">لم تُكتشف ارتباطات صريحة (مثل «associated with» أو «caused by») في هذا القسم.</p>'}
        <h3>انتبه: التباسات شائعة</h3>
        ${conf ? `<ul class="confuse">${conf}</ul>` : '<p class="muted small">لا توجد عبارات نفي أو مقارنة واضحة في هذا القسم.</p>'}
      </div>
    </div>
    <div class="notes">
      <label for="note"><h3>ملاحظاتي / Mnemonics</h3></label>
      <textarea id="note" rows="4" dir="auto" placeholder="اكتب طريقة حفظ أو ملاحظة خاصة بك… تُحفظ تلقائياً">${esc(ctx.sp.note || '')}</textarea>
      <span id="note-status" class="small muted"></span>
    </div>`;
}

function stageComplete(ctx) {
  const { lecture, idx, sp, questions } = ctx;
  const sum = sectionQuizSummary(sp, questions);
  const p = app.state.lectureProgress(lecture);
  const isLast = idx === lecture.sections.length - 1;
  return `
    <h2 class="stage-title">المرحلة 4 · الإنهاء</h2>
    <div class="complete-box ${sp.completed ? 'done' : ''}">
      <p class="big">${sp.completed ? '✓ هذا القسم مكتمل' : 'راجعت الشرح وأجبت الأسئلة واطلعت على ملخص الحفظ.'}</p>
      <ul class="complete-stats">
        <li>نتيجة MCQ في هذا القسم: <strong>${sum.correct}/${sum.total}</strong></li>
        <li>تقدم المحاضرة: <strong>${p.completed}/${p.total}</strong> (${p.percent}%)</li>
      </ul>
      <div class="hero-actions">
        ${sp.completed
          ? `<button class="btn ghost" data-action="uncomplete">إلغاء علامة الإكمال</button>`
          : `<button class="btn primary" data-action="complete">تعليم القسم كمكتمل ✓</button>`}
        <button class="btn ${sp.completed ? 'primary' : ''}" data-action="next">${isLast ? 'إنهاء المحاضرة' : 'القسم التالي ←'}</button>
        ${sum.answered > sum.correct ? `<a class="btn ghost" href="${H.mistakes(lecture.id)}">مراجعة أخطاء هذه المحاضرة</a>` : ''}
      </div>
    </div>`;
}

/* ---------------- mistakes view ---------------- */

function renderMistakes(lectureFilter) {
  const all = Object.values(app.state.progress.mistakes);
  const open = openMistakes(app.state.progress, lectureFilter || null);
  const resolved = all.filter(m => m.resolved && (!lectureFilter || m.lectureId === lectureFilter));
  const lecturesWith = [...new Set(all.map(m => m.lectureId))].map(id => ({ id, name: (lectureById(id) || {}).name || all.find(m => m.lectureId === id).lectureName }));
  const rv = app.review;

  let reviewHtml = '';
  if (rv && rv.queue.length) {
    const key = rv.queue[rv.i];
    const m = app.state.progress.mistakes[key];
    if (m) {
      const done = rv.results[key];
      reviewHtml = `
        <div class="card review">
          <div class="quiz-top"><h2>جلسة مراجعة الأخطاء</h2><span class="score">${rv.i + 1} / ${rv.queue.length} · صحيح ${Object.values(rv.results).filter(x => x.correct).length}</span></div>
          <p class="small muted" dir="auto">${esc(m.lectureName)} — <span dir="ltr">${esc(m.sectionTitle)}</span></p>
          ${questionCard(m.question, { answered: done ? true : null, chosen: done?.chosen, pendingIndex: rv.pending, actionPick: 'review-pick', actionSubmit: 'review-submit' })}
          <div class="q-nav">
            <button class="btn ghost" data-action="review-end">إنهاء الجلسة</button>
            ${done ? `<button class="btn primary" data-action="review-next">${rv.i < rv.queue.length - 1 ? 'التالي ←' : 'عرض النتيجة'}</button>` : ''}
          </div>
        </div>`;
    }
  } else if (rv && rv.finished) {
    const correct = Object.values(rv.results).filter(x => x.correct).length;
    reviewHtml = `<div class="card review"><h2>انتهت الجلسة</h2><p>أجبت بشكل صحيح على ${correct} من ${Object.keys(rv.results).length}. الأسئلة الصحيحة أُزيلت من قائمة الأخطاء المفتوحة.</p>
      <button class="btn" data-action="review-end">إغلاق</button></div>`;
  }

  view.innerHTML = `
    <section class="card">
      <h1>مراجعة الأخطاء (Review Mistakes)</h1>
      <p class="muted">كل سؤال أخطأت فيه يُحفظ هنا. أجب عليه صحيحاً في جلسة المراجعة ليُزال من القائمة المفتوحة.</p>
      <div class="filters">
        <label>المحاضرة:
          <select id="mistake-filter">
            <option value="">الكل</option>
            ${lecturesWith.map(l => `<option value="${esc(l.id)}" ${l.id === lectureFilter ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}
          </select>
        </label>
        <button class="btn primary" data-action="review-start" ${open.length ? '' : 'disabled'}>ابدأ المراجعة (${open.length})</button>
        <button class="btn ghost" data-action="clear-resolved" ${resolved.length ? '' : 'disabled'}>مسح المُصحَّحة (${resolved.length})</button>
      </div>
    </section>
    ${reviewHtml}
    <section class="card">
      <h2>الأخطاء المفتوحة (${open.length})</h2>
      ${open.length ? `<ul class="mistake-list">${open.map(m => `
        <li>
          <p class="small muted" dir="auto">${esc(m.lectureName)} — <span dir="ltr">${esc(m.sectionTitle)}</span> · محاولات: ${m.attempts || 1}</p>
          <p dir="ltr" class="q-stem small">${esc(m.question.stem)}</p>
          <p class="small">إجابتك: <span dir="ltr" class="wrong-t">${esc(m.question.options[m.chosenIndex] ?? '')}</span> · الصحيحة: <span dir="ltr" class="right-t">${esc(m.question.options[m.question.correctIndex])}</span></p>
        </li>`).join('')}</ul>` : '<p class="muted">لا توجد أخطاء مفتوحة. 👏</p>'}
    </section>`;
  const sel = document.getElementById('mistake-filter');
  sel.addEventListener('change', () => { app.review = null; navigate(H.mistakes(sel.value)); });
}

/* ---------------- settings view ---------------- */

async function renderSettings() {
  const s = app.settings;
  const est = await storageEstimate();
  view.innerHTML = `
    <section class="card">
      <h1>الإعدادات</h1>
      <h2>الذكاء الاصطناعي (اختياري)</h2>
      ${inClaudeViewer ? `<div class="ai-block">
        <h3>Claude من حسابك على claude.ai</h3>
        <p>${!host.checked ? '<span class="spinner"></span> جارٍ التحقق…' : host.declined ? 'لم يُسمح باستخدامه في هذه الجلسة. أعد تحميل الصفحة واضغط زر توليد، ثم اختر «السماح».' : host.sample ? '<span class="ok-text">✓ متاح.</span> لا تحتاج مفتاح API: عند الضغط على أي زر «توليد» ستُسأل مرة واحدة للسماح، ويُحتسب الاستخدام من حسابك على Claude.' : 'غير متاح في هذا العرض.'}</p>
      </div>` : ''}
      <div class="notice">
        <p><strong>ما الذي يعمل بدون AI؟</strong> كل شيء ما عدا الشرح العربي المولّد: رفع واستخراج PDF، تقسيم المحاضرة، عرض النص الأصلي مع إبراز المصطلحات والنقاط المهمة، أسئلة MCQ مستخرجة من جمل المحاضرة (إكمال الفراغ وتصنيف النقاط)، ملخص الحفظ من جمل المحاضرة، تتبع التقدم، ومراجعة الأخطاء.</p>
        <p><strong>ما الذي يتطلب AI؟</strong> الشرح المبسّط بالعربية، جداول المقارنة المكتوبة، أسئلة MCQ مع شرح عربي، وملخص الحفظ بالعربية. تُرسل نصوص القسم الحالي فقط إلى Anthropic عند الضغط على زر التوليد، ويُطلب من النموذج الالتزام بنص القسم حصراً، ويُستبعد أي سؤال لا يُعثر على جملته المصدر في النص.</p>
        <p class="small">${inClaudeViewer ? 'داخل claude.ai: يُرسل نص القسم إلى Claude عبر حسابك عند الضغط على زر التوليد فقط.' : ''} عند الاستضافة الخاصة: المفتاح يُستخدم مباشرة من متصفحك (يدفع حسابك تكلفة الاستخدام). لا تستخدم هذا على جهاز مشترك. افتراضياً يُحفظ المفتاح لهذه الجلسة فقط.</p>
      </div>
      ${inClaudeViewer ? '<p class="small muted">داخل claude.ai لا يمكن للصفحة الاتصال بخوادم خارجية، لذا يُستخدم Claude من حسابك بدلاً من مفتاح API. خيار المفتاح أدناه مخصص لتشغيل التطبيق على استضافتك الخاصة.</p>' : ''}
      <form id="ai-form" class="form" autocomplete="off" ${inClaudeViewer ? 'hidden' : ''}>
        <label>مفتاح Anthropic API
          <input type="password" id="api-key" dir="ltr" placeholder="sk-ant-..." value="${esc(s.apiKey || '')}">
        </label>
        <label>النموذج
          <select id="model">${MODELS.map(m => `<option value="${m.id}" ${m.id === s.model ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
        </label>
        <label class="check"><input type="checkbox" id="remember" ${s.rememberKey ? 'checked' : ''}> تذكّر المفتاح على هذا الجهاز (localStorage)</label>
        <div class="form-actions">
          <button type="submit" class="btn primary" id="test-btn">حفظ واختبار الاتصال</button>
          <button type="button" class="btn ghost danger" data-action="remove-key" ${s.apiKey ? '' : 'disabled'}>حذف المفتاح</button>
        </div>
        <p id="ai-status" class="${aiReady() ? 'ok-text' : 'muted'}">${aiReady() ? `✓ متصل (${esc(s.model)})` : 'غير متصل'}</p>
      </form>
    </section>
    <section class="card">
      <h2>البيانات والتقدم</h2>
      <p class="muted small">يُحفظ التقدم في localStorage والمحاضرات المستخرجة في IndexedDB داخل هذا المتصفح.${est ? ` الاستخدام الحالي: ${(est.usage / 1048576).toFixed(1)}MB.` : ''}</p>
      <div class="form-actions wrap">
        <button class="btn" data-action="export-progress">تصدير التقدم (JSON)</button>
        <label class="btn">استيراد التقدم<input type="file" id="import-file" accept="application/json,.json" hidden></label>
        <button class="btn ghost" data-action="clear-ai-cache">مسح محتوى AI المخزّن</button>
        <button class="btn ghost danger" data-action="reset-progress">تصفير كل التقدم</button>
        <button class="btn ghost danger" data-action="delete-all">حذف كل البيانات</button>
      </div>
    </section>
    <section class="card">
      <h2>كيف يعمل التطبيق</h2>
      <ol class="how">
        <li>يقرأ pdf.js ملفك داخل المتصفح ويستخرج النص سطراً سطراً مع حجم الخط ونوعه.</li>
        <li>تُكتشف عناوين الشرائح والعناوين الفرعية من الخط، وتُحذف الترويسات المتكررة وأرقام الصفحات، ثم يُقسّم النص إلى أقسام صغيرة قابلة للمراجعة.</li>
        <li>لا يُضاف أي محتوى طبي من خارج ملفك. إذا كان الملف ممسوحاً ضوئياً (صور فقط) سيظهر خطأ واضح لأن التطبيق لا يجري OCR.</li>
      </ol>
    </section>`;

  document.getElementById('ai-form').addEventListener('submit', async e => {
    e.preventDefault();
    const key = document.getElementById('api-key').value.trim();
    const status = document.getElementById('ai-status');
    const btn = document.getElementById('test-btn');
    app.settings = { ...app.settings, apiKey: key, model: document.getElementById('model').value, rememberKey: document.getElementById('remember').checked, aiVerified: false };
    settingsStore.save(app.settings);
    if (!key) { status.className = 'error-text'; status.textContent = 'أدخل المفتاح أولاً.'; renderHeader(); return; }
    btn.disabled = true;
    status.className = 'muted';
    status.innerHTML = '<span class="spinner"></span> جارٍ الاختبار…';
    try {
      await testConnection(app.settings);
      app.settings.aiVerified = true;
      settingsStore.save(app.settings);
      status.className = 'ok-text';
      status.textContent = `✓ متصل (${app.settings.model})`;
      toast('تم ربط AI بنجاح', 'ok');
    } catch (err) {
      status.className = 'error-text';
      status.textContent = '✗ ' + err.message;
    } finally {
      btn.disabled = false;
      renderHeader();
    }
  });
  document.getElementById('import-file').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      app.state.importJson(await f.text());
      app.lectures.forEach(l => app.state.syncLecture(l));
      app.state.save();
      toast('تم استيراد التقدم', 'ok');
    } catch (err) {
      toast('فشل الاستيراد: ' + err.message, 'error');
    }
    e.target.value = '';
  });
}

/* ---------------- actions ---------------- */

async function runAi(kind) {
  const ctx = app.ctx;
  if (!ctx || !aiReady()) return;
  const key = `${kind}:${ctx.prefix}`;
  if (app.busy[key]) return;
  app.busy[key] = true;
  delete app.aiErrors[key];
  render();
  try {
    let out;
    if (kind === 'explain') out = await explainSection(app.settings, ctx.lecture, ctx.section);
    else if (kind === 'mcq') {
      out = await generateQuestions(app.settings, ctx.lecture, ctx.section);
      if (!out.questions.length) throw new Error(`لم يجتز أي سؤال مولّد فحص المصدر (استُبعد ${out.rejected}). جرّب مرة أخرى.`);
      ensureQuizState(ctx.sp).index = 0;
    } else out = await memorizeSection(app.settings, ctx.lecture, ctx.section);
    await aiCache.put(key, out);
    toast('تم التوليد', 'ok');
  } catch (err) {
    app.aiErrors[key] = err.message || String(err);
    if (err.code === 'auth') { app.settings.aiVerified = false; settingsStore.save(app.settings); }
    if (err.code === 'host_unavailable') toast(err.message, 'warn', 6000);
  } finally {
    delete app.busy[key];
    render();
  }
}

function currentStudy() {
  const ctx = app.ctx;
  return ctx && route().name === 'study' ? ctx : null;
}

function goSection(lecture, i) { navigate(H.study(lecture.id, i)); }

const actions = {
  continue() {
    const t = app.state.continueTarget(app.lectures);
    if (t) goSection(t.lecture, t.sectionIndex);
  },
  'open-lecture'(d) {
    const l = lectureById(d.id);
    if (!l) return;
    const i = app.state.nextIncompleteIndex(l);
    goSection(l, i >= 0 ? i : 0);
  },
  async 'rename-lecture'(d) {
    const l = lectureById(d.id);
    const name = await ask({ title: 'إعادة تسمية المحاضرة', input: l.name, ok: 'حفظ' });
    if (name && name.trim()) {
      l.name = name.trim();
      await lectureStore.put(l);
      render();
    }
  },
  async 'reset-lecture'(d) {
    const l = lectureById(d.id);
    if (await ask({ title: 'تصفير التقدم', message: `تصفير تقدم "${l.name}"؟ ستُحذف الإجابات والأخطاء الخاصة بها.`, ok: 'تصفير', danger: true })) { app.state.resetLecture(l); toast('تم تصفير التقدم'); render(); }
  },
  async 'remove-lecture'(d) {
    const l = lectureById(d.id);
    if (!await ask({ title: 'حذف المحاضرة', message: `حذف "${l.name}" وكل تقدمها من هذا المتصفح؟`, ok: 'حذف', danger: true })) return;
    try {
      await lectureStore.remove(l.id);
      await aiCache.removeByPrefix('explain:' + l.id);
      await aiCache.removeByPrefix('mcq:' + l.id);
      await aiCache.removeByPrefix('memo:' + l.id);
      app.lectures = app.lectures.filter(x => x.id !== l.id);
      app.pools.delete(l.id);
      app.state.resetLecture(l);
      app.state.forgetLecture(l.id);
      toast('تم حذف المحاضرة');
    } catch (err) {
      toast('تعذّر الحذف: ' + err.message, 'error');
    }
    render();
  },
  'go-stage'(d) {
    const c = currentStudy();
    if (!c) return;
    app.state.setStage(c.lecture, c.idx, +d.stage);
    render();
  },
  next() {
    const c = currentStudy();
    if (!c) return;
    if (c.stage < 4) {
      if (c.stage === 2 && c.questions.length && !sectionQuizSummary(c.sp, c.questions).done) { toast('أجب على جميع الأسئلة أولاً', 'warn'); return; }
      app.state.setStage(c.lecture, c.idx, c.stage + 1);
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!c.sp.completed) app.state.markCompleted(c.lecture, c.idx, true);
    if (c.idx < c.lecture.sections.length - 1) {
      goSection(c.lecture, c.idx + 1);
      window.scrollTo({ top: 0 });
    } else {
      const p = app.state.lectureProgress(c.lecture);
      toast(p.completed === p.total ? `أنهيت محاضرة "${c.lecture.name}" بالكامل 🎉` : `وصلت لآخر قسم. بقي ${p.remaining} قسم غير مكتمل.`, 'ok', 5000);
      navigate(H.home);
    }
  },
  prev() {
    const c = currentStudy();
    if (!c) return;
    if (c.stage > 1) { app.state.setStage(c.lecture, c.idx, c.stage - 1); render(); return; }
    if (c.idx > 0) goSection(c.lecture, c.idx - 1);
  },
  complete() {
    const c = currentStudy();
    app.state.markCompleted(c.lecture, c.idx, true);
    toast('تم تعليم القسم كمكتمل ✓', 'ok');
    render();
  },
  uncomplete() {
    const c = currentStudy();
    app.state.markCompleted(c.lecture, c.idx, false);
    render();
  },
  pick(d) {
    const c = currentStudy();
    const q = c.questions[ensureQuizState(c.sp).index];
    if (c.sp.quiz.answers[q.id]) return;
    app.pending[q.id] = +d.index;
    render();
  },
  'submit-answer'() {
    const c = currentStudy();
    const quiz = ensureQuizState(c.sp);
    const q = c.questions[quiz.index];
    const chosen = app.pending[q.id];
    if (chosen == null || quiz.answers[q.id]) return;
    submitAnswer(app.state.progress, { lectureId: c.lecture.id, sectionId: c.section.id, sectionTitle: c.section.title, lectureName: c.lecture.name, question: q, chosenIndex: chosen });
    delete app.pending[q.id];
    app.state.save();
    render();
  },
  'quiz-jump'(d) { const c = currentStudy(); ensureQuizState(c.sp).index = +d.index; app.state.save(); render(); },
  'quiz-next'() { const c = currentStudy(); const qz = ensureQuizState(c.sp); qz.index = Math.min(qz.index + 1, c.questions.length - 1); app.state.save(); render(); },
  'quiz-prev'() { const c = currentStudy(); const qz = ensureQuizState(c.sp); qz.index = Math.max(qz.index - 1, 0); app.state.save(); render(); },
  'ai-generate'(d) { runAi(d.kind); },
  async 'ai-clear-mcq'() {
    const c = currentStudy();
    await aiCache.removeByPrefix('mcq:' + c.prefix);
    ensureQuizState(c.sp).index = 0;
    app.state.save();
    render();
  },
  'review-start'() {
    const filter = route().args[0] || null;
    const queue = openMistakes(app.state.progress, filter).map(m => m.key);
    app.review = { queue, i: 0, results: {}, pending: null, finished: false };
    render();
  },
  'review-pick'(d) { if (app.review && !app.review.results[app.review.queue[app.review.i]]) { app.review.pending = +d.index; render(); } },
  'review-submit'() {
    const rv = app.review;
    if (!rv || rv.pending == null) return;
    const key = rv.queue[rv.i];
    const correct = retryMistake(app.state.progress, key, rv.pending);
    rv.results[key] = { chosen: rv.pending, correct };
    rv.pending = null;
    app.state.save();
    render();
  },
  'review-next'() {
    const rv = app.review;
    if (rv.i < rv.queue.length - 1) { rv.i++; rv.pending = null; }
    else { rv.queue = []; rv.finished = true; }
    render();
  },
  'review-end'() { app.review = null; render(); },
  'clear-resolved'() {
    const filter = route().args[0] || null;
    for (const [k, m] of Object.entries(app.state.progress.mistakes)) if (m.resolved && (!filter || m.lectureId === filter)) delete app.state.progress.mistakes[k];
    app.state.save();
    render();
  },
  'remove-key'() {
    app.settings = { ...app.settings, apiKey: '', aiVerified: false };
    settingsStore.save(app.settings);
    toast('تم حذف المفتاح');
    render();
  },
  async 'export-progress'() {
    const filename = `pathology-study-desk-progress-${new Date().toISOString().slice(0, 10)}.json`;
    if (inClaudeViewer) {
      try {
        const dl = await window.claude.use('downloads');
        if (dl) { await dl.save({ filename, data: app.state.exportJson() }); toast('تم حفظ الملف', 'ok'); return; }
      } catch (e) {
        if (e && e.code === 'cancelled') return;
      }
      await ask({ title: 'تصدير التقدم', message: 'تعذّر تنزيل الملف هنا. انسخ النص التالي واحفظه:', input: app.state.exportJson(), ok: 'تم' });
      return;
    }
    const blob = new Blob([app.state.exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  },
  async 'clear-ai-cache'() {
    if (!await ask({ title: 'مسح محتوى AI', message: 'مسح كل الشروح والأسئلة المولّدة بالذكاء الاصطناعي؟', ok: 'مسح', danger: true })) return;
    await aiCache.clear();
    toast('تم المسح');
  },
  async 'reset-progress'() {
    if (!await ask({ title: 'تصفير كل التقدم', message: 'تصفير كل التقدم والنتائج والأخطاء؟ ستبقى المحاضرات المرفوعة.', ok: 'تصفير', danger: true })) return;
    app.state.resetAll();
    app.lectures.forEach(l => app.state.syncLecture(l));
    app.state.save();
    toast('تم تصفير التقدم');
    render();
  },
  async 'delete-all'() {
    if (!await ask({ title: 'حذف كل البيانات', message: 'حذف كل المحاضرات والتقدم والإعدادات من هذا المتصفح؟ لا يمكن التراجع.', ok: 'حذف الكل', danger: true })) return;
    await lectureStore.clear();
    await aiCache.clear();
    app.state.resetAll();
    settingsStore.clear();
    app.settings = settingsStore.load();
    app.lectures = [];
    app.pools.clear();
    toast('تم حذف كل البيانات');
    navigate(H.home);
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (fn) { e.preventDefault(); fn(el.dataset, el); }
});

document.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea, select')) return;
  const c = currentStudy();
  if (app.review && app.review.queue.length && route().name === 'mistakes') {
    if (/^[1-4]$/.test(e.key)) actions['review-pick']({ index: +e.key - 1 });
    else if (e.key === 'Enter') { const done = app.review.results[app.review.queue[app.review.i]]; done ? actions['review-next']() : actions['review-submit'](); }
    return;
  }
  if (c && c.stage === 2 && c.questions.length) {
    const q = c.questions[ensureQuizState(c.sp).index];
    if (/^[1-4]$/.test(e.key) && +e.key <= q.options.length) actions.pick({ index: +e.key - 1 });
    else if (e.key === 'Enter' && app.pending[q.id] != null) actions['submit-answer']();
  }
});

/* ---------------- render loop ---------------- */

async function render() {
  const token = ++app.renderToken;
  renderHeader();
  const r = route();
  try {
    if (r.name === 'study') await renderStudy(r.args[0], r.args[1], token);
    else if (r.name === 'mistakes') renderMistakes(r.args[0]);
    else if (r.name === 'settings') await renderSettings();
    else renderDashboard();
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="card error-card" role="alert"><h2>حدث خطأ</h2><p>${esc(err.message || String(err))}</p><a class="btn" href="${H.home}">العودة للوحة</a></div>`;
  }
}

window.addEventListener('hashchange', () => { if (route().name !== 'mistakes') app.review = null; render(); });
app.state.onChange(() => renderHeader());

async function init() {
  try {
    app.lectures = await lectureStore.all();
  } catch (err) {
    console.error(err);
    toast('تعذّر فتح قاعدة البيانات المحلية: ' + err.message + ' — لن تُحفظ المحاضرات.', 'error', 8000);
    app.lectures = [];
  }
  app.lectures.forEach(l => app.state.syncLecture(l));
  // Drop progress for lectures that no longer exist.
  for (const id of Object.keys(app.state.progress.lectures)) if (!lectureById(id)) delete app.state.progress.lectures[id];
  app.state.save();
  render();
  if (inClaudeViewer) detectHost().then(() => render());
}

init();
