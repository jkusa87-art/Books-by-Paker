/* Books by Paker — interfejs (komputer: Electron, Android: WebView, strona: przeglądarka) */
(function () {
  const C = window.PakerBooks;
  const android = !!window.PakerAndroid;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = C.esc;
  const store = {
    get(k, d) { try { const v = localStorage.getItem('paker-books-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('paker-books-' + k, JSON.stringify(v)); } catch (e) { /* brak miejsca */ } },
  };
  const MAX_FILE = 150 * 1024 * 1024;

  /* ====================== język ====================== */
  const I = window.PakerI18n;
  const LANG = I.pick(store.get('lang', ''), navigator.languages && navigator.languages.length ? navigator.languages : navigator.language);
  const T = I.translator(LANG);
  const NAME = I.APP_NAMES[LANG] || I.APP_NAMES.en;
  document.documentElement.lang = LANG;
  document.title = NAME;
  if (android && window.PakerAndroid.setLang) window.PakerAndroid.setLang(LANG);

  /* ====================== biblioteka (IndexedDB) ====================== */
  const DB = (() => {
    let p = null;
    const open = () => p || (p = new Promise((res, rej) => {
      const r = indexedDB.open('paker-books', 1);
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('books', { keyPath: 'id' }); d.createObjectStore('files'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    }));
    const tx = async (stores, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(stores, mode); let out; Promise.resolve(fn(t)).then((v) => { out = v; }, rej); t.oncomplete = () => res(out); t.onerror = t.onabort = () => rej(t.error || new Error('db')); }); };
    const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    return {
      all: () => tx('books', 'readonly', (t) => req(t.objectStore('books').getAll())),
      get: (id) => tx('books', 'readonly', (t) => req(t.objectStore('books').get(id))),
      file: (id) => tx('files', 'readonly', (t) => req(t.objectStore('files').get(id))),
      add: (rec, buf) => tx(['books', 'files'], 'readwrite', (t) => { t.objectStore('books').put(rec); t.objectStore('files').put(buf, rec.id); }),
      put: (rec) => tx('books', 'readwrite', (t) => { t.objectStore('books').put(rec); }),
      del: (id) => tx(['books', 'files'], 'readwrite', (t) => { t.objectStore('books').delete(id); t.objectStore('files').delete(id); }),
    };
  })();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  /* ====================== układ ====================== */
  $('#app').innerHTML = `
  <div id="pgLib">
    <header>
      <img class="logo" src="icon.png" alt="">
      <div><h1>${esc(NAME)}</h1><small>${T(I.TAGLINE_KEY)}</small></div>
      <div class="sp"></div>
      <select id="lang" style="width:auto" aria-label="${T('Język')}">${Object.keys(I.NAMES).map((c) => `<option value="${c}"${c === LANG ? ' selected' : ''}>${I.NAMES[c]}</option>`).join('')}</select>
    </header>
    <div class="page"><section class="card" style="grid-column:1/-1"><div class="pad">
      <div class="row" style="margin-top:0"><button class="btn pri" id="bAdd">${T('Dodaj książki…')}</button><input type="search" id="bFind" placeholder="${T('Szukaj w bibliotece')}" aria-label="${T('Szukaj w bibliotece')}" style="flex:1;min-width:140px">
        <input type="file" id="bFile" multiple accept=".epub,.fb2,.zip,.cbz,.txt" hidden></div>
      <div class="drop" id="bDrop" style="margin-top:10px">${T('Przeciągnij tu książki (EPUB, FB2, CBZ, TXT) albo użyj przycisku.')}</div>
      <div id="bErr" class="bad" hidden></div>
      <div id="bList"></div>
    </div></section></div>
    <div class="foot">${T('Wszystko dzieje się lokalnie – nic nie jest wysyłane.')} <a href="https://jkusa87-art.github.io/" target="_blank" rel="noopener">${T('Program z rodziny Paker')}</a></div>
  </div>

  <div id="pgRead" hidden>
    <div class="rbar">
      <button class="btn sm" id="rBack">← ${T('Biblioteka')}</button>
      <b id="rTitle" class="rtitle"></b><span class="sp"></span>
      <span id="rStat" class="note" style="padding:0"></span>
      <button class="btn sm" id="rToc">${T('Spis treści')}</button>
      <button class="btn sm" id="rMarks">${T('Zakładki')}</button>
      <span id="rTools"><button class="btn sm" id="rMinus" aria-label="${T('Mniejsza czcionka')}">A−</button><button class="btn sm" id="rPlus" aria-label="${T('Większa czcionka')}">A+</button>
        <select id="rFont" style="width:auto" aria-label="${T('Czcionka')}"><option value="serif">${T('Szeryfowa')}</option><option value="sans">${T('Bezszeryfowa')}</option></select></span>
      <select id="rTheme" style="width:auto" aria-label="${T('Motyw')}"><option value="dark">${T('Ciemny')}</option><option value="sepia">${T('Sepia')}</option><option value="light">${T('Jasny')}</option></select>
    </div>
    <div class="rwrap"><article id="rBody" tabindex="0"></article><div id="rComic" hidden><img id="rImg" alt=""></div>
      <aside id="rPanel" hidden><div class="rph"><b id="rPanelT"></b><span class="sp"></span><button class="btn sm" id="rPanelX">${T('Zamknij')}</button></div><div id="rPanelB"></div></aside></div>
    <div class="rnav"><button class="btn" id="rPrev">‹ ${T('Wstecz')}</button><input type="range" id="rSeek" min="0" max="0" value="0" aria-label="${T('Rozdział')}"><button class="btn" id="rNext">${T('Dalej')} ›</button></div>
  </div>`;
  let toastTimer = 0;
  function toast(msg) {
    let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
  }
  $('#lang').onchange = () => { store.set('lang', $('#lang').value); location.reload(); };
  const bErr = (m) => { $('#bErr').textContent = m || ''; $('#bErr').hidden = !m; };

  /* ====================== biblioteka: lista i dodawanie ====================== */
  let recs = [];
  async function loadLib() { try { recs = await DB.all(); } catch (e) { recs = []; bErr(T('Nie można otworzyć biblioteki (pamięć przeglądarki jest niedostępna).')); } renderLib(); }
  function renderLib() {
    const q = $('#bFind').value.trim().toLowerCase();
    const list = recs.filter((r) => !q || (r.title + ' ' + r.author + ' ' + r.name).toLowerCase().includes(q)).sort((a, b) => (b.opened || b.added) - (a.opened || a.added));
    $('#bList').innerHTML = list.length ? list.map((r) => `<div class="book" data-id="${esc(r.id)}">
      <div class="bi"><b>${esc(r.title || r.name)}</b><div class="note" style="padding:0">${esc(r.author || '')}</div>
      <div class="bmeta"><span class="tag s3">${esc(r.format.toUpperCase())}</span> <span class="note" style="padding:0">${C.fmtBytes(r.size)} · ${Math.round((r.progress || 0) * 100)}%</span></div>
      <div class="bprog"><i style="width:${Math.round((r.progress || 0) * 100)}%"></i></div></div>
      <div class="row" style="margin:0"><button class="btn sm pri" data-a="open">${T('Otwórz')}</button><button class="btn sm danger" data-a="del" aria-label="${T('Usuń')}">✕</button></div></div>`).join('')
      : `<div class="empty">${T(recs.length ? 'Nic nie pasuje do wyszukiwania.' : 'Biblioteka jest pusta. Dodaj pierwszą książkę.')}</div>`;
  }
  $('#bFind').oninput = renderLib;
  const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const errMsg = (e, f) => {
    const m = (e && e.message) || '';
    if (m === 'mobi') return T('Format MOBI/AZW nie jest obsługiwany. Przekonwertuj książkę na EPUB (np. w programie Calibre).');
    if (m === 'drm') return T('Ta książka jest zabezpieczona DRM – nie można jej otworzyć.');
    if (m === 'pdf') return T('To jest plik PDF. Otwórz go w programie PDF Reader by Paker.');
    if (m === 'empty') return T('W pliku nie znaleziono treści do czytania.');
    if (e && (e.name === 'QuotaExceededError' || /quota/i.test(m))) return T('Brak miejsca na urządzeniu.');
    return T('Nie udało się otworzyć pliku: {f}', { f });
  };
  async function addFiles(files) {
    bErr(''); const errs = []; let added = 0;
    for (const f of files) {
      if (f.size > MAX_FILE) { errs.push(f.name + ': ' + T('Plik jest za duży (limit {s}).', { s: C.fmtBytes(MAX_FILE) })); continue; }
      if (recs.some((r) => r.name === f.name && r.size === f.size)) continue;
      try {
        const buf = await f.arrayBuffer(), bk = await C.openBook(new Uint8Array(buf), f.name);
        const rec = { id: uid(), name: f.name, size: f.size, format: bk.format, title: bk.title || f.name.replace(/\.[^.]+$/, ''), author: bk.author || '', added: Date.now(), opened: 0, last: { ch: 0, frac: 0 }, progress: 0, marks: [] };
        await DB.add(rec, buf); added++;
      } catch (e) { errs.push(f.name + ': ' + errMsg(e, f.name)); }
    }
    await loadLib();
    if (errs.length) bErr(errs.slice(0, 5).join('\n'));
    if (added) toast(T('Dodano: {n}', { n: added }));
  }
  $('#bAdd').onclick = () => $('#bFile').click();
  $('#bFile').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; addFiles(fs); };
  const drop = $('#bDrop');
  window.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); drop.classList.add('over'); } });
  window.addEventListener('dragleave', () => drop.classList.remove('over'));
  window.addEventListener('drop', (e) => { drop.classList.remove('over'); if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); if (!$('#pgLib').hidden) addFiles([...e.dataTransfer.files]); } });
  $('#bList').onclick = async (e) => {
    const b = e.target.closest('[data-a]'), row = e.target.closest('.book'); if (!row) return;
    const rec = recs.find((r) => r.id === row.dataset.id); if (!rec) return;
    if (!b || b.dataset.a === 'open') { openRec(rec); return; }
    if (confirm(T('Usunąć „{t}” z biblioteki?', { t: rec.title || rec.name }))) { await DB.del(rec.id); await loadLib(); }
  };

  /* ====================== czytnik ====================== */
  const R = { rec: null, book: null, ch: 0, urls: [], token: 0, t0: 0, touched: false, panel: '' };
  const cfg = Object.assign({ fs: 19, font: 'serif', theme: 'dark' }, store.get('reader', {}));
  const applyCfg = () => {
    const rd = $('#pgRead'); rd.dataset.theme = cfg.theme; rd.dataset.font = cfg.font; rd.style.setProperty('--fs', cfg.fs + 'px');
    $('#rTheme').value = cfg.theme; $('#rFont').value = cfg.font; store.set('reader', cfg);
  };
  $('#rPlus').onclick = () => { cfg.fs = Math.min(36, cfg.fs + 2); applyCfg(); };
  $('#rMinus').onclick = () => { cfg.fs = Math.max(12, cfg.fs - 2); applyCfg(); };
  $('#rTheme').onchange = () => { cfg.theme = $('#rTheme').value; applyCfg(); };
  $('#rFont').onchange = () => { cfg.font = $('#rFont').value; applyCfg(); };
  applyCfg();

  const scroller = () => (R.book && R.book.comic ? $('#rComic') : $('#rBody'));
  const fracNow = () => { const s = scroller(), max = s.scrollHeight - s.clientHeight; return max > 4 ? C.clamp(s.scrollTop / max, 0, 1) : 0; };
  const chTitle = (i) => { const c = R.book.chapters[i]; return (c && c.title) || T('Rozdział {n}', { n: i + 1 }); };
  function status() {
    const n = R.book.chapters.length, f = fracNow(), pr = C.progress(R.ch, f, n);
    $('#rStat').textContent = R.book.comic ? T('Strona {a} z {b}', { a: R.ch + 1, b: n }) : T('{a}/{b} · {p}%', { a: R.ch + 1, b: n, p: Math.round(pr * 100) });
    $('#rSeek').max = Math.max(0, n - 1); $('#rSeek').value = R.ch; $('#rPrev').disabled = R.ch <= 0; $('#rNext').disabled = R.ch >= n - 1;
    return pr;
  }
  let saveTimer = 0;
  function savePos(now) {
    if (!R.rec || !R.book) return; clearTimeout(saveTimer);
    const go = () => { const pr = status(); R.rec.last = { ch: R.ch, frac: +fracNow().toFixed(4) }; R.rec.progress = pr; DB.put(R.rec).catch(() => {}); };
    if (now) go(); else saveTimer = setTimeout(go, 700);
  }
  const revoke = () => { for (const u of R.urls) URL.revokeObjectURL(u); R.urls = []; };
  const blobUrl = (im) => { const u = URL.createObjectURL(new Blob([im.bytes], { type: im.mime })); R.urls.push(u); return u; };

  async function show(i, frac, frag) {
    const bk = R.book, n = bk.chapters.length, tk = ++R.token;
    R.ch = C.clamp(i, 0, n - 1); R.touched = false; R.t0 = Date.now();
    try {
      if (bk.comic) {
        const im = await bk.image(bk.pages[R.ch]); if (tk !== R.token) return;
        revoke(); $('#rImg').src = im ? blobUrl(im) : ''; $('#rComic').scrollTop = 0; status(); savePos(); return;
      }
      const r = await bk.chapter(R.ch); if (tk !== R.token) return;
      revoke(); const body = $('#rBody'); body.innerHTML = r.html || `<p class="note">${T('Ten rozdział jest pusty.')}</p>`;
      const place = () => {
        if (frag) { const el = body.querySelector('#' + CSS.escape('b-' + frag)); if (el) { body.scrollTop = Math.max(0, el.offsetTop - body.offsetTop - 12); return; } }
        body.scrollTop = (body.scrollHeight - body.clientHeight) * (frac || 0);
      };
      place(); status();
      const imgs = [...body.querySelectorAll('img[data-img]')].slice(0, 60);
      for (const el of imgs) {
        const im = await bk.image(el.getAttribute('data-img')).catch(() => null); if (tk !== R.token) return;
        if (!im || im.bytes.length > 40 * 1024 * 1024) { el.remove(); continue; }
        el.addEventListener('load', () => { if (tk === R.token && !R.touched && Date.now() - R.t0 < 4000) place(); }, { once: true });
        el.src = blobUrl(im);
      }
      for (const el of body.querySelectorAll('img[data-img]:not([src])')) el.remove();
      savePos();
    } catch (e) { if (tk === R.token) { $('#rBody').innerHTML = `<p class="bad">${esc(T('Nie udało się wczytać rozdziału.'))}</p>`; } }
  }
  const touch = () => { R.touched = true; };
  for (const id of ['rBody', 'rComic']) { const el = $('#' + id); el.addEventListener('wheel', touch, { passive: true }); el.addEventListener('touchstart', touch, { passive: true }); el.addEventListener('keydown', touch); el.addEventListener('scroll', () => { if (R.book) savePos(); status(); }); }

  async function openRec(rec) {
    bErr('');
    try {
      const buf = await DB.file(rec.id); if (!buf) throw new Error('missing');
      R.book = await C.openBook(new Uint8Array(buf), rec.name); R.rec = rec;
    } catch (e) { bErr(rec.name + ': ' + errMsg(e, rec.name)); return; }
    rec.opened = Date.now(); rec.marks = rec.marks || [];
    $('#pgLib').hidden = true; $('#pgRead').hidden = false;
    $('#rTitle').textContent = rec.title || rec.name; $('#rBody').hidden = R.book.comic; $('#rComic').hidden = !R.book.comic; $('#rTools').hidden = R.book.comic;
    closePanel(); show(rec.last ? rec.last.ch : 0, rec.last ? rec.last.frac : 0);
    (R.book.comic ? $('#rComic') : $('#rBody')).focus();
  }
  function closeBook() {
    savePos(true); R.token++; revoke(); R.book = null; R.rec = null; $('#rBody').innerHTML = ''; $('#rImg').removeAttribute('src');
    $('#pgRead').hidden = true; $('#pgLib').hidden = false; closePanel(); loadLib();
  }
  $('#rBack').onclick = closeBook;
  $('#rPrev').onclick = () => { if (R.book) show(R.ch - 1, 0); };
  $('#rNext').onclick = () => { if (R.book) show(R.ch + 1, 0); };
  $('#rSeek').oninput = () => { if (R.book) show(parseInt($('#rSeek').value, 10) || 0, 0); };
  window.addEventListener('keydown', (e) => {
    if ($('#pgRead').hidden || e.target.closest('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowRight' || e.key === ']') { e.preventDefault(); $('#rNext').click(); }
    else if (e.key === 'ArrowLeft' || e.key === '[') { e.preventDefault(); $('#rPrev').click(); }
    else if (e.key === 'Escape') { if (R.panel) closePanel(); else closeBook(); }
  });
  $('#rComic').addEventListener('click', (e) => { const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width; if (x < 0.3) $('#rPrev').click(); else if (x > 0.7) $('#rNext').click(); });

  /* odnośniki w treści książki */
  $('#rBody').addEventListener('click', (e) => {
    const a = e.target.closest('a'); if (!a) return; e.preventDefault();
    if (a.dataset.int) { const loc = R.book.locate(a.dataset.int); if (loc.ch >= 0) show(loc.ch, 0, loc.frag); return; }
    const u = a.dataset.ext; if (!u || !/^https?:\/\//i.test(u)) return;
    if (!confirm(T('Otworzyć odnośnik w przeglądarce?') + '\n' + u)) return;
    if (android && window.PakerAndroid.openUrl) window.PakerAndroid.openUrl(u); else window.open(u, '_blank', 'noopener,noreferrer');
  });

  /* ====================== panele: spis treści i zakładki ====================== */
  function closePanel() { R.panel = ''; $('#rPanel').hidden = true; }
  function openPanel(kind) {
    if (R.panel === kind) { closePanel(); return; }
    R.panel = kind; $('#rPanel').hidden = false; $('#rPanelT').textContent = kind === 'toc' ? T('Spis treści') : T('Zakładki');
    const b = $('#rPanelB');
    if (kind === 'toc') {
      const items = R.book.toc.length ? R.book.toc : R.book.chapters.map((c, i) => ({ title: chTitle(i), ch: i, frag: '', level: 0 }));
      b.innerHTML = `<ul class="toc">${items.map((t, k) => `<li style="padding-left:${t.level * 14}px"><button class="lnk${t.ch === R.ch ? ' cur' : ''}" data-k="${k}">${esc(t.title)}</button></li>`).join('')}</ul>`;
      b.onclick = (e) => { const x = e.target.closest('[data-k]'); if (!x) return; const t = items[+x.dataset.k]; closePanel(); show(t.ch, 0, t.frag); };
    } else {
      const marks = R.rec.marks || [];
      b.innerHTML = `<div class="row" style="margin-top:0"><button class="btn sm pri" id="mAdd">${T('Dodaj zakładkę tutaj')}</button></div><ul class="toc">${marks.length ? marks.map((m, k) => `<li><button class="lnk" data-k="${k}">${esc(m.label)}</button><button class="btn sm danger" data-d="${k}" aria-label="${T('Usuń')}">✕</button></li>`).join('') : `<li class="note">${T('Brak zakładek.')}</li>`}</ul>`;
      b.onclick = async (e) => {
        if (e.target.id === 'mAdd') { R.rec.marks.unshift({ ch: R.ch, frac: +fracNow().toFixed(4), label: chTitle(R.ch) + ' · ' + Math.round(C.progress(R.ch, fracNow(), R.book.chapters.length) * 100) + '%' }); R.rec.marks = R.rec.marks.slice(0, 100); await DB.put(R.rec).catch(() => {}); R.panel = ''; openPanel('marks'); return; }
        const d = e.target.closest('[data-d]'); if (d) { R.rec.marks.splice(+d.dataset.d, 1); await DB.put(R.rec).catch(() => {}); R.panel = ''; openPanel('marks'); return; }
        const x = e.target.closest('[data-k]'); if (x) { const m = R.rec.marks[+x.dataset.k]; closePanel(); show(m.ch, m.frac); }
      };
    }
  }
  $('#rToc').onclick = () => openPanel('toc'); $('#rMarks').onclick = () => openPanel('marks'); $('#rPanelX').onclick = closePanel;

  window.pakerBack = () => { if (!$('#pgRead').hidden) { if (R.panel) closePanel(); else closeBook(); return true; } return false; };
  window.pakerPause = () => savePos(true);
  window.addEventListener('pagehide', () => savePos(true));
  loadLib();
})();
