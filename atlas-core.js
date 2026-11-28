const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];

const STORAGE_STATE_KEY = 'atlas_v5_repo_state';
const STORAGE_AI_KEY = 'atlas_v5_any_ai_key';
const STORAGE_AI_CUSTOM = 'atlas_v5_custom_endpoint';
const MAX_PDF_BYTES = 500 * 1024 * 1024;
const WEEK_DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
const TIERS = ['E', 'D', 'C', 'B', 'A', 'S'];

const SUBJECT_LIST = [
  'اللغة العربية - نحو', 'اللغة العربية - بلاغة', 'اللغة العربية - أدب ونصوص',
  'اللغة الإنجليزية', 'اللغة الفرنسية', 'اللغة الألمانية',
  'الرياضيات البحتة', 'الرياضيات التطبيقية',
  'الفيزياء', 'الكيمياء', 'الأحياء', 'الجيولوجيا',
  'التاريخ', 'الجغرافيا', 'الفلسفة والمنطق', 'علم النفس والاجتماع',
  'القرآن الكريم', 'الفقه', 'التفسير', 'الحديث', 'التوحيد'
];

const INITIAL_STATE = {
  profile: { name: 'طالب ATLAS', year: 'الصف الثالث الثانوي', track: 'عام - علمي' },
  accent: 'gold',
  lang: 'ar',
  books: 0,
  hours: 0,
  lessons: 0,
  rank: 'E',
  sourceText: '',
  sourceName: '',
  summary: '',
  points: [],
  mindMap: [],
  questions: [],
  stepsDone: [false, false, false],
  sessions: [],
  bestScore: 0
};

let state = loadState();
let pickedPdf = null, quizSession = null, quizTicker = null, toastTimer = null;

function normalizeTier(v) {
  const up = String(v || '').trim().toUpperCase();
  return TIERS.includes(up) ? up : 'E';
}

function scoreToTier(pct) {
  if (pct >= 95) return 'S';
  if (pct >= 85) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 55) return 'C';
  if (pct >= 40) return 'D';
  return 'E';
}

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_STATE_KEY) || '{}');
    const merged = {
      ...structuredClone(INITIAL_STATE),
      ...raw,
      profile: { ...INITIAL_STATE.profile, ...(raw.profile || {}) }
    };
    merged.rank = normalizeTier(merged.rank);
    return merged;
  } catch {
    return structuredClone(INITIAL_STATE);
  }
}

function persistState() {
  localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(state));
  renderHome();
}

function notify(msg) {
  const el = $('#atlasToast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3800);
}

function esc(str = '') {
  return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* Dock Jelly Indicator */
function moveDockBubble(activeBtn) {
  const bubble = $('#dockBubble');
  const dock = $('.jelly-dock');
  if (!bubble || !activeBtn || !dock) return;
  const dRect = dock.getBoundingClientRect();
  const bRect = activeBtn.getBoundingClientRect();
  const x = bRect.left - dRect.left - 6;
  bubble.style.width = `${bRect.width}px`;
  bubble.style.transform = `translateX(${x}px)`;
}

function goToPage(pageKey) {
  const target = $(`#view-${pageKey}`);
  if (!target) return;
  $$('.atlas-page').forEach(p => p.classList.remove('active'));
  target.classList.add('active');

  $$('.dock-btn').forEach(btn => {
    const match = btn.dataset.nav === pageKey;
    btn.classList.toggle('active', match);
    if (match) moveDockBubble(btn);
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function applyAccentColor(accent) {
  state.accent = accent;
  document.body.dataset.accent = accent;
  $$('.accent-swatch').forEach(s => s.classList.toggle('selected', s.dataset.accent === accent));
  persistState();
}

function applyLang() {
  const en = state.lang === 'en';
  document.documentElement.lang = en ? 'en' : 'ar';
  document.documentElement.dir = en ? 'ltr' : 'rtl';
  $('#langSwitchBtn').textContent = en ? 'AR' : 'EN';

  const i18n = {
    navHome: ['الرئيسية', 'Home'],
    navBooks: ['الكتب', 'Books'],
    navStudio: ['الاستوديو', 'Studio'],
    navSchedule: ['الجدول', 'Plan'],
    navSettings: ['الإعدادات', 'Settings'],
    greet: ['أهلاً،', 'Hello,'],
    goBooks: ['تحليل رابط أو كتاب', 'Analyze URL / Book'],
    goStudio: ['فتح الاستوديو والخرائط', 'Open Studio & Maps'],
    progressLabel: ['الإنجاز', 'Progress'],
    statBooks: ['الكتب والروابط', 'Sources'],
    statBooksSub: ['مصادر محللة', 'Analyzed'],
    statHours: ['ساعات المذاكرة', 'Hours'],
    statHoursSub: ['ساعات مكتملة', 'Completed'],
    statLessons: ['الحصص المنجزة', 'Lessons'],
    statLessonsSub: ['من الجدول', 'From plan'],
    statRank: ['الرتبة الحالية', 'Rank'],
    statRankSub: ['سلم E ← S', 'Tier E ← S'],
    rankLadderTitle: ['سلم الرتب', 'Rank Ladder'],
    booksTitle: ['مختبر الروابط والكتب السريع', 'Fast Link & Book Lab'],
    booksSub: ['الصق رابط كتاب مباشر أو رابط صفحة/مقال ليتم جلبه وتحليله وبناء الخريطة الذهنية فورًا، أو ارفع PDF وابحث عن الكتب.', 'Paste a direct book or article URL for fast analysis & mind map, or upload PDF / search books.'],
    fastLinkLabel: ['رابط كتاب أو مصدر مباشر للتحليل السريع', 'Direct Book or Source URL for Fast Analysis'],
    fastAnalyzeBtn: ['جلب وتحليل الآن ✦', 'Fetch & Analyze ✦'],
    tabPdf: ['ملف PDF من الجهاز', 'Local PDF'],
    tabSearch: ['بحث في الكتب المفتوحة', 'Open Books Search'],
    tabPaste: ['لصق نص مباشر', 'Direct Text'],
    dropPdfTitle: ['اسحب ملف PDF هنا أو اضغط للاختيار', 'Drop PDF here or click to select'],
    remove: ['إزالة', 'Remove'],
    fromPage: ['من صفحة', 'From page'],
    toPage: ['إلى صفحة', 'To page'],
    extractBtn: ['استخراج النص', 'Extract Text'],
    searchBtn: ['بحث', 'Search'],
    readyTextTitle: ['النص الجاهز للتحليل', 'Ready Text'],
    buildStudioBtn: ['تحليل وبناء الخريطة الذهنية ✦', 'Analyze & Build Mind Map ✦'],
    clearBtn: ['مسح', 'Clear'],
    studioTitle: ['الاستوديو والخرائط الذهنية', 'AI Mind Map & Studio'],
    studyChecklistTitle: ['خطوات المذاكرة قبل الاختبار', 'Pre-Quiz Study Steps'],
    studyChecklistSub: ['أكمل الخطوات الثلاث لفتح اختبار تحديد الرتبة (E ← S)', 'Complete all 3 steps to unlock E → S rank quiz'],
    chkSummary: ['قرأت الملخص', 'Read summary'],
    chkMindMap: ['استعرضت الخريطة الذهنية', 'Explored mind map'],
    chkPoints: ['راجعت النقاط المحورية', 'Reviewed key points'],
    summaryHeading: ['الملخص الذكي', 'Smart Summary'],
    mindMapHeading: ['الخريطة الذهنية التفاعلية', 'Interactive Mind Map'],
    pointsHeading: ['النقاط والمفاهيم المحورية', 'Key Concepts'],
    questionsHeading: ['بنك الأسئلة المتوقعة', 'Expected Q&A'],
    quizHeading: ['اختبار تحديد الرتبة (E → S)', 'Rank Test (E → S)'],
    quizLocked: ['مغلق — أكمل خطوات المذاكرة الثلاث بنسبة 100%', 'Locked — Complete 100% of study steps'],
    startQuizBtn: ['بدء الاختبار ✦', 'Start Test ✦'],
    scheduleTitle: ['جدول المذاكرة الأسبوعي', 'Weekly Study Planner'],
    scheduleSub: ['إدارة حصصك الأسبوعية وتتبّع إنجازك.', 'Manage weekly sessions and progress.'],
    addSessionTitle: ['إضافة حصة', 'Add Session'],
    subjectLabel: ['المادة', 'Subject'],
    topicLabel: ['عنوان الحصة أو الموضوع', 'Topic'],
    dayLabel: ['اليوم', 'Day'],
    timeLabel: ['الوقت', 'Time'],
    durationLabel: ['المدة (دقيقة)', 'Duration (min)'],
    saveSessionBtn: ['حفظ في الجدول', 'Save Session'],
    weekListTitle: ['حصص الأسبوع', 'Weekly Sessions'],
    settingsTitle: ['الإعدادات ومفاتيح الذكاء الاصطناعي', 'Settings & Universal AI'],
    settingsSub: ['يشغّل أي مفتاح AI تملكه تلقائيًا أو يعمل عبر السحابة المجانية والمحلل المدمج دون توقف.', 'Runs any AI key automatically or via free cloud & local engine.'],
    aiBoxTitle: ['تشغيل أي مفتاح AI تلقائيًا', 'Universal AI Key Runner'],
    activateKeyBtn: ['تفعيل', 'Activate'],
    customEndpointLabel: ['رابط مزوّد مخصص أو نموذج محدد (اختياري)', 'Custom Endpoint | Model (Optional)'],
    profileTitle: ['بيانات الطالب', 'Student Profile'],
    nameLabel: ['الاسم', 'Name'],
    yearLabel: ['الصف', 'Grade'],
    trackLabel: ['الشعبة', 'Track'],
    saveProfileBtn: ['حفظ البيانات', 'Save Profile'],
    backupTitle: ['البيانات والضبط', 'Backup & Reset'],
    exportBtn: ['تصدير نسخة (JSON)', 'Export (JSON)'],
    resetBtn: ['إعادة ضبط', 'Reset']
  };

  $$('[data-i18n]').forEach(el => {
    const pair = i18n[el.dataset.i18n];
    if (pair) el.textContent = pair[en ? 1 : 0];
  });

  renderHome();
  requestAnimationFrame(() => {
    const activeDock = $('.dock-btn.active');
    if (activeDock) moveDockBubble(activeDock);
  });
}

function paintRank(tier) {
  const t = normalizeTier(tier);
  $('#statRankLetter').textContent = t;
  $('#rankLadderBadge').textContent = `${state.lang === 'en' ? 'Rank' : 'الرتبة'}: ${t}`;
  $$('.ladder-node').forEach(node => node.classList.toggle('active', node.dataset.tier === t));
}

function renderHome() {
  const p = state.profile;
  $('#homeStudentName').textContent = p.name;
  $('#homeStudentMeta').textContent = `${p.year} — ${p.track} | تحليل سريع بالروابط والكتب والخرائط الذهنية مع رتب E → S.`;

  const doneSessions = state.sessions.filter(s => s.done);
  state.lessons = doneSessions.length;
  state.hours = doneSessions.reduce((acc, s) => acc + (Number(s.duration) || 0) / 60, 0);

  const pct = Math.min(100, Math.round((state.stepsDone.filter(Boolean).length / 3) * 100));
  $('#homeProgressPct').textContent = `${pct}%`;
  $('#homeProgressCircle').style.strokeDashoffset = 326.7 - (326.7 * pct / 100);

  $('#statBooksCount').textContent = state.books;
  $('#statHoursCount').textContent = Number(state.hours || 0).toFixed(1);
  $('#statLessonsCount').textContent = state.lessons;
  paintRank(state.rank);

  $('#homeActivityText').textContent = state.sourceName
    ? `آخر مصدر تم تحليله: ${state.sourceName}`
    : 'جاهز للبدء: ضع رابط كتاب أو مقال أو ارفع PDF ليتم تحليله وبناء خريطته الذهنية.';
}

/* Link + PDF + Search Ingestion */
function setIngestProgress(pct, label) {
  $('#ingestProgressBox').classList.remove('hidden');
  $('#ingestBarFill').style.width = `${pct}%`;
  $('#ingestPercentText').textContent = `${Math.round(pct)}%`;
  $('#ingestStatusText').textContent = label;
}

class ChunkReaderTransport {
  constructor(file, Base) {
    const t = new Base(file.size, new Uint8Array(0));
    t.requestDataRange = (begin, end) => {
      file.slice(begin, end).arrayBuffer().then(buf => t.onDataRange(begin, new Uint8Array(buf)));
    };
    return t;
  }
}

async function readPdfSource(source, label, autoAnalyze = false) {
  setIngestProgress(8, 'جارٍ تحميل محرك PDF السريع...');
  const pdfjs = await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs';

  const task = source instanceof File
    ? pdfjs.getDocument({ range: new ChunkReaderTransport(source, pdfjs.PDFDataRangeTransport), rangeChunkSize: 1024 * 1024, disableStream: true, disableAutoFetch: true })
    : pdfjs.getDocument({ data: source });

  const doc = await task.promise;
  const from = Math.max(1, Math.min(doc.numPages, Number($('#pdfFromPage').value) || 1));
  const to = Math.max(from, Math.min(doc.numPages, Number($('#pdfToPage').value) || Math.min(doc.numPages, 30)));
  $('#pdfToPage').value = to;

  const pagesText = [];
  for (let p = from; p <= to; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const line = tc.items.map(i => i.str || '').join(' ').replace(/\s+/g, ' ').trim();
    if (line) pagesText.push(`[صفحة ${p}]\n${line}`);
    setIngestProgress(((p - from + 1) / (to - from + 1)) * 100, `استخراج صفحة ${p} من ${to}...`);
    page.cleanup();
  }

  const combined = pagesText.join('\n\n').trim();
  $('#sourceTextEditor').value = combined;
  syncEditorMeta();
  state.books += 1;
  state.sourceName = label;
  state.sourceText = combined;
  persistState();
  setIngestProgress(100, `تم استخراج ${to - from + 1} صفحة.`);

  if (autoAnalyze && combined) {
    goToPage('studio');
    await buildStudioFromText(combined);
  } else {
    notify('تم استخراج النص بنجاح!');
  }
}

async function analyzeDirectLink(rawUrl, autoToStudio = true) {
  const url = (rawUrl || '').trim();
  if (!url) return notify('الصق رابط الكتاب أو الصفحة أولًا.');
  const btn = $('#quickAnalyzeUrlBtn');
  btn.disabled = true;
  setIngestProgress(15, 'جارٍ جلب محتوى الرابط...');

  try {
    let resp;
    try {
      resp = await fetch(url);
      if (!resp.ok) throw new Error('Direct fetch blocked');
    } catch {
      setIngestProgress(40, 'استخدام بوابة القراءة السريعة للروابط...');
      resp = await fetch(`https://r.jina.ai/${url}`);
    }

    const cType = resp.headers.get('content-type') || '';
    const hostname = (() => { try { return new URL(url).hostname; } catch { return 'رابط كتاب'; } })();

    if (cType.includes('application/pdf') || url.toLowerCase().endsWith('.pdf')) {
      const bytes = new Uint8Array(await resp.arrayBuffer());
      await readPdfSource(bytes, url.split('/').pop() || hostname, autoToStudio);
    } else {
      const raw = await resp.text();
      const text = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (text.length < 60) throw new Error('المحتوى المستخرج من الرابط قصير جدًا أو محمي.');
      const clipped = text.slice(0, 120000);
      $('#sourceTextEditor').value = clipped;
      syncEditorMeta();
      state.books += 1;
      state.sourceName = hostname;
      state.sourceText = clipped;
      persistState();
      setIngestProgress(100, 'تم جلب محتوى الرابط بنجاح.');

      if (autoToStudio) {
        goToPage('studio');
        await buildStudioFromText(clipped);
      } else {
        notify('تم جلب نص الرابط!');
      }
    }
  } catch (err) {
    setIngestProgress(0, 'فشل جلب الرابط.');
    notify(`تعذر جلب الرابط: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

function initBooksLab() {
  $$('.mode-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      $$('.mode-tab').forEach(t => t.classList.remove('active'));
      $$('.mode-pane').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      $(`#${tab.dataset.tab}`).classList.add('active');
    });
  });

  $('#quickAnalyzeUrlBtn').addEventListener('click', () => analyzeDirectLink($('#quickBookUrl').value, true));
  $('#quickBookUrl').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); analyzeDirectLink($('#quickBookUrl').value, true); }
  });

  const fileInput = $('#pdfFileInput'), drop = $('#pdfDropZone');
  fileInput.addEventListener('change', e => pickFile(e.target.files[0]));
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('dragover'); }));
  drop.addEventListener('drop', e => pickFile(e.dataTransfer.files[0]));

  function pickFile(f) {
    if (!f) return;
    if (f.size > MAX_PDF_BYTES) return notify('حجم الملف يتجاوز 500MB.');
    pickedPdf = f;
    $('#pdfSelectedName').textContent = f.name;
    $('#pdfSelectedSize').textContent = `${(f.size / 1024 / 1024).toFixed(1)} MB`;
    $('#pdfSelectedBar').classList.remove('hidden');
    $('#extractPdfBtn').disabled = false;
  }

  $('#clearPdfBtn').addEventListener('click', () => {
    pickedPdf = null; fileInput.value = '';
    $('#pdfSelectedBar').classList.add('hidden');
    $('#extractPdfBtn').disabled = true;
  });

  $('#extractPdfBtn').addEventListener('click', async () => {
    if (!pickedPdf) return;
    $('#extractPdfBtn').disabled = true;
    try { await readPdfSource(pickedPdf, pickedPdf.name, false); }
    catch (err) { notify(`تعذر قراءة الملف: ${err.message}`); }
    finally { $('#extractPdfBtn').disabled = false; }
  });

  $('#bookSearchBtn').addEventListener('click', findOpenBooks);
  $('#bookQueryInput').addEventListener('keydown', e => { if (e.key === 'Enter') findOpenBooks(); });

  $('#runStudioAnalysisBtn').addEventListener('click', async () => {
    const txt = $('#sourceTextEditor').value.trim();
    if (!txt) return;
    goToPage('studio');
    await buildStudioFromText(txt);
  });

  $('#clearSourceEditorBtn').addEventListener('click', () => {
    $('#sourceTextEditor').value = '';
    syncEditorMeta();
  });

  $('#sourceTextEditor').addEventListener('input', syncEditorMeta);
}

async function findOpenBooks() {
  const q = $('#bookQueryInput').value.trim();
  if (!q) return notify('اكتب اسم الكتاب أو الموضوع أولًا.');
  const box = $('#bookSearchResults');
  box.innerHTML = '<div class="muted-note">جارٍ البحث...</div>';

  try {
    const res = await fetch(`https://gutendex.com/books/?search=${encodeURIComponent(q)}`);
    const json = await res.json();
    const items = (json.results || []).slice(0, 6);
    if (!items.length) {
      box.innerHTML = '<div class="muted-note">لا توجد نتائج. جرّب البحث بالإنجليزية أو باسم المؤلف.</div>';
      return;
    }

    box.innerHTML = items.map((b, i) => {
      const link = b.formats['text/plain; charset=utf-8'] || b.formats['text/plain'] || b.formats['text/html'];
      const author = b.authors?.[0]?.name || 'غير محدد';
      return `<div class="search-hit">
        <div><strong>${esc(b.title)}</strong><small>${esc(author)}</small></div>
        <button type="button" class="jelly-btn-accent" data-pick-book="${i}" ${link ? '' : 'disabled'}>جلب وتحليل</button>
      </div>`;
    }).join('');

    $$('[data-pick-book]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const b = items[Number(btn.dataset.pickBook)];
        const link = b.formats['text/plain; charset=utf-8'] || b.formats['text/plain'] || b.formats['text/html'];
        if (!link) return;
        btn.disabled = true;
        btn.textContent = 'جارٍ الجلب...';
        try {
          const r = await fetch(`https://r.jina.ai/${link}`);
          const text = (await r.text()).trim().slice(0, 120000);
          $('#sourceTextEditor').value = text;
          syncEditorMeta();
          state.books += 1;
          state.sourceName = b.title;
          state.sourceText = text;
          persistState();
          goToPage('studio');
          await buildStudioFromText(text);
        } catch {
          notify('تعذر تحميل نص الكتاب.');
        } finally {
          btn.disabled = false;
          btn.textContent = 'جلب وتحليل';
        }
      });
    });
  } catch {
    box.innerHTML = '<div class="muted-note">تعذر الاتصال بمكتبة الكتب المفتوحة.</div>';
  }
}

function syncEditorMeta() {
  const len = $('#sourceTextEditor').value.length;
  $('#sourceCharCounter').textContent = `${len.toLocaleString()} chars`;
  $('#runStudioAnalysisBtn').disabled = len === 0;
}

/* Universal AI Engine (Any Key + Custom Endpoint + Free Cloud + Local Fallback) */
function parseJsonLoose(raw) {
  if (!raw) return null;
  const clean = String(raw).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try { return JSON.parse(clean); } catch {}
  const m = clean.match(/\{[\s\S]*\}/);
  if (m) {
    try { return JSON.parse(m[0]); } catch {}
  }
  return null;
}

async function postChatCompletions(endpoint, apiKey, model, promptText, maxTokens = 2400) {
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: promptText }],
      temperature: 0.3,
      max_tokens: maxTokens
    })
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(`[${res.status}] ${errJson.error?.message || res.statusText}`);
  }
  const json = await res.json();
  const content = json.choices?.[0]?.message?.content || '';
  if (!content) throw new Error('رد فارغ من المزوّد');
  return content;
}

async function postGeminiDirect(apiKey, model, promptText, maxTokens = 2400) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: maxTokens }
    })
  });
  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(`[${res.status}] ${errJson.error?.message || res.statusText}`);
  }
  const json = await res.json();
  const text = json.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
  if (!text) throw new Error('رد فارغ من Gemini');
  return text;
}

async function runUniversalAI(promptText, maxTokens = 2400) {
  const key = (localStorage.getItem(STORAGE_AI_KEY) || '').trim();
  const customRaw = (localStorage.getItem(STORAGE_AI_CUSTOM) || '').trim();
  const failures = [];

  // 1. Custom endpoint if configured
  if (customRaw) {
    const [epPart, modelPart] = customRaw.split('|').map(s => s.trim());
    if (epPart) {
      try {
        const text = await postChatCompletions(epPart, key, modelPart || 'gpt-4o-mini', promptText, maxTokens);
        return { text, engine: modelPart || 'Custom AI' };
      } catch (e) {
        failures.push(`Custom: ${e.message}`);
      }
    }
  }

  // 2. Auto-detect key type & try compatible providers
  if (key) {
    if (key.startsWith('gsk_')) {
      for (const m of ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']) {
        try {
          const text = await postChatCompletions('https://api.groq.com/openai/v1/chat/completions', key, m, promptText, maxTokens);
          return { text, engine: `Groq (${m})` };
        } catch (e) { failures.push(`${m}: ${e.message}`); }
      }
    } else if (key.startsWith('sk-or-')) {
      for (const m of ['openrouter/free', 'meta-llama/llama-3.3-70b-instruct:free', 'google/gemma-3-27b-it:free']) {
        try {
          const text = await postChatCompletions('https://openrouter.ai/api/v1/chat/completions', key, m, promptText, maxTokens);
          return { text, engine: `OpenRouter (${m})` };
        } catch (e) { failures.push(`${m}: ${e.message}`); }
      }
    } else if (key.startsWith('sk-')) {
      try {
        const text = await postChatCompletions('https://api.openai.com/v1/chat/completions', key, 'gpt-4o-mini', promptText, maxTokens);
        return { text, engine: 'OpenAI (gpt-4o-mini)' };
      } catch (e) { failures.push(`OpenAI: ${e.message}`); }
    } else {
      for (const m of ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash']) {
        try {
          const text = await postGeminiDirect(key, m, promptText, maxTokens);
          return { text, engine: m };
        } catch (e) { failures.push(`${m}: ${e.message}`); }
      }
    }
  }

  // 3. Free keyless cloud endpoint
  try {
    const text = await postChatCompletions('https://text.pollinations.ai/openai', '', 'openai', promptText, maxTokens);
    return { text, engine: 'Free Cloud AI' };
  } catch (e) {
    failures.push(`Free Cloud: ${e.message}`);
  }

  throw new Error(failures.join(' | '));
}

const STOP_WORDS = new Set(('من في على إلى عن مع هذا هذه ذلك التي الذي هو هي كان كانت يتم تم قد أو ثم كما حيث عند بين بعد قبل كل بعض أكثر أقل جدًا أيضا فإن إن أن لا ما لم لن سوف يمكن تكون يكون وهي وهو them they with from that this have were will into your about there which their then than when what where also such very have has are was for and the you').split(/\s+/));

function localFallbackBuild(text) {
  const sentences = text.replace(/\s+/g, ' ').split(/(?<=[.!؟?])\s+/).map(s => s.trim()).filter(s => s.length > 35);
  const words = (text.toLowerCase().match(/[\u0600-\u06ff]{3,}|[a-z]{4,}/g) || []).filter(w => !STOP_WORDS.has(w));
  const freq = {};
  words.forEach(w => freq[w] = (freq[w] || 0) + 1);
  const topWords = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x[0]);

  const summary = sentences.slice(0, 6).join('\n\n') || text.slice(0, 1000);
  const points = topWords.slice(0, 6).map(w => ({ title: w, detail: `محور متكرر في النص (${freq[w]} مرات).` }));
  const mindMap = [];
  for (let i = 0; i < topWords.length; i += 3) {
    const group = topWords.slice(i, i + 3);
    if (group.length) mindMap.push({ title: group.join(' • '), children: group.map(g => `فرع: ${g}`) });
  }
  const questions = points.slice(0, 5).map(p => ({
    q: `ما دور «${p.title}» في المحتوى المحلل؟`,
    a: `يُعد «${p.title}» عنصرًا رئيسيًا في النص.`,
    options: [`عنصر رئيسي ورد في النص (${p.title})`, 'معلومة خارج النص', 'مصطلح غير مرتبط', 'لا شيء مما سبق'],
    correct: 0
  }));

  return { summary, points, mindMap, questions };
}

async function buildStudioFromText(text) {
  $('#studioSummaryBox').textContent = 'جارٍ التحليل وبناء الخريطة الذهنية...';
  const prompt = `حلل النص الدراسي التالي وأعد JSON فقط دون أي كلام إضافي بالبنية التالية:
{"summary":"ملخص واضح ومنظم في 4 فقرات","points":[{"title":"مفهوم","detail":"شرح موجز"}],"mindMap":[{"title":"فرع رئيسي","children":["فرع فرعي 1","فرع فرعي 2"]}],"questions":[{"q":"سؤال","a":"الإجابة","options":["اختيار 1","اختيار 2","اختيار 3","اختيار 4"],"correct":0}]}
النص:\n${text.slice(0, 75000)}`;

  let built = null, engineName = 'المحلل السريع';
  try {
    const aiOut = await runUniversalAI(prompt, 2400);
    engineName = aiOut.engine;
    const parsed = parseJsonLoose(aiOut.text);
    built = parsed && parsed.summary ? parsed : { ...localFallbackBuild(text), summary: aiOut.text.slice(0, 1800) };
  } catch (err) {
    built = localFallbackBuild(text);
    notify(`تم التحليل عبر المحلل المدمج (${err.message.slice(0, 85)})`);
  }

  state.summary = built.summary;
  state.points = built.points || [];
  state.mindMap = built.mindMap || [];
  state.questions = built.questions || [];
  state.sourceText = text;
  persistState();

  paintStudio();
  $('#studioEngineLabel').textContent = `${state.sourceName || 'مصدر دراسي'} • (${engineName})`;
}

function paintStudio() {
  $('#studioSummaryBox').textContent = state.summary || 'لم يتم تحليل مصدر بعد.';
  $('#studioPointsList').innerHTML = (state.points || []).map(p => `<li><b>${esc(p.title)}</b> — ${esc(p.detail || '')}</li>`).join('') || '<li class="muted-note">ستظهر أهم النقاط المستخرجة هنا.</li>';

  const branches = (state.mindMap || []).slice(0, 6);
  $('#studioMindMapBox').innerHTML = branches.length
    ? `<div class="mm-branches">${branches.map(b => `
        <div class="mm-branch">
          <div class="mm-node" onclick="this.parentElement.classList.toggle('collapsed')">${esc(b.title)} ▾</div>
          <div class="mm-children">${(b.children || []).map(c => `<div class="mm-leaf">${esc(c)}</div>`).join('')}</div>
        </div>`).join('')}</div>`
    : '<div class="muted-note">ستظهر فروع الخريطة الذهنية هنا فور التحليل؛ اضغط على أي فرع لطيّه أو فتحه.</div>';

  $('#studioQuestionsList').innerHTML = (state.questions || []).map((q, i) => `<div class="qa-row"><b>${i + 1}. ${esc(q.q)}</b><p>${esc(q.a)}</p></div>`).join('') || 'لا توجد أسئلة بعد.';

  ['chkSummary', 'chkMindMap', 'chkPoints'].forEach((id, idx) => { $('#' + id).checked = !!state.stepsDone[idx]; });
  refreshStepsGate();
}

function refreshStepsGate() {
  state.stepsDone = [$('#chkSummary').checked, $('#chkMindMap').checked, $('#chkPoints').checked];
  const pct = Math.round((state.stepsDone.filter(Boolean).length / 3) * 100);
  $('#studioStepPct').textContent = `${pct}%`;
  $('#studioStepBar').style.width = `${pct}%`;
  $('#startRankQuizBtn').disabled = pct < 100 || !state.questions.length;
  $('#quizGateLabel').textContent = pct === 100 ? '✦ الاختبار جاهز لرفع رتبتك (E → S)!' : 'مغلق — أكمل خطوات المذاكرة الثلاث بنسبة 100%';
  persistState();
}

/* Rank Quiz (E -> S) */
function launchRankQuiz() {
  const qs = (state.questions || []).slice(0, 8);
  if (!qs.length) return;
  quizSession = { questions: qs, idx: 0, lives: 3, correctCount: 0, locked: false, sec: 20 };
  $('#rankQuizBox').classList.remove('hidden');
  renderQuizStep();
}

function renderQuizStep() {
  clearInterval(quizTicker);
  quizSession.locked = false;
  quizSession.sec = 20;
  const item = quizSession.questions[quizSession.idx];

  $('#quizCounter').textContent = `${quizSession.idx + 1} / ${quizSession.questions.length}`;
  $('#quizLives').textContent = '♥ '.repeat(quizSession.lives);
  $('#quizClock').textContent = `${quizSession.sec}s`;
  $('#quizProgressFill').style.width = `${(quizSession.idx / quizSession.questions.length) * 100}%`;
  $('#quizPromptText').textContent = item.q;
  $('#quizAnswerFeedback').textContent = '';
  $('#nextQuizBtn').classList.add('hidden');

  const opts = Array.isArray(item.options) ? item.options : [item.a, 'اختيار غير صحيح', 'خيار مستبعد', 'لا شيء مما سبق'];
  $('#quizChoicesGrid').innerHTML = opts.map((o, i) => `<button type="button" class="choice-btn" data-choice="${i}">${esc(o)}</button>`).join('');
  $$('.choice-btn').forEach(b => b.addEventListener('click', () => pickQuizAnswer(Number(b.dataset.choice))));

  quizTicker = setInterval(() => {
    quizSession.sec--;
    $('#quizClock').textContent = `${quizSession.sec}s`;
    if (quizSession.sec <= 0) pickQuizAnswer(-1);
  }, 1000);
}

function pickQuizAnswer(chosen) {
  if (!quizSession || quizSession.locked) return;
  quizSession.locked = true;
  clearInterval(quizTicker);
  const item = quizSession.questions[quizSession.idx];
  const rightIdx = Number.isInteger(item.correct) ? item.correct : 0;
  const isRight = chosen === rightIdx;
  if (isRight) quizSession.correctCount++; else quizSession.lives--;

  $$('.choice-btn').forEach((b, i) => {
    b.disabled = true;
    if (i === rightIdx) b.classList.add('correct');
    else if (i === chosen) b.classList.add('wrong');
  });

  $('#quizLives').textContent = '♥ '.repeat(Math.max(0, quizSession.lives));
  $('#quizAnswerFeedback').textContent = isRight ? 'إجابة صحيحة!' : `الإجابة الصحيحة: ${item.a}`;
  $('#nextQuizBtn').classList.remove('hidden');
}

function advanceQuizStep() {
  if (quizSession.idx === quizSession.questions.length - 1 || quizSession.lives <= 0) {
    clearInterval(quizTicker);
    const pct = Math.round((quizSession.correctCount / quizSession.questions.length) * 100);
    state.bestScore = Math.max(state.bestScore || 0, pct);
    const tierEarned = scoreToTier(pct);
    if (TIERS.indexOf(tierEarned) > TIERS.indexOf(normalizeTier(state.rank))) {
      state.rank = tierEarned;
    } else if (!state.rank) {
      state.rank = tierEarned;
    }
    persistState();

    $('#rankQuizBox').classList.add('hidden');
    $('#modalRankGlyph').textContent = state.rank;
    $('#modalRankHeading').textContent = `رتبة الاختبار: ${tierEarned}`;
    $('#modalRankBody').textContent = `نتيجتك: ${quizSession.correctCount} من ${quizSession.questions.length} (${pct}%). رتبتك الحالية: ${state.rank}`;
    $('#rankModal').classList.remove('hidden');
    return;
  }
  quizSession.idx++;
  renderQuizStep();
}

/* Schedule */
function initPlanner() {
  $('#sessionSubject').innerHTML = SUBJECT_LIST.map(s => `<option>${esc(s)}</option>`).join('');
  $('#sessionDay').innerHTML = WEEK_DAYS.map(d => `<option>${d}</option>`).join('');

  $('#addSessionForm').addEventListener('submit', e => {
    e.preventDefault();
    const topic = $('#sessionTopic').value.trim();
    if (!topic) return;
    state.sessions.push({
      id: Date.now().toString(36),
      subject: $('#sessionSubject').value,
      title: topic,
      day: $('#sessionDay').value,
      time: $('#sessionTime').value,
      duration: Number($('#sessionDuration').value),
      done: false
    });
    $('#sessionTopic').value = '';
    persistState();
    paintPlanner();
    notify('تمت إضافة الحصة.');
  });
  paintPlanner();
}

function paintPlanner() {
  const wrap = $('#weekSessionsContainer');
  if (!wrap) return;
  $('#sessionsTotalBadge').textContent = `${state.sessions.length} حصص`;
  if (!state.sessions.length) {
    wrap.innerHTML = '<div class="muted-note">لا توجد حصص مجدولة بعد.</div>';
    return;
  }

  wrap.innerHTML = WEEK_DAYS.map(day => {
    const items = state.sessions.filter(s => s.day === day);
    if (!items.length) return '';
    return `<div class="day-block"><h4>${day}</h4>${items.map(s => `
      <div class="session-card ${s.done ? 'done' : ''}">
        <input type="checkbox" data-sess-done="${s.id}" ${s.done ? 'checked' : ''} />
        <div class="session-body">
          <div class="session-name">${esc(s.title)}</div>
          <div class="session-sub">${esc(s.subject)} • ${s.time} • ${s.duration} د</div>
        </div>
        <div class="session-del"><button type="button" data-sess-del="${s.id}">×</button></div>
      </div>`).join('')}</div>`;
  }).join('');

  $$('[data-sess-done]').forEach(el => el.addEventListener('change', () => {
    const s = state.sessions.find(x => x.id === el.dataset.sessDone);
    if (s) { s.done = el.checked; persistState(); paintPlanner(); }
  }));

  $$('[data-sess-del]').forEach(el => el.addEventListener('click', () => {
    state.sessions = state.sessions.filter(x => x.id !== el.dataset.sessDel);
    persistState();
    paintPlanner();
  }));
}

/* Settings & Universal AI */
function updateAiStatusBadge() {
  const hasKey = !!(localStorage.getItem(STORAGE_AI_KEY) || '').trim();
  const hasCustom = !!(localStorage.getItem(STORAGE_AI_CUSTOM) || '').trim();
  const badge = $('#aiModeBadge');
  badge.textContent = hasCustom ? 'مزوّد مخصص مفعّل ✓' : (hasKey ? 'مفتاح AI مفعّل ✓' : 'سحابي مجاني نشط ✓');
  badge.classList.add('online');
}

function initSettings() {
  $('#universalApiKeyInput').value = localStorage.getItem(STORAGE_AI_KEY) || '';
  $('#customEndpointInput').value = localStorage.getItem(STORAGE_AI_CUSTOM) || '';
  updateAiStatusBadge();

  $('#activateKeyBtn').addEventListener('click', () => {
    const k = $('#universalApiKeyInput').value.trim();
    const ep = $('#customEndpointInput').value.trim();
    if (k) localStorage.setItem(STORAGE_AI_KEY, k);
    else localStorage.removeItem(STORAGE_AI_KEY);
    if (ep) localStorage.setItem(STORAGE_AI_CUSTOM, ep);
    else localStorage.removeItem(STORAGE_AI_CUSTOM);
    updateAiStatusBadge();
    notify(k || ep ? 'تم تفعيل إعدادات الذكاء الاصطناعي!' : 'الوضع السحابي المجاني جاهز للعمل!');
  });

  $('#clearAiKeyBtn').addEventListener('click', () => {
    localStorage.removeItem(STORAGE_AI_KEY);
    localStorage.removeItem(STORAGE_AI_CUSTOM);
    $('#universalApiKeyInput').value = '';
    $('#customEndpointInput').value = '';
    updateAiStatusBadge();
    notify('تمت إزالة المفتاح والعودة للوضع السحابي المجاني.');
  });

  $('#testAiBtn').addEventListener('click', async () => {
    const k = $('#universalApiKeyInput').value.trim();
    const ep = $('#customEndpointInput').value.trim();
    if (k) localStorage.setItem(STORAGE_AI_KEY, k);
    if (ep) localStorage.setItem(STORAGE_AI_CUSTOM, ep);
    notify('جارٍ اختبار الاتصال...');
    try {
      const res = await runUniversalAI('Reply with OK', 15);
      updateAiStatusBadge();
      notify(`الاتصال ناجح عبر ${res.engine} ✦`);
    } catch (err) {
      notify(`تنبيه الاتصال: ${err.message}`);
    }
  });

  $('#profileNameInput').value = state.profile.name;
  $('#profileYearSelect').value = state.profile.year;
  $('#profileTrackSelect').value = state.profile.track;

  $('#studentProfileForm').addEventListener('submit', e => {
    e.preventDefault();
    state.profile = {
      name: $('#profileNameInput').value.trim() || 'طالب ATLAS',
      year: $('#profileYearSelect').value,
      track: $('#profileTrackSelect').value
    };
    persistState();
    notify('تم حفظ البيانات.');
  });

  $('#langSwitchBtn').addEventListener('click', () => {
    state.lang = state.lang === 'ar' ? 'en' : 'ar';
    applyLang();
    persistState();
  });

  $('#exportJsonBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'atlas-v5-repo-backup.json';
    a.click();
  });

  $('#resetAllBtn').addEventListener('click', () => {
    if (!confirm('إعادة ضبط جميع بيانات ATLAS v5؟')) return;
    localStorage.clear();
    location.reload();
  });
}

function bootAtlas() {
  document.body.dataset.accent = state.accent || 'gold';
  $$('.accent-swatch').forEach(sw => {
    sw.classList.toggle('selected', sw.dataset.accent === state.accent);
    sw.addEventListener('click', () => applyAccentColor(sw.dataset.accent));
  });

  $$('.dock-btn').forEach(b => b.addEventListener('click', () => goToPage(b.dataset.nav)));
  $$('[data-nav]').forEach(b => {
    if (!b.classList.contains('dock-btn')) b.addEventListener('click', () => goToPage(b.dataset.nav));
  });

  $('#chkSummary').addEventListener('change', refreshStepsGate);
  $('#chkMindMap').addEventListener('change', refreshStepsGate);
  $('#chkPoints').addEventListener('change', refreshStepsGate);
  $('#startRankQuizBtn').addEventListener('click', launchRankQuiz);
  $('#nextQuizBtn').addEventListener('click', advanceQuizStep);
  $('#closeRankModalBtn').addEventListener('click', () => $('#rankModal').classList.add('hidden'));

  initBooksLab();
  initPlanner();
  initSettings();
  applyLang();
  paintStudio();
  renderHome();

  window.addEventListener('resize', () => {
    const activeDock = $('.dock-btn.active');
    if (activeDock) moveDockBubble(activeDock);
  });

  requestAnimationFrame(() => {
    const activeDock = $('.dock-btn.active');
    if (activeDock) moveDockBubble(activeDock);
  });

  if (state.sourceText) {
    $('#sourceTextEditor').value = state.sourceText;
    syncEditorMeta();
  }
}

bootAtlas();
