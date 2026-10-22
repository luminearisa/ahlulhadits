const $ = (s) => document.querySelector(s);
const api = (p) => fetch(p).then((r) => r.json());
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const state = {
  books: [], book: null, current: null, mode: 'hadith',
  cache: { hadith: null, service: null },
  showDiac: true, showNum: true, showPage: true, showComments: true, zoom: 1,
  services: null, serviceCats: [], svcTab: '', dockCollapsed: true,
  takhrijFilter: null,
};

async function navigateTo(id, kind) {
  if (!id) return;
  if (kind === 'service') {
    if (state.mode !== 'service') await switchMode('service');
    await showItem(id, 'service');
  } else {
    if (state.mode !== 'hadith') await switchMode('hadith');
    await showItem(id, 'hadith');
  }
}

/* =======================================================================
   Markup renderer — meniru HadithXSL.xsl + base.html milik aplikasi asli
   ======================================================================= */

function parseMarkup(src) {
  const root = { name: '#root', attrs: {}, children: [] };
  const stack = [root];
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { pushText(src.slice(i)); break; }
    if (lt > i) pushText(src.slice(i, lt));
    const gt = src.indexOf('>', lt + 1);
    if (gt < 0) { pushText(src.slice(lt)); break; }
    let inner = src.slice(lt + 1, gt).trim();
    i = gt + 1;
    if (!inner) continue;
    if (inner[0] === '/') {
      const name = inner.slice(1).trim();
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === name) { stack.length = k; break; }
      }
      continue;
    }
    const selfClose = inner.endsWith('/');
    if (selfClose) inner = inner.slice(0, -1).trim();
    const sp = inner.search(/[\s]/);
    const name = (sp < 0 ? inner : inner.slice(0, sp)).trim();
    if (!name) continue;
    const attrs = {};
    const rest = sp < 0 ? '' : inner.slice(sp);
    const re = /([^\s=]+)\s*=\s*"([^"]*)"/g;
    let m;
    while ((m = re.exec(rest))) attrs[m[1]] = m[2];
    const node = { name, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
  }
  function pushText(t) {
    if (!t) return;
    if (t.includes('&')) {
      t = t.replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+);/g, (all, e) => {
        if (e === 'amp') return '&';
        if (e === 'lt') return '<';
        if (e === 'gt') return '>';
        if (e === 'quot') return '"';
        if (e === 'apos') return "'";
        if (e === 'nbsp') return '\u00a0';
        return String.fromCharCode(Number(e.slice(1)));
      });
    }
    stack[stack.length - 1].children.push({ text: t });
  }
  return root;
}

const DROP = new Set([
  'متن_مخفي', 'سند_مخفي', 'تعليق_مخفي', 'ترقيم_حرف', 'إضافي',
  'مصطلح_متون_مخفي', 'شرح_مخفي',
]);

function stripDiacritics(s) {
  return s.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g, '');
}

function textOf(n) {
  if (n.text !== undefined) return n.text;
  return (n.children || []).map(textOf).join('');
}

function renderChildren(node, opt) {
  return node.children.map((c) => renderNode(c, opt)).join('');
}

function renderNode(n, opt) {
  if (n.text !== undefined) {
    const t = opt.diac ? n.text : stripDiacritics(n.text);
    return esc(t).replace(/\n/g, '<br>');
  }
  const name = n.name;
  const A = n.attrs || {};
  if (DROP.has(name)) return '';
  const kids = () => renderChildren(n, opt);
  switch (name) {
    case 'الصفحات':
      return `<span class="Page" title="رقم الجزء/رقم الصفحة"><img class="pgico" src="assets/Hadith.png" alt="">[${esc(A['جزء'] || '')}/${esc(A['صفحة'] || '')}] </span>`;
    case 'الجزء':
      return `<span class="Part" title="رقم الجزء">[${esc(A['جزء'] || A['رقم'] || '')}] </span>`;
    case 'رقم_حديث':
    case 'رقم_حديث_للعرض':
      if (A['نوع'] !== 'مطبوع') return '';
      return `<span class="HadithNum">${kids()}</span>`;
    case 'نه':
    case 'NewLine':
      return '<br>';
    case 'Enter':
    case 'Paragraph':
      return '.<br>';
    case 'متن': {
      const inner = kids();
      return A['Highlight'] === 'True'
        ? `<span class="Matn"><span class="Highlight">${inner}</span></span>`
        : `<span class="Matn">${inner}</span>`;
    }
    case 'قرآن': {
      const verses = n.children.filter((c) => c.name === 'آية');
      if (!verses.length) return kids();
      let out = '<span class="Quran">{</span>';
      verses.forEach((v, idx) => {
        if (idx) out += '<span class="Quran">*</span>';
        out += renderNode(v, opt);
      });
      out += '<span class="Quran">}</span>';
      return out;
    }
    case 'آية': {
      const title = `${A['السورة'] || ''}: ${A['الآية'] || ''}`;
      const link = String(A['ربط'] || '').trim();
      const attrs = link ? ` data-kind="ayah" data-link="${esc(link)}" data-sura="${esc(A['السورة'] || '')}" data-aya="${esc(A['الآية'] || '')}"` : '';
      return `<span class="Quran${link ? ' lnk ayah' : ''}" title="${esc(title)}"${attrs}>${kids()}</span>`;
    }
    case 'راوي': {
      const link = String(A['ربط'] || '').trim();
      const name = String(A['اسم'] || '').trim();
      return link
        ? `<span class="lnk rawy" data-kind="rawy" data-link="${esc(link)}" data-name="${esc(name)}">${kids()}</span>`
        : kids();
    }
    case 'غريب': {
      const link = String(A['ربط'] || '').trim();
      return link
        ? `<span class="lnk gharib" data-kind="gharib" data-link="${esc(link)}">${kids()}</span>`
        : kids();
    }
    case 'علم_رجل':
    case 'علم_نساء':
    case 'علم_نبي': {
      const link = String(A['ربط'] || '').trim();
      const name = textOf(n);
      return link
        ? `<span class="lnk alam" data-kind="alam" data-link="${esc(link)}" data-name="${esc(name)}">${kids()}</span>`
        : kids();
    }
    case 'علم_مكان': {
      const link = String(A['ربط'] || '').trim();
      return link
        ? `<span class="lnk gharib" data-kind="gharib" data-link="${esc(link)}" data-sub="place">${kids()}</span>`
        : kids();
    }
    case 'مصطلح_صيغ':
    case 'مصطلح_متون':
    case 'مصطلح':
      return `<span class="term" title="مصطلح حديثي">${kids()}</span>`;
    case 'قول':
      return `<span class="quote">${kids()}</span>`;
    case 'عنوان_رئيسي':
      return `<span class="MainTitle">${kids()}</span><br>`;
    case 'عنوان_فرعي':
      return `<span class="SubTitle">${kids()}</span>`;
    case 'شعر': {
      const lines = n.children.filter((c) => c.name === 'شطر_بيت');
      if (!lines.length) return kids();
      const width = lines.length === 3 ? '40%' : '80%';
      let rows = '';
      for (let i = 0; i < lines.length; i += 2) {
        const a = lines[i], b = lines[i + 1];
        rows += '<tr>';
        if (b) {
          rows += `<td class="Poetry" width="45%">${renderNode(a, opt)}</td>` +
                  '<td width="10%"></td>' +
                  `<td class="Poetry" width="45%">${renderNode(b, opt)}</td>`;
        } else {
          rows += `<td class="Poetry">${renderNode(a, opt)}</td>`;
        }
        rows += '</tr>';
      }
      return `<table class="PoetryTable" width="${width}" align="center">${rows}</table>`;
    }
    case 'هامش':
      return `<span class="fn"><a class="FootNoteLink" title="${esc(textOf(n))}">(${esc(A['ID'] || '')})</a></span>`;
    case 'Margin':
      return '<hr class="margin-rule">' + kids();
    case 'FootNote':
      return `<span class="FootNote"><a class="FootNoteLink">(${esc(A['ID'] || '')})</a> ${kids()}</span><br>`;
    case 'نص':
    case 'هامش_مخفي':
      return '';
    default: {
      const inner = kids();
      if (A['Highlight'] === 'True') return `<span class="Highlight">${inner}</span>`;
      return inner;
    }
  }
}

function renderMarkup(raw, opt) {
  if (!raw) return '';
  const src = String(raw);
  if (src.indexOf('<') < 0) return esc(opt.diac ? src : stripDiacritics(src));
  return renderChildren(parseMarkup(src), opt);
}

function plainText(raw) {
  if (!raw) return '';
  return parseMarkup(String(raw)).children.map(function walk(n) {
    if (n.text !== undefined) return n.text;
    return n.children.map(walk).join('');
  }).join('').replace(/[ \t]+/g, ' ').trim();
}

/* =======================================================================
   Tree
   ======================================================================= */
const apiBase = () => state.mode === 'service' ? '/api/service' : '/api/book';
const itemUrl = (id, mode) => (mode || state.mode) === 'service' ? `/api/service/item/${id}` : `/api/item/${id}`;
const chapterUrl = (id, mode) => `/api/chapter/${id}?kind=${(mode || state.mode) === 'service' ? 'service' : 'hadith'}`;

async function loadBooks(mode) {
  if (!state.cache[mode]) {
    state.cache[mode] = await api(mode === 'service' ? '/api/services' : '/api/books');
  }
  return state.cache[mode];
}

async function switchMode(mode) {
  state.mode = mode;
  document.querySelectorAll('.ttab').forEach((t) => t.classList.remove('active'));
  $(mode === 'service' ? '#tabService' : '#tabHadith').classList.add('active');
  state.books = await loadBooks(mode);
  renderBooks();
}


const MENUS = {
  file: [
    ['طباعة الصفحة', () => $('#printBtn').click()],
    ['نسخ النص', () => $('#copyBtn').click()],
    ['---'],
    ['إغلاق', () => window.close()],
  ],
  edit: [
    ['نسخ', () => $('#copyBtn').click()],
    ['تحديد الكل', () => {
      const r = document.createRange();
      r.selectNodeContents($('#pageBody'));
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    }],
  ],
  view: [
    ['عرض الحديث', () => $('#btnHadith').click()],
    ['عرض الصفحة', () => $('#btnPage').click()],
    ['عرض التخريج', () => $('#btnTakhrij').click()],
    ['عرض السند', () => $('#btnIsnad').click()],
    ['المتون المجمعة', () => $('#btnMatn').click()],
    ['---'],
    ['إظهار/إخفاء التشكيل', () => $('#toggleDiac').click()],
    ['ترقيم الأحاديث', () => $('#toggleNum').click()],
    ['إظهار الجزء والصفحة', () => $('#togglePageInfo').click()],
    ['إظهار/إخفاء التعليقات', () => $('#toggleComments').click()],
    ['إظهار/إخفاء الشجرة', () => $('#toggleTree').click()],
  ],
  search: [
    ['بحث في النصوص', () => { $('#searchOverlay').classList.remove('hidden'); $('#searchInput').focus(); }],
    ['بحث في الرواة', openRawySearch],
    ['النطاق / مقارنة الكتب', openCompare],
  ],
  tools: [
    ['كتب المتون', () => switchMode('hadith')],
    ['الكتب الخدمية', () => switchMode('service')],
    ['---'],
    ['خدمات الحديث', () => openServiceTab('takhrij')],
    ['إحصائيات البرنامج', openStats],
    ['تعريفات الكتب', openDefinitions],
    ['إعدادات البرنامج', openSettings],
  ],
  help: [
    ['حول البرنامج', showAbout],
    ['تعليمات الاستخدام', () => showInfo('تعليمات الاستخدام',
      '<div class="txt">اختر كتابًا من الشجرة، ثم افتح الباب أو الحديث. تظهر خدمات الحديث أسفل الصفحة: التخريج، الأحكام، الأسانيد، المتون المقارنة، الشواهد، الشروح، الموضوعات، والمتون المجمعة. اضغط على أي راوٍ أو لفظة غريبة أو آية في النص لعرض مادتها.</div>')],
  ],
};

function onMenuBar(e) {
  const b = e.target.closest('nav button[data-menu]');
  if (!b) return;
  const pop = $('#menuPop');
  if (!pop.classList.contains('hidden') && pop.dataset.key === b.dataset.menu) {
    pop.classList.add('hidden');
    return;
  }
  const items = MENUS[b.dataset.menu] || [];
  pop.innerHTML = items.map((it, i) =>
    it[0] === '---' ? '<div class="sep"></div>' : `<button data-mi="${i}">${esc(it[0])}</button>`
  ).join('');
  pop.dataset.key = b.dataset.menu;
  pop.classList.remove('hidden');
  const r = b.getBoundingClientRect();
  const w = pop.offsetWidth;
  pop.style.top = r.bottom + 'px';
  pop.style.left = Math.max(4, Math.min(r.right - w, innerWidth - w - 6)) + 'px';
  pop.onclick = (ev) => {
    const mb = ev.target.closest('button[data-mi]');
    if (!mb) return;
    pop.classList.add('hidden');
    const fn = items[Number(mb.dataset.mi)]?.[1];
    if (fn) fn();
  };
}

async function showAbout() {
  $('#aboutOverlay').classList.remove('hidden');
  try {
    const st = await api('/api/stats');
    $('#aboutStats').textContent =
      `الكتب: ${Number(st.books).toLocaleString('en-US')} · الأحاديث: ${Number(st.leaves).toLocaleString('en-US')} · نصوص الشروح: ${Number(st.services).toLocaleString('en-US')}`;
  } catch {}
}

async function boot() {
  /* Bind every control before any network call so the chrome stays usable
     even if a data request fails (offline, old cache, db busy, …). */
  $('#tree').addEventListener('click', onTreeClick);

  $('#tabHadith').addEventListener('click', () => switchMode('hadith'));
  $('#tabService').addEventListener('click', () => switchMode('service'));
  $('#pageBody').addEventListener('click', async (e) => {
    const l = e.target.closest('[data-kind]');
    if (l) {
      e.preventDefault();
      const kind = l.dataset.kind;
      if (kind === 'rawy') await openRawyLink(l.dataset.link, l.dataset.name || '');
      else if (kind === 'gharib') await openGharib(l.dataset.link, l.dataset.sub || '');
      else if (kind === 'ayah') await openAyah(l.dataset.link, l.textContent, l.dataset.sura, l.dataset.aya);
      else if (kind === 'alam') await openAlam(l.dataset.link, l.dataset.name || '');
      return;
    }
    const h = e.target.closest('.hitem');
    if (h) showItem(Number(h.dataset.id), state.mode);
  });

  $('#treeFilter').addEventListener('input', (e) => {
    const v = e.target.value.trim();
    document.querySelectorAll('#tree .tnode').forEach((n) => {
      n.style.display = !v || n.textContent.includes(v) ? '' : 'none';
    });
  });

  $('#toggleTree').addEventListener('click', () => $('#treepane').classList.toggle('hidden'));
  $('#closeTree').addEventListener('click', () => $('#treepane').classList.add('hidden'));
  $('#quickSearchBtn').addEventListener('click', () => openSearch($('#quickSearch').value));
  $('#quickSearch').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') openSearch(e.target.value);
  });
  $('#closeSearch').addEventListener('click', () => $('#searchOverlay').classList.add('hidden'));
  $('#doSearch').addEventListener('click', () => runSearch($('#searchInput').value));
  $('#searchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runSearch(e.target.value); });

  $('#prevBtn').addEventListener('click', () => go(state.current?.prev?.id));
  $('#nextBtn').addEventListener('click', () => go(state.current?.next?.id));
  $('#printBtn').addEventListener('click', () => window.print());
  $('#copyBtn').addEventListener('click', async () => {
    if (!state.current) return;
    const t = [$('#head').textContent, plainText(state.current.content || '')].join('\n\n');
    try { await navigator.clipboard.writeText(t); setStatus('تم النسخ'); }
    catch { setStatus('تعذّر النسخ'); }
  });
  $('#toggleDiac').addEventListener('click', () => {
    state.showDiac = !state.showDiac;
    if (state.current) {
      if (state.current.isChapter) showChapter(state.current.id, state.mode);
      else showItem(state.current.id, state.mode);
    }
  });
  $('#toggleNum').addEventListener('click', () => {
    state.showNum = !state.showNum;
    document.body.classList.toggle('hide-num', !state.showNum);
  });
  $('#togglePageInfo').addEventListener('click', () => {
    state.showPage = !state.showPage;
    document.body.classList.toggle('hide-page', !state.showPage);
  });
  $('#toggleComments').addEventListener('click', () => {
    state.showComments = !state.showComments;
    document.body.classList.toggle('hide-comments', !state.showComments);
  });

  const currentHadith = () => {
    if (!state.current) { setStatus('اختر حديثًا أولًا'); return false; }
    if (state.mode !== 'hadith') { setStatus('اختر حديثًا من كتب المتون'); return false; }
    return true;
  };
  $('#btnHadith').addEventListener('click', () => {
    if (!currentHadith()) return;
    if (state.current.isChapter) showChapter(state.current.id, 'hadith');
    else showItem(state.current.id, 'hadith');
  });
  $('#btnPage').addEventListener('click', () => openPageView());
  $('#btnTakhrij').addEventListener('click', () => openServiceTab('takhrij'));
  $('#btnIsnad').addEventListener('click', () => openServiceTab('asanid'));
  $('#btnMatn').addEventListener('click', () => openServiceTab(state.serviceCats?.some((c) => c.key === 'compound') ? 'compound' : 'matn'));
  $('#btnScope').addEventListener('click', openCompare);
  $('#btnRawySearch').addEventListener('click', openRawySearch);
  $('#btnEdition').addEventListener('click', openEdition);

  $('#serviceTabs').addEventListener('click', (e) => {
    const b = e.target.closest('.sd-tab[data-tab]');
    if (!b) return;
    state.svcTab = b.dataset.tab;
    state.dockCollapsed = false;
    renderServiceDock(state.services, true);
  });
  $('#serviceMin').addEventListener('click', () => {
    state.dockCollapsed = !state.dockCollapsed;
    $('#serviceDock').classList.toggle('collapsed', state.dockCollapsed);
  });
  $('#serviceClose').addEventListener('click', () => $('#serviceDock').classList.add('hidden'));
  $('#serviceContent').addEventListener('click', (e) => {
    const c = e.target.closest('#clearTakhrijFilter');
    if (c) { state.takhrijFilter = null; renderServiceDock(state.services, true); return; }
    const bf = e.target.closest('[data-book-filter]');
    if (bf) {
      state.takhrijFilter = Number(bf.dataset.bookFilter);
      renderServiceDock(state.services, true);
      return;
    }
    const sub = e.target.closest('[data-subject-id]');
    if (sub) { openSubject(Number(sub.dataset.subjectId)); return; }
    const rw = e.target.closest('[data-rawy-id]');
    if (rw) { openRawyById(Number(rw.dataset.rawyId)); return; }
    const nav = e.target.closest('[data-nav-id]');
    if (nav) navigateTo(Number(nav.dataset.navId), nav.dataset.navKind || 'hadith');
  });

  $('#infoBody').addEventListener('change', (e) => {
    const el = e.target.closest('[data-setting]');
    if (!el) return;
    const key = el.dataset.setting;
    if (key === 'diac') { state.showDiac = el.checked; if (state.current) (state.current.isChapter ? showChapter : showItem)(state.current.id, state.mode); }
    else if (key === 'num') { state.showNum = el.checked; document.body.classList.toggle('hide-num', !state.showNum); }
    else if (key === 'page') { state.showPage = el.checked; document.body.classList.toggle('hide-page', !state.showPage); }
    else if (key === 'comments') { state.showComments = el.checked; document.body.classList.toggle('hide-comments', !state.showComments); }
    else if (key === 'tree') { $('#treepane').classList.toggle('hidden', !el.checked); }
    else if (key === 'zoom') { state.zoom = Number(el.value) / 100; document.documentElement.style.setProperty('--doc-zoom', state.zoom); const zv = $('#zoomVal'); if (zv) zv.textContent = el.value + '%'; }
  });

  $('#closeInfo').addEventListener('click', () => $('#infoOverlay').classList.add('hidden'));
  $('#infoOverlay').addEventListener('click', (e) => { if (e.target.id === 'infoOverlay') e.currentTarget.classList.add('hidden'); });
  $('#infoBody').addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav-id]');
    if (nav) { $('#infoOverlay').classList.add('hidden'); navigateTo(Number(nav.dataset.navId), nav.dataset.navKind || 'hadith'); return; }
    const rw = e.target.closest('[data-rawy-id]');
    if (rw) { openRawyById(Number(rw.dataset.rawyId)); return; }
    const bd = e.target.closest('[data-book-def]');
    if (bd) {
      const id = Number(bd.dataset.bookDef);
      api('/api/books/' + id + '/definitions').then((b) => {
        if (!b) return;
        const a = b.author || {};
        showInfo('تعريف الكتاب', `<div class="kv"><b>الكتاب</b><span>${esc(b.Title || '')}</span></div>
          <div class="kv"><b>المؤلف</b><span>${esc(a.Name || '')}</span></div>
          <div class="kv"><b>الوفاة</b><span>${esc(a.DeathDate || '')}</span></div>
          <div class="txt">${esc(plainText(b.Summary || ''))}</div>`);
      });
    }
  });

  $('#closePage').addEventListener('click', () => $('#pageOverlay').classList.add('hidden'));
  $('#pageOverlay').addEventListener('click', (e) => { if (e.target.id === 'pageOverlay') e.currentTarget.classList.add('hidden'); });
  $('#pageBodyDlg').addEventListener('click', (e) => {
    const p = e.target.closest('[data-page-id]');
    if (p) { $('#pageOverlay').classList.add('hidden'); showItem(Number(p.dataset.pageId), 'hadith'); return; }
    const n = e.target.closest('[data-nav-id]');
    if (n) { $('#pageOverlay').classList.add('hidden'); navigateTo(Number(n.dataset.navId), n.dataset.navKind || 'hadith'); }
  });

  $('#closeRawy').addEventListener('click', () => $('#rawyOverlay').classList.add('hidden'));
  $('#rawyOverlay').addEventListener('click', (e) => { if (e.target.id === 'rawyOverlay') e.currentTarget.classList.add('hidden'); });
  $('#doRawySearch').addEventListener('click', () => runRawySearch($('#rawyInput').value));
  $('#rawyInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runRawySearch(e.target.value); });
  $('#rawyResults').addEventListener('click', (e) => {
    const r = e.target.closest('[data-rawy-id]');
    if (!r) return;
    $('#rawyOverlay').classList.add('hidden');
    openRawyById(Number(r.dataset.rawyId));
  });

  $('#closeCompare').addEventListener('click', () => $('#compareOverlay').classList.add('hidden'));
  $('#compareOverlay').addEventListener('click', (e) => { if (e.target.id === 'compareOverlay') e.currentTarget.classList.add('hidden'); });
  $('#compareBody').addEventListener('click', (e) => {
    if (e.target.closest('#runCompare')) { runCompare(); return; }
    const n = e.target.closest('[data-nav-id]');
    if (n) { $('#compareOverlay').classList.add('hidden'); navigateTo(Number(n.dataset.navId), n.dataset.navKind || 'hadith'); }
  });

  $('.menubar').addEventListener('click', onMenuBar);
  $('#closeAbout').addEventListener('click', () => $('#aboutOverlay').classList.add('hidden'));
  $('#aboutOverlay').addEventListener('click', (e) => { if (e.target.id === 'aboutOverlay') e.currentTarget.classList.add('hidden'); });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.menu-pop') && !e.target.closest('.menubar nav')) $('#menuPop').classList.add('hidden');
  });

  window.addEventListener('hashchange', routeFromHash);
  try {
    await switchMode('hadith');
    await routeFromHash();
  } catch (err) {
    setStatus('تعذّر الاتصال بالخادم — شغّل node server.js ثم حدّث الصفحة');
    console.error('boot data', err);
  }
}

async function routeFromHash() {
  const mh = location.hash.match(/hadith=(\d+)/);
  const ms = location.hash.match(/service=(\d+)/);
  try {
    if (ms) { await switchMode('service'); await go(Number(ms[1]), 'service'); }
    else if (mh) { if (state.mode !== 'hadith') await switchMode('hadith'); await go(Number(mh[1]), 'hadith'); }
  } catch (err) { console.error('route', err); }
}

function renderBooks() {
  const mode = state.mode;
  $('#tree').innerHTML = state.books.map((b) => {
    const count = mode === 'service' ? (b.leaves || 0) : (b.hadiths || 0);
    return `
    <div class="tnode lvl1" data-kind="book" data-id="${b.id}" data-lvl="1" data-title="${esc(b.title || '')}">
      <span class="tw">+</span>
      <img class="ic" src="assets/book.ico" alt="">
      <span class="lbl" title="${esc(b.title || '')}">${esc(b.title || 'كتاب ' + b.id)}</span>
      <span class="cnt">${Number(count).toLocaleString('en-US')}</span>
    </div>`;
  }).join('');
}

function bookLabel(b) {
  return b?.title || b?.shortTitle || `كتاب ${b?.id ?? ''}`;
}

async function onTreeClick(e) {
  const tw = e.target.closest('.tw');
  const node = e.target.closest('.tnode');
  if (!node) return;

  if (tw) {
    if (node.dataset.kind === 'book') { await openBook(node, false); return; }
    if (node.dataset.kind === 'branch') { await toggleBranch(node); return; }
    return;
  }

  document.querySelectorAll('#tree .tnode.sel').forEach((n) => n.classList.remove('sel'));
  node.classList.add('sel');
  const kind = node.dataset.kind;
  const id = Number(node.dataset.id);

  if (kind === 'book') { await openBook(node, true); return; }
  if (kind === 'branch') {
    await showChapter(id, state.mode);
    if (node.dataset.open !== '1') await expandNode(node);
    return;
  }
  if (kind === 'leaf') await showItem(id, state.mode);
}

async function openBook(node, navigate) {
  if (node.dataset.open === '1') { collapse(node); return; }
  const id = Number(node.dataset.id);
  state.book = state.books.find((b) => b.id === id) || { id, title: node.dataset.title };
  node.dataset.open = '1';
  node.classList.add('open');
  setTw(node, '−');
  setStatus('جارٍ فتح الكتاب…');
  /* Only the first level is materialised up-front; deeper levels load when a
     branch is expanded.  This keeps large books (10k+ leaves) responsive. */
  const roots = await api(`${apiBase()}/${id}/children?parent=0`);
  let firstEl = null, firstRow = null;
  for (const r of roots) {
    const el = addChild(node, r, 2);
    if (!firstEl) { firstEl = el; firstRow = r; }
  }
  setStatus(`${roots.length.toLocaleString('en-US')} عنصرًا`);
  if (navigate && firstRow) {
    firstEl.classList.add('sel');
    firstEl.scrollIntoView({ block: 'nearest' });
    if (firstRow.isLeaf === 0) {
      expandNode(firstEl).catch(() => {});
      await showChapter(firstRow.id, state.mode);
    } else {
      await showItem(firstRow.id, state.mode);
    }
  }
}

async function toggleBranch(node) {
  if (node.dataset.open === '1') collapse(node);
  else await expandNode(node);
}

function setTw(node, ch) {
  const tw = node.querySelector(':scope > .tw');
  if (tw) tw.textContent = ch;
}

function collapse(node) {
  node.dataset.open = '0';
  node.classList.remove('open');
  setTw(node, '+');
  const lvl = Number(node.dataset.lvl || 1);
  let n = node.nextElementSibling;
  while (n && Number(n.dataset.lvl || 0) > lvl) {
    const next = n.nextElementSibling;
    n.remove();
    n = next;
  }
}

async function expandNode(node) {
  node.dataset.open = '1';
  node.classList.add('open');
  setTw(node, '−');
  const rows = await api(`${apiBase()}/${state.book.id}/children?parent=${node.dataset.id}`);
  for (const r of rows) addChild(node, r, Number(node.dataset.lvl) + 1);
}

function addChild(after, r, lvl) {
  const el = document.createElement('div');
  const leaf = r.isLeaf === 1;
  const title = (r.tarf || '').trim() || (r.chapter || '').trim()
    || (r.section || '').trim() || '(بدون عنوان)';
  el.className = 'tnode lvl' + Math.min(lvl, 3) + (leaf ? ' leaf' : '');
  el.dataset.id = r.id;
  el.dataset.lvl = lvl;
  el.dataset.parent = r.parent;
  el.dataset.title = title;
  el.dataset.kind = leaf ? 'leaf' : 'branch';
  el.innerHTML = `
    <span class="tw">${leaf ? '' : '+'}</span>
    <span class="lbl" title="${esc(title)}">${esc(title)}</span>`;
  after.after(el);
  return el;
}

/* =======================================================================
   Page
   ======================================================================= */
function setStatus(t) { $('#statusText').textContent = t; }

async function showItem(id, mode) {
  mode = mode || state.mode;
  setStatus('جارٍ التحميل…');
  const it = await api(itemUrl(id, mode));
  if (!it || it.error) return;
  if (it.isLeaf === 0) return showChapter(id, mode);
  state.current = { ...it, kind: mode };
  if (mode !== state.mode) await switchMode(mode);
  if (!state.book || state.book.id !== it.book) {
    state.book = state.books.find((b) => b.id === it.book) || state.book;
  }
  const book = (state.book && state.book.id === it.book && state.book.title)
    || it.bookName || bookLabel(state.book);
  const bits = [book];
  const sec = (it.section || '').trim();
  const ch = (it.chapter || '').trim();
  if (sec && sec !== ch) bits.push(sec);
  if (ch) bits.push(ch);
  if (!sec && !ch && it.tarf) bits.push(String(it.tarf).trim());
  $('#head').textContent = bits.filter(Boolean).join(' - ');
  $('#winTitle').textContent = 'جامع خادم الحرمين الشريفين - جامع السنة النبوية - ' + book;

  $('#pageIndicator').textContent =
    (it.part || it.page) ? `${it.part || '—'} / ${it.page || '—'}` : '—';
  setStatus(mode === 'service'
    ? ((it.tarf || '').trim() || 'خدمة')
    : (it.number ? `الحديث رقم ${it.number}` : 'حديث'));

  const html = renderMarkup(it.content || '', { diac: state.showDiac });
  $('#pageBody').innerHTML = html || '<p class="placeholder">لا يوجد نص لهذا الموضع.</p>';
  $('.paper-inner').scrollTop = 0;
  history.replaceState(null, '', (mode === 'service' ? '#service=' : '#hadith=') + it.id);
  state.services = null;
  state.svcTab = '';
  if (mode === 'hadith') {
    $('#serviceDock').classList.add('hidden');
    loadServices(it.id);
  } else {
    $('#serviceDock').classList.add('hidden');
  }
}

async function showChapter(id, mode) {
  mode = mode || state.mode;
  setStatus('جارٍ التحميل…');
  const ch = await api(chapterUrl(id, mode));
  if (!ch || ch.error) return;
  if (mode !== state.mode) await switchMode(mode);
  state.current = { ...ch, kind: mode, isChapter: true };
  if (!state.book || state.book.id !== ch.book) {
    state.book = state.books.find((b) => b.id === ch.book) || state.book;
  }
  const book = (state.book && state.book.id === ch.book && state.book.title)
    || ch.bookName || bookLabel(state.book);
  const sec = (ch.section || '').trim();
  const cha = ((ch.tarf || '').trim() || (ch.chapter || '').trim());
  const bits = [book];
  if (sec && sec !== cha) bits.push(sec);
  if (cha) bits.push(cha);
  if (!sec && !cha && ch.tarf) bits.push(String(ch.tarf).trim());
  $('#head').textContent = bits.filter(Boolean).join(' - ');
  $('#winTitle').textContent = 'جامع خادم الحرمين الشريفين - جامع السنة النبوية - ' + book;
  $('#pageIndicator').textContent =
    (ch.part || ch.page) ? `${ch.part || '—'} / ${ch.page || '—'}` : '—';

  const own = (ch.content || '').trim();
  const ownPlain = own.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  const heading = (ch.tarf || '').trim();
  let html = ownPlain && ownPlain !== heading && ownPlain !== (ch.chapter || '').trim()
    ? renderMarkup(own, { diac: state.showDiac }) : '';
  const norm = (x) => stripDiacritics(String(x || '').replace(/<[^>]*>/g, ' '))
    .replace(/[\s\u00a0]+/g, ' ').replace(/[.،:؛!؟\-]+/g, '').trim();
  const items = ch.items.filter((it) => {
    const txt = norm(it.content), tarf = norm(it.tarf);
    return txt && txt !== tarf;
  });
  setStatus(mode === 'service' ? `شرح · ${items.length} نص` : `باب · ${items.length} حديث`);
  if (!(ch.part || ch.page)) {
    const f = items.find((x) => x.part || x.page);
    if (f) $('#pageIndicator').textContent = `${f.part || '—'} / ${f.page || '—'}`;
  }
  if (items.length) {
    html += '<div class="chapter-items">' + items.map((it) => {
      let inner = renderMarkup(it.content || '', { diac: state.showDiac });
      inner = inner.replace(/(?:<br\s*\/?>\s*)+$/i, '');
      return `<div class="hitem" data-id="${it.id}">${inner}</div>`;
    }).join('') + '</div>';
  }
  $('#pageBody').innerHTML = html || '<p class="placeholder">لا يوجد نص لهذا الموضع.</p>';
  $('.paper-inner').scrollTop = 0;
  history.replaceState(null, '', (mode === 'service' ? '#service=' : '#hadith=') + ch.id);
  state.services = null;
  $('#serviceDock').classList.add('hidden');
}

async function go(id, mode) {
  if (!id) return;
  await showItem(id, mode || state.mode);
}

/* =======================================================================
   Services attached to the displayed hadith
   ======================================================================= */
const bookTitleOf = (id) => {
  const b = state.books.find((x) => Number(x.id) === Number(id));
  return b?.title || `كتاب ${id}`;
};

function serviceCategories(d) {
  const cats = [];
  const add = (key, label, count, render) => {
    if (count > 0) cats.push({ key, label, count, render });
  };
  add('takhrij', 'التخريج', (d.takhrijBooks?.length ? 1 : 0) + (d.parallels?.length || 0), renderTakhrij);
  add('ahkam', 'الأحكام', d.judgments?.length || 0, renderJudgments);
  add('asanid', 'الأسانيد', d.isnads?.length || 0, renderAsanid);
  add('matn', 'المتون', d.comparisons?.length || 0, () => renderParallelSection('المتون المقارنة', d.comparisons || []));
  add('shawahed', 'الشواهد', d.shawahedItems?.length || 0, () => renderParallelSection('الشواهد والمتابعات', d.shawahedItems || []));
  add('subjects', 'الموضوعات', d.subjects?.length || 0, renderSubjects);
  add('compound', 'المتون المجمعة', d.compound?.length || 0, renderCompound);
  for (const g of (d.groups || [])) {
    if (!g.items?.length) continue;
    add('g' + g.type, g.title || ('خدمة ' + g.type), g.items.length, () => renderGroup(g));
  }
  const total = (d.parallels?.length || 0) + (d.judgments?.length || 0) +
    (d.isnads?.length || 0) + (d.groups || []).reduce((n, g) => n + (g.items?.length || 0), 0);
  add('all', 'الكل', total, () => renderAllServices(d));
  return cats;
}

function renderServiceDock(d, keepTab) {
  if (!d) return;
  state.services = d;
  state.serviceCats = serviceCategories(d);
  const cats = state.serviceCats;
  let active = cats.find((c) => c.key === state.svcTab) || cats[0];
  if (!keepTab) active = cats.find((c) => c.key === state.svcTab) || cats[0];
  state.svcTab = active?.key || '';
  $('#serviceTabs').innerHTML = cats.map((c) =>
    `<button class="sd-tab${c.key === state.svcTab ? ' active' : ''}" data-tab="${c.key}">${esc(c.label)} <span class="n">${c.count}</span></button>`
  ).join('') || '<span class="sd-tab active">لا توجد خدمات</span>';
  $('#serviceContent').innerHTML = active ? active.render(d) : '<div class="sd-empty">لا توجد خدمات مسجلة لهذا الحديث.</div>';
  $('#serviceDock').classList.remove('hidden');
  $('#serviceDock').classList.toggle('collapsed', state.dockCollapsed !== false);
}

async function loadServices(id) {
  try {
    const d = await api(`/api/hadith/${id}/services`);
    if (!d || d.error) return;
    if (Number(state.current?.id) !== Number(id)) return;
    state.services = d;
    state.svcTab = '';
    state.takhrijFilter = null;
    state.dockCollapsed = true;
    renderServiceDock(d, false);
  } catch (e) { console.warn('services', e); }
}

function serviceRow(r, extra = '') {
  const tarf = String(r.tarf || '').trim() || '(بدون طرف)';
  const bk = [bookTitleOf(r.bookId), r.number ? '#' + r.number : '', r.part ? `ج${r.part}` : '', r.page ? `ص${r.page}` : '']
    .filter(Boolean).join(' · ');
  return `<div class="sd-row" data-nav-id="${r.id}" data-nav-kind="${r.kind || 'hadith'}">
    <span class="bk">${esc(bk)}</span>
    <span class="tx" title="${esc(tarf)}">${esc(tarf)}</span>
    ${r.label ? `<span class="lb">${esc(r.label)}</span>` : ''}
    ${r.score != null ? `<span class="sc">${Math.round(Number(r.score) * 100)}%</span>` : ''}
    ${extra}
  </div>`;
}

function renderParallelSection(title, list) {
  const rows = (list || []).slice(0, 60);
  if (!rows.length) return `<div class="sd-empty">لا توجد نتائج.</div>`;
  return `<div class="sd-section"><h4>${esc(title)} (${rows.length})</h4>${rows.map((r) => serviceRow(r)).join('')}</div>`;
}

function renderTakhrij(d) {
  let out = '';
  const books = d.takhrijBooks || [];
  if (books.length) {
    out += `<div class="sd-section"><h4>كتب التخريج (${books.length})</h4>`;
    for (const b of books) {
      out += `<div class="sd-row" data-book-filter="${b.bookId}">
        <span class="bk">${esc(b.title || bookTitleOf(b.bookId))}</span>
        <span class="tx">${esc(b.author || '')}</span>
        <span class="sc">${b.n || 0}</span>
      </div>`;
    }
    out += '</div>';
  }
  let list = d.parallels || [];
  if (state.takhrijFilter) list = list.filter((r) => Number(r.bookId) === Number(state.takhrijFilter));
  out += renderParallelSection(state.takhrijFilter
    ? `أطراف في: ${bookTitleOf(state.takhrijFilter)}` : 'أطراف الأحاديث المقارنة', list);
  if (state.takhrijFilter) {
    out += `<div class="sd-close-row"><button id="clearTakhrijFilter">عرض جميع الكتب</button></div>`;
  }
  return out;
}

function renderJudgments(d) {
  const rows = (d.judgments || []).map((j) =>
    `<div class="sd-row" ${j.sid ? `data-nav-id="${j.sid}" data-nav-kind="service"` : ''}>
      <span class="bk">${esc(j.scientist || 'حكم')}</span>
      <span class="tx" title="${esc(j.say || '')}">${esc(j.say || '')}</span>
    </div>`).join('');
  return `<div class="sd-section"><h4>أحكام العلماء (${d.judgments.length})</h4>${rows || '<div class="sd-empty">لا توجد أحكام.</div>'}</div>`;
}

function renderAsanid(d) {
  const out = (d.isnads || []).map((s) => {
    const names = (s.chain || []).map((r) =>
      `<a data-rawy-id="${r.id}" title="${esc(r.name)}">${esc(r.name)}</a>`).join(' ← ');
    return `<div class="sd-chain">
      <div class="names">${names || '—'}</div>
      <div class="meta">${esc((s.typeNames || []).join(' · ') || 'سند')}${s.hcount ? ` · ${Number(s.hcount).toLocaleString('en-US')} حديث` : ''}</div>
    </div>`;
  }).join('');
  return `<div class="sd-section"><h4>الأسانيد (${d.isnads.length})</h4>${out || '<div class="sd-empty">لا توجد أسانيد.</div>'}</div>`;
}

function renderGroup(g) {
  const rows = (g.items || []).map((x) =>
    `<div class="sd-row" data-nav-id="${x.sid}" data-nav-kind="service">
      <span class="bk">${esc(x.bookName || '')}${x.page ? ` · ص${x.page}` : ''}</span>
      <span class="tx" title="${esc(x.tarf || '')}">${esc(x.tarf || x.snippet || '')}</span>
    </div>`).join('');
  return `<div class="sd-section"><h4>${esc(g.title)} (${g.items.length})</h4>${rows}</div>`;
}

function renderSubjects(d) {
  const rows = (d.subjects || []).map((s) =>
    `<div class="sd-row" data-subject-id="${s.id}"><span class="tx">${esc(s.title || '')}</span></div>`).join('');
  return `<div class="sd-section"><h4>الموضوعات (${d.subjects.length})</h4>${rows}</div>`;
}

function renderCompound(d) {
  const rows = (d.compound || []).map((x) =>
    `<div class="sd-section"><h4>متن مجمع ${x.id}</h4><div class="sd-snippet">${renderMarkup(x.matn || '', { diac: state.showDiac })}</div></div>`).join('');
  return rows || '<div class="sd-empty">لا توجد متون مجمعة.</div>';
}

function renderAllServices(d) {
  let out = '';
  out += renderParallelSection('التخريج والمقارنة', d.parallels || []);
  if (d.judgments?.length) out += renderJudgments(d);
  if (d.isnads?.length) out += renderAsanid(d);
  for (const g of (d.groups || [])) out += renderGroup(g);
  if (d.subjects?.length) out += renderSubjects(d);
  if (d.compound?.length) out += renderCompound(d);
  return out || '<div class="sd-empty">لا توجد خدمات مسجلة.</div>';
}

function openServiceTab(key) {
  if (!state.current || state.mode !== 'hadith') { setStatus('اختر حديثًا أولًا'); return; }
  if (!state.services || Number(state.services.id) !== Number(state.current.id)) {
    loadServices(state.current.id).then(() => openServiceTab(key));
    return;
  }
  state.svcTab = key;
  state.dockCollapsed = false;
  renderServiceDock(state.services, true);
  const el = $('#serviceDock');
  if (el) el.scrollIntoView({ block: 'end', behavior: 'smooth' });
}

/* =======================================================================
   Information dialogs
   ======================================================================= */
function showInfo(title, html) {
  $('#infoTitle').textContent = title;
  $('#infoBody').innerHTML = html;
  $('#infoOverlay').classList.remove('hidden');
}

function infoItem(it) {
  if (!it) return '';
  return `<div class="ri" data-nav-id="${it.sid || it.id}" data-nav-kind="${it.sid ? 'service' : 'hadith'}">
    <div class="m">${esc([it.bookName, it.page ? 'ص' + it.page : '', it.part ? 'ج' + it.part : ''].filter(Boolean).join(' · '))}</div>
    <div class="t">${esc(it.tarf || '')}</div>
  </div>`;
}

function renderRawy(n) {
  if (!n) return '<div class="empty">لم يتم العثور على الراوي.</div>';
  const meta = [
    n.Kunia ? `الكنية: ${esc(n.Kunia)}` : '',
    n.DeathYear ? `الوفاة: ${esc(n.DeathYear)}` : '',
    n.Tabaqa ? `الطبقة: ${esc(n.Tabaqa)}` : '',
    n.HadithsCount ? `عدد الأحاديث: ${Number(n.HadithsCount).toLocaleString('en-US')}` : '',
  ].filter(Boolean).join(' · ');
  let out = `<div class="bio-head"><div><h3>${esc(n.Name || '')}</h3><div class="bio-meta">${meta}</div></div></div>`;
  if (n.Information) out += `<div class="txt">${esc(plainText(n.Information)).slice(0, 3000)}</div>`;
  if (n.translations?.length) out += `<h4>ترجمته في الكتب (${n.translations.length})</h4><div class="list">${n.translations.map(infoItem).join('')}</div>`;
  if (n.says?.length) out += `<h4>أقوال العلماء (${n.says.length})</h4><div class="list">${n.says.map((s) => `<div class="ri" ${s.sid ? `data-nav-id="${s.sid}" data-nav-kind="service"` : ''}><div class="m">${esc(s.scientist || '')}</div><div class="t">${esc(s.say || '')}</div></div>`).join('')}</div>`;
  if (n.garh?.length) out += `<h4>الجرح والتعديل (${n.garh.length})</h4><div class="list">${n.garh.map((g) => `<div class="ri"><div class="t">${esc(g.text || '')}</div></div>`).join('')}</div>`;
  const people = (list, title) => list?.length ? `<h4>${title} (${list.length})</h4><div class="list">${list.map((p) => `<div class="ri" data-rawy-id="${p.id}"><div class="m">${p.death ? 'ت ' + esc(p.death) : ''}${p.count ? ' · ' + p.count + ' حديث' : ''}</div><div class="t">${esc(p.name || '')}</div></div>`).join('')}</div>` : '';
  out += people(n.shuyukh, 'شيوخه');
  out += people(n.talamiz, 'تلاميذه');
  if (n.books?.length) out += `<h4>الكتب</h4><div class="list">${n.books.map((b) => `<div class="ri"><div class="t">${esc(b.title || bookTitleOf(b.bookId))}</div></div>`).join('')}</div>`;
  return out;
}

async function openRawyById(id) {
  try {
    const n = await api('/api/rawy/' + id);
    showInfo('ترجمة الراوي', renderRawy(n));
  } catch { showInfo('ترجمة الراوي', '<div class="empty">تعذّر تحميل الترجمة.</div>'); }
}

async function openRawyLink(link, name) {
  try {
    const n = await api('/api/rawy/link/' + encodeURIComponent(link) + (name ? '?name=' + encodeURIComponent(name) : ''));
    showInfo('ترجمة الراوي', renderRawy(n));
  } catch { showInfo('ترجمة الراوي', '<div class="empty">تعذّر تحميل الترجمة.</div>'); }
}

async function openGharib(link, sub) {
  try {
    const d = await api('/api/gharib/' + encodeURIComponent(link));
    if (!d || !d.item) return showInfo('شرح الغريب', '<div class="empty">لا توجد مادة لهذا الموضع.</div>');
    let out = `<div class="bio-head"><div><h3>${esc(d.item.text || '')}</h3><div class="bio-meta">${sub === 'place' ? 'موضع / مكان' : 'لفظة غريبة'}${d.path?.length ? ' · ' + d.path.map((p) => esc(p.text)).join(' ← ') : ''}</div></div></div>`;
    if (!d.descr?.length) out += '<div class="empty">لا يوجد شرح محرر لهذه اللفظة.</div>';
    for (const r of (d.descr || [])) {
      out += `<div class="sd-section"><h4>${esc(r.bookName || '')}</h4><div class="txt">${renderMarkup(r.content || '', { diac: state.showDiac })}</div></div>`;
    }
    showInfo(sub === 'place' ? 'الموضع' : 'شرح الغريب', out);
  } catch { showInfo('شرح الغريب', '<div class="empty">تعذّر تحميل المادة.</div>'); }
}

async function openAyah(id, text, sura, aya) {
  try {
    const a = await api('/api/ayah/' + id);
    if (!a || a.error) return showInfo('الآية', '<div class="empty">لم يتم العثور على الآية.</div>');
    if (sura || aya) a.sura = sura; if (aya) a.aya = aya;
    if (text) a.text = text;
    let out = `<div class="bio-meta">${esc(a.sura || '')} · الآية ${esc(a.aya || '')}</div><div class="ayah">${esc(a.text || '')}</div>`;
    if (a.tafsir?.length) out += `<h4>التفسير (${a.tafsir.length})</h4><div class="list">${a.tafsir.map(infoItem).join('')}</div>`;
    if (a.qeraat?.length) out += `<h4>القراءات (${a.qeraat.length})</h4><div class="list">${a.qeraat.map(infoItem).join('')}</div>`;
    showInfo('الآية', out);
  } catch { showInfo('الآية', '<div class="empty">تعذّر تحميل الآية.</div>'); }
}

async function openAlam(id, name) {
  try {
    const d = await api('/api/alam/' + encodeURIComponent(id) + (name ? '?name=' + encodeURIComponent(name) : ''));
    let out = '';
    if (d.item) out += `<div class="bio-head"><div><h3>${esc(d.item.title || name || '')}</h3><div class="bio-meta">علم · فهرس ${esc(d.item.indexId || '')}</div></div></div>`;
    if (d.candidates?.length > 1) {
      out += `<h4>احتمالات أخرى</h4><div class="list">${d.candidates.map((c) => `<div class="ri"><div class="t">${esc(c.title || '')}</div></div>`).join('')}</div>`;
    }
    if (!out) out = `<div class="empty">لا توجد مادة لهذا العلم.</div>`;
    showInfo('العلم', out);
  } catch { showInfo('العلم', '<div class="empty">تعذّر تحميل المادة.</div>'); }
}

async function openSubject(id) {
  try {
    const s = await api('/api/subject/' + id);
    if (!s || s.error) return showInfo('الموضوع', '<div class="empty">لم يتم العثور على الموضوع.</div>');
    const rows = (s.items || []).map(infoItem).join('');
    showInfo(s.title || 'الموضوع', `<h4>${esc(s.title || '')} (${s.items?.length || 0})</h4><div class="list">${rows || '<div class="empty">لا توجد أحاديث.</div>'}</div>`);
  } catch { showInfo('الموضوع', '<div class="empty">تعذّر تحميل الموضوع.</div>'); }
}

async function openPageView() {
  if (!state.current) return setStatus('اختر حديثًا أولًا');
  try {
    const d = await api('/api/page/' + state.current.id);
    if (!d || d.error) throw new Error('page');
    const rows = (d.items || []).map((x) => serviceRow({ ...x, bookId: d.book, number: x.number }, '')).join('');
    const nav = `<div class="sd-close-row">
      ${d.prevPage?.firstId ? `<button data-page-id="${d.prevPage.firstId}">الصفحة السابقة</button>` : ''}
      ${d.nextPage?.firstId ? `<button data-page-id="${d.nextPage.firstId}">الصفحة التالية</button>` : ''}
    </div>`;
    $('#pageTitle').textContent = `عرض الصفحة ${d.part || ''} / ${d.page || ''}`;
    $('#pageBodyDlg').innerHTML = `<div class="bio-meta">${esc(d.bookName || '')}</div>${rows || '<div class="empty">لا توجد مواد لهذه الصفحة.</div>'}${nav}`;
    $('#pageOverlay').classList.remove('hidden');
  } catch { setStatus('تعذّر عرض الصفحة'); }
}

function openEdition() {
  const book = state.current?.book || state.book?.id;
  if (!book) return setStatus('اختر كتابًا أولًا');
  api('/api/books/' + book + '/definitions').then((b) => {
    if (!b) return;
    const a = b.author || {};
    const rows = [
      ['الكتاب', b.Title], ['المؤلف', a.Name], ['الوفاة', a.DeathDate],
      ['الطبعة الأولى', b.Print1Edition], ['الطبعة الثانية', b.Print2Edition],
      ['عدد الأجزاء / الصفحات', b.PartPageEdition], ['الملخص', b.Summary],
    ].filter((x) => x[1]).map((x) => `<div class="kv"><b>${esc(x[0])}</b><span>${esc(plainText(x[1]))}</span></div>`).join('');
    showInfo('معلومات الطبعة', rows || '<div class="empty">لا توجد معلومات.</div>');
  }).catch(() => setStatus('تعذّر تحميل معلومات الطبعة'));
}

function openStats() {
  api('/api/statsfull').then((s) => {
    const rows = [
      ['الكتب', s.books], ['المؤلفون', s.authors], ['الأحاديث', s.hadiths], ['الأحاديث المسندة', s.leaves],
      ['نصوص الخدمات', s.services], ['الرواة', s.narrators], ['الموضوعات', s.subjects],
      ['أحكام العلماء', s.judgments], ['مواضع التخريج', s.takhrij], ['الأسانيد', s.sanads],
    ].map((x) => `<div class="kv"><b>${x[0]}</b><span>${Number(x[1] || 0).toLocaleString('en-US')}</span></div>`).join('');
    showInfo('إحصائيات البرنامج', rows);
  }).catch(() => setStatus('تعذّر تحميل الإحصائيات'));
}

function openDefinitions() {
  api('/api/definitions').then((rows) => {
    const html = (rows || []).map((b) => `<div class="ri" data-book-def="${b.id}">
      <div class="m">${esc(b.author || '')}${b.death ? ' · ت ' + esc(b.death) : ''}</div>
      <div class="t">${esc(b.title || '')}</div></div>`).join('');
    showInfo('تعريفات الكتب', `<div class="list">${html || '<div class="empty">لا توجد تعريفات.</div>'}</div>`);
  }).catch(() => setStatus('تعذّر تحميل التعريفات'));
}

function openSettings() {
  const z = state.zoom || 1;
  const row = (label, key, on) =>
    `<div class="kv"><label><input type="checkbox" data-setting="${key}" ${on ? 'checked' : ''}> ${label}</label></div>`;
  showInfo('إعدادات البرنامج', `
    ${row('إظهار التشكيل', 'diac', state.showDiac)}
    ${row('ترقيم الأحاديث', 'num', state.showNum)}
    ${row('إظهار الجزء والصفحة', 'page', state.showPage)}
    ${row('إظهار التعليقات والحواشي', 'comments', state.showComments)}
    ${row('إظهار شجرة الكتب', 'tree', !$('#treepane').classList.contains('hidden'))}
    <div class="kv"><b>حجم نص الصفحة</b>
      <input type="range" min="80" max="150" step="5" value="${Math.round(z * 100)}" data-setting="zoom">
      <span id="zoomVal">${Math.round(z * 100)}%</span></div>`);
}

function openRawySearch() {
  $('#rawyOverlay').classList.remove('hidden');
  $('#rawyInput').focus();
  $('#rawyResults').innerHTML = '<div class="empty">اكتب اسمًا للبحث…</div>';
}

async function runRawySearch(term) {
  term = (term || '').trim();
  if (term.length < 2) return;
  $('#rawyInput').value = term;
  const box = $('#rawyResults');
  box.innerHTML = '<div class="empty">جارٍ البحث…</div>';
  try {
    const d = await api('/api/rawysearch?q=' + encodeURIComponent(term));
    box.innerHTML = (d.results || []).map((r) => `<div class="r" data-rawy-id="${r.id}">
      <div class="s">${esc([r.kunia, r.death ? 'ت ' + r.death : '', r.count ? r.count + ' حديث' : ''].filter(Boolean).join(' · '))}</div>
      <div class="snip">${esc(r.name || '')}</div></div>`).join('') || '<div class="empty">لا توجد نتائج</div>';
  } catch { box.innerHTML = '<div class="empty">تعذّر البحث.</div>'; }
}

let compareBook = 0;
function openCompare() {
  if (!state.current?.book) return setStatus('اختر حديثًا أولًا');
  compareBook = Number(state.current.book);
  const others = state.books.filter((b) => Number(b.id) !== compareBook);
  const opts = others.map((b) => `<label><input type="checkbox" value="${b.id}"> ${esc(b.title || '')}</label>`).join('');
  $('#compareBody').innerHTML = `
    <div class="compare-row"><b>الكتاب الأساس:</b><select id="cmpBook">${state.books.map((b) => `<option value="${b.id}" ${Number(b.id) === compareBook ? 'selected' : ''}>${esc(b.title || '')}</option>`).join('')}</select>
      <b>النمط:</b><select id="cmpMode"><option value="common">المتفق / المشترك</option><option value="unique">الزوائد</option></select>
      <button id="runCompare">مقارنة</button></div>
    <div><b>الكتب الأخرى:</b></div><div class="compare-books" id="cmpOthers">${opts}</div>
    <div class="compare-out" id="compareOut"><div class="empty">اختر الكتب ثم اضغط مقارنة.</div></div>`;
  $('#compareOverlay').classList.remove('hidden');
}

async function runCompare() {
  const book = Number($('#cmpBook')?.value || compareBook);
  const others = [...document.querySelectorAll('#cmpOthers input:checked')].map((x) => Number(x.value));
  if (!others.length) { $('#compareOut').innerHTML = '<div class="empty">اختر كتابًا واحدًا على الأقل.</div>'; return; }
  const mode = $('#cmpMode').value;
  $('#compareOut').innerHTML = '<div class="empty">جارٍ المقارنة…</div>';
  try {
    const d = await api(`/api/compare?book=${book}&others=${others.join(',')}&mode=${mode}`);
    if (!d.groups?.length) { $('#compareOut').innerHTML = '<div class="empty">لا توجد نتائج مطابقة.</div>'; return; }
    $('#compareOut').innerHTML = d.groups.map((g) => `<div class="compare-group">
      <div class="cg-key">${esc(g.key.slice(0, 90))}</div>
      ${g.rows.map((r) => `<div class="cg-row" data-nav-id="${r.id}" data-nav-kind="hadith">${esc(bookTitleOf(r.bookId))} · ${r.number ? '#' + r.number : ''} · ${esc(r.tarf || '')}</div>`).join('')}
    </div>`).join('');
  } catch { $('#compareOut').innerHTML = '<div class="empty">تعذّرت المقارنة.</div>'; }
}

/* =======================================================================
   Search
   ======================================================================= */
function openSearch(q) {
  $('#searchOverlay').classList.remove('hidden');
  if (q) $('#searchInput').value = q;
  $('#searchInput').focus();
  if (q && q.trim().length >= 2) runSearch(q);
}

async function runSearch(term) {
  term = (term || '').trim();
  if (term.length < 2) return;
  $('#searchInput').value = term;
  const box = $('#searchResults');
  box.innerHTML = '<div class="empty">جارٍ البحث…</div>';
  const res = await api('/api/search?q=' + encodeURIComponent(term));
  if (!res.results.length) {
    box.innerHTML = '<div class="empty">لا توجد نتائج</div>';
    return;
  }
  box.innerHTML = res.results.map((r) => {
    let snip = esc(r.snip || '');
    snip = snip.replace(/\[\[\[/g, '<mark>').replace(/\]\]\]/g, '</mark>');
    const type = r.isLeaf ? (r.kind === 'service' ? 'شرح' : 'حديث') : (r.kind === 'service' ? 'باب شرح' : 'باب');
    const meta = [type, r.bookName, r.number ? 'رقم ' + r.number : '', r.section, r.chapter]
      .filter(Boolean).join(' · ');
    return `<div class="r" data-id="${r.id}" data-book="${r.book}" data-kind="${r.kind}">
      <div class="s">${esc(meta)}</div>
      <div class="snip">${snip}</div>
    </div>`;
  }).join('');

  box.querySelectorAll('.r[data-id]').forEach((el) => el.addEventListener('click', async () => {
    $('#searchOverlay').classList.add('hidden');
    const id = Number(el.dataset.id);
    const kind = el.dataset.kind === 'service' ? 'service' : 'hadith';
    if (kind !== state.mode) await switchMode(kind);
    const target = state.books.find((b) => b.id === Number(el.dataset.book));
    if (target) state.book = target;
    await showItem(id, kind);
  }));
}

boot().catch((e) => { console.error('BOOT FAILED', e); });
