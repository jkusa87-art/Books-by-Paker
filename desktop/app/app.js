/* Books by Paker — interfejs (komputer: Electron, Android: WebView, strona: przeglądarka) */
(function () {
  const C = window.PakerBooks, M = window.PakerMedia;
  const android = !!window.PakerAndroid;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = C.esc;
  const store = {
    get(k, d) { try { const v = localStorage.getItem('paker-books-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('paker-books-' + k, JSON.stringify(v)); } catch (e) { /* brak miejsca */ } },
  };
  const MAX_FILE = 300 * 1024 * 1024, MAX_AUDIO = 3 * 1024 * 1024 * 1024;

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
    <nav class="tabsbar" role="tablist"><button class="mtab on" role="tab" data-tab="lib">${T('Biblioteka')}</button><button class="mtab" role="tab" data-tab="svc">${T('Skąd wziąć książki')}</button><button class="mtab" id="howTo" type="button">${T('Jak to działa')}</button></nav>
    <div class="lib" id="tabLib">
      <div class="lbar"><button class="btn pri" id="bAdd">${T('Dodaj książki…')}</button><button class="btn" id="bDir" hidden>${T('Folder z książkami…')}</button><input type="search" id="bFind" placeholder="${T('Szukaj w bibliotece')}" aria-label="${T('Szukaj w bibliotece')}">
        <span class="chips"><button class="chip on" data-f="all">${T('Wszystkie')}</button><button class="chip" data-f="read">${T('Do czytania')}</button><button class="chip" data-f="audio">${T('Audiobooki')}</button></span>
        <input type="file" id="bFile" multiple ${android ? '' : 'accept=".epub,.fb2,.zip,.cbz,.txt,.pdf,.mp3,.m4b,.m4a,.aac,.ogg,.opus,.flac,.wav"'} hidden></div>
      <div id="dirInfo" class="dirinfo" hidden><span id="dirName"></span><button class="btn sm" id="dirRe">${T('Odśwież')}</button><button class="btn sm" id="dirOff">${T('Odłącz folder')}</button></div>
      <div id="bErr" class="bad" role="alert" hidden></div>
      <div id="bList" class="shelf"></div>
    </div>
    <div class="lib" id="tabSvc" hidden><div id="svcHome"></div>
      <div id="svcView" hidden><div class="lbar"><button class="btn" data-n="back">‹ ${T('Wstecz')}</button><button class="btn" data-n="reload">${T('Odśwież')}</button><span class="addr" id="svcAddr"></span><button class="btn" data-n="browser">${T('Otwórz w przeglądarce')}</button><button class="btn" data-n="close">${T('Lista serwisów')}</button></div><div id="svcArea"></div></div></div>
  </div>

  <div id="pgAudio" hidden>
    <div class="rbar"><button class="btn sm" id="aBack">← ${T('Biblioteka')}</button><span class="sp"></span><button class="btn sm" id="aMarks">${T('Dodaj zakładkę tutaj')}</button></div>
    <div class="abox"><div class="anow"><div class="acover" id="aCover"></div><h2 id="aTitle"></h2><p class="mut" id="aAuthor"></p><p id="aPart" class="apart"></p>
      <input type="range" id="aSeek" min="0" max="1000" value="0" step="1" aria-label="${T('Położenie')}"><div class="atime"><span id="aCur">0:00</span><span id="aLeft"></span><span id="aDur">0:00</span></div>
      <div class="actl"><button class="btn" id="aPrev" aria-label="${T('Poprzedni')}">⏮</button><button class="btn" id="aBk" aria-label="−15 s">−15</button><button class="btn pri" id="aPlay" aria-label="${T('Odtwarzaj')}">▶</button><button class="btn" id="aFw" aria-label="+30 s">+30</button><button class="btn" id="aNext" aria-label="${T('Następny')}">⏭</button></div>
      <div class="row acfg"><label>${T('Prędkość')} <select id="aRate">${[0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2].map((x) => `<option value="${x}">${String(x).replace('.', LANG === 'en' || LANG === 'zh' ? '.' : ',')}×</option>`).join('')}</select></label>
        <label>${T('Wyłącz po')} <select id="aSleep"><option value="0">${T('nigdy')}</option>${[15, 30, 45, 60].map((x) => `<option value="${x}">${x} min</option>`).join('')}<option value="end">${T('końcu rozdziału')}</option></select></label></div>
      <audio id="aEl" preload="metadata"></audio></div>
      <div class="alist" id="aList"></div></div>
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
    <div class="rwrap"><article id="rBody" tabindex="0" data-strona></article><div id="rComic" tabindex="0" data-strona hidden><img id="rImg" alt=""></div>
      <aside id="rPanel" hidden><div class="rph"><b id="rPanelT"></b><span class="sp"></span><button class="btn sm" id="rPanelX">${T('Zamknij')}</button></div><div id="rPanelB"></div></aside></div>
    <div class="rnav"><button class="btn" id="rPrev">‹ ${T('Wstecz')}</button><input type="range" id="rSeek" min="0" max="0" value="0" aria-label="${T('Rozdział')}"><button class="btn" id="rNext">${T('Dalej')} ›</button></div>
  </div>`;
  let toastTimer = 0;
  function toast(msg) {
    let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
  }
  const KIND = (r) => (r.format === 'audio' ? 'audio' : 'read');
  $('#lang').onchange = () => { store.set('lang', $('#lang').value); location.reload(); };
  const bErr = (m) => { $('#bErr').textContent = m || ''; $('#bErr').hidden = !m; };

  /* ====================== biblioteka: lista i dodawanie ====================== */
  let recs = [], filter = 'all'; const covers = new Map();
  /* folder z książkami: na komputerze i Androidzie pliki zostają na swoim miejscu, a w folderze zapisujemy miejsce czytania,
     więc gdy folder jest synchronizowany (Dysk Google, OneDrive, Syncthing…), drugi komputer otworzy książkę tam, gdzie skończyłeś */
  const F = window.paker && window.paker.libScan ? { pick: () => window.paker.libPick(), scan: () => window.paker.libScan(), url: (id) => 'ksiazka://p/' + id, save: (id, e) => window.paker.libSave(id, e), off: () => window.paker.libOff() }
    : android && window.PakerAndroid.libScan ? (() => { let wait = null; window.pakerLib = (j) => { const w = wait; wait = null; if (w) w(j); }; const ask = (fn) => new Promise((res) => { if (wait) wait(null); wait = res; fn(); });
      return { pick: () => ask(() => window.PakerAndroid.libPick()), scan: () => ask(() => window.PakerAndroid.libScan()), url: (id) => 'https://appassets.androidplatform.net/ksiazka/' + id, save: (id, e) => window.PakerAndroid.libSave(id, JSON.stringify(e)), off: () => window.PakerAndroid.libOff() }; })() : null;
  let dir = null, enriching = false;
  async function loadLib() { try { recs = await DB.all(); } catch (e) { recs = []; bErr(T('Nie można otworzyć biblioteki (pamięć przeglądarki jest niedostępna).')); } mergeDir(); renderLib(); }
  function mergeDir() {
    const have = new Map(recs.map((r) => [r.id, r])); if (!dir) { recs = recs.filter((r) => !r.ref); return; }
    const now = new Set();
    for (const g of M.group(dir.items, C.naturalCompare)) {
      const id = 'f:' + g.id; now.add(id); let r = have.get(id);
      if (!r) { r = { id, ref: true, name: g.name, size: g.size, format: g.audio ? 'audio' : (/\.([a-z0-9]+)$/i.exec(g.name) || ['', '?'])[1].toLowerCase(), title: g.name.replace(/\.(epub|fb2\.zip|fb2|cbz|txt|pdf|mp3|m4b|m4a|aac|ogg|oga|opus|flac|wav)$/i, ''), author: '', added: Date.now(), opened: 0, last: { ch: 0, frac: 0 }, progress: 0, marks: [], fresh: true }; recs.push(r); }
      r.files = g.items.map((x) => ({ id: x.id, name: x.rel.split('/').pop(), size: x.size }));
      const p = dir.pos && dir.pos[g.id]; if (p && p.opened > (r.opened || 0) && p.last) { r.last = p.last; r.progress = p.progress || 0; r.opened = p.opened; if (Array.isArray(p.marks)) r.marks = p.marks.slice(0, 100); }
    }
    recs = recs.filter((r) => !r.ref || (now.has(r.id) && !r.hidden));
  }
  const keep = (r) => { const c = Object.assign({}, r); delete c.files; delete c.fresh; return DB.put(c).catch(() => {}); };
  const sync = (r) => { if (r && r.ref && F) F.save(r.id.slice(2), { last: r.last, progress: r.progress, opened: r.opened, marks: r.marks }); };
  async function setDir(d) { dir = d && Array.isArray(d.items) ? d : null; $('#dirInfo').hidden = !dir; if (dir) $('#dirName').textContent = '📁 ' + dir.name; await loadLib(); enrich(); }
  const bytesOf = async (r) => { if (!r.ref) { const b = await DB.file(r.id); if (!b) throw new Error('missing'); return new Uint8Array(b); } const x = await fetch(F.url(r.files[0].id)); if (!x.ok) throw new Error('missing'); return new Uint8Array(await x.arrayBuffer()); };
  const sources = async (r) => (r.ref ? r.files.map((f) => ({ name: f.name, size: f.size, url: F.url(f.id), read: M.urlReader(F.url(f.id)) })) : ((await DB.file(r.id)) || []).map((b, i) => ({ name: r.tracks[i].name, size: b.size, blob: b, read: M.blobReader(b) })));
  const openAny = async (bytes, name) => (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 ? M.openPdf(bytes) : C.openBook(bytes, name));
  async function thumb(im) { // mała okładka do biblioteki
    if (!im) return null; const b = im.bytes instanceof Blob ? im.bytes : new Blob([im.bytes], { type: im.mime });
    try { const bm = await createImageBitmap(b), k = Math.min(1, 260 / bm.width), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k)); c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); bm.close(); return await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85)); } catch (e) { return null; }
  }
  /* tytuły i okładki książek z folderu uzupełniają się w tle, po jednej */
  async function enrich() {
    if (enriching) return; enriching = true;
    for (const r of recs.filter((x) => x.ref && x.fresh).slice(0, 2000)) {
      if (!recs.includes(r)) break; if (R.book || A.rec) { await new Promise((z) => setTimeout(z, 3000)); if (R.book || A.rec) break; }
      try {
        if (r.format === 'audio') await audioInfo(r);
        else if (r.size < 60 * 1048576) { const bk = await openAny(await bytesOf(r), r.name); r.title = bk.title || r.title; r.author = bk.author || ''; r.cover = await thumb(await bk.cover().catch(() => null)); if (bk.close) bk.close(); }
      } catch (e) { /* uszkodzony plik pokaże błąd przy otwarciu */ }
      delete r.fresh; await keep(r); const el = $(`.book[data-id="${CSS.escape(r.id)}"]`); if (el) el.outerHTML = tile(r);
    }
    enriching = false;
  }
  async function audioInfo(r) {
    const src = await sources(r), m = await M.audioMeta(src[0].read, src[0].size), many = src.length > 1;
    r.title = (many ? m.album : m.album || m.title) || r.title; r.author = m.artist || r.author || ''; r.cover = (await thumb(m.cover)) || r.cover || null; r.chaps = many ? [] : m.chapters.slice(0, 500); return src;
  }
  const hue = (t) => { let h = 0; for (const c of t) h = (h * 31 + c.codePointAt(0)) % 360; return h; };
  function tile(r) {
    const t = r.title || r.name, p = Math.round((r.progress || 0) * 100); let pic = '';
    if (r.cover) { if (!covers.has(r.id)) covers.set(r.id, URL.createObjectURL(r.cover)); pic = `<img src="${covers.get(r.id)}" alt="">`; }
    return `<div class="book" data-id="${esc(r.id)}"><button class="cov" data-a="open" aria-label="${T('Otwórz')}: ${esc(t)}">${pic || `<span class="gen" style="--h:${hue(t)}"><b>${esc(t)}</b><i>${esc(r.author || '')}</i></span>`}<em>${r.format === 'audio' ? '🎧' : esc(r.format.toUpperCase())}</em>${p ? `<u><i style="width:${p}%"></i></u>` : ''}</button>
      <div class="bi"><b title="${esc(t)}">${esc(t)}</b><span class="mut">${esc(r.author || '')}</span></div><button class="bx" data-a="del" title="${T('Usuń')}" aria-label="${T('Usuń')}: ${esc(t)}">✕</button></div>`;
  }
  function renderLib() {
    const q = $('#bFind').value.trim().toLowerCase();
    const list = recs.filter((r) => (filter === 'all' || KIND(r) === filter) && (!q || (r.title + ' ' + r.author + ' ' + r.name).toLowerCase().includes(q))).sort((a, b) => (b.opened || 0) - (a.opened || 0) || b.added - a.added || C.naturalCompare(a.title, b.title));
    $('#bList').innerHTML = list.length ? list.map(tile).join('')
      : `<div class="empty"><img src="icon.png" width="84" height="84" alt=""><b>${T(recs.length ? 'Nic nie pasuje do wyszukiwania.' : 'Biblioteka jest pusta. Dodaj pierwszą książkę.')}</b>${recs.length ? '' : `<span>${T('Przeciągnij tu książki (EPUB, PDF, FB2, CBZ, TXT) i audiobooki (MP3, M4B) albo użyj przycisku.')}</span>`}</div>`;
  }
  for (const b of document.querySelectorAll('.chip')) b.onclick = () => { filter = b.dataset.f; for (const x of document.querySelectorAll('.chip')) x.classList.toggle('on', x === b); renderLib(); };
  $('#bFind').oninput = renderLib;
  const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const errMsg = (e, f) => {
    const m = (e && e.message) || '';
    if (m === 'mobi') return T('Format MOBI/AZW nie jest obsługiwany. Przekonwertuj książkę na EPUB (np. w programie Calibre).');
    if (m === 'drm') return T('Ta książka jest zabezpieczona DRM – nie można jej otworzyć.');
    if (m === 'pdfpass') return T('Ten PDF jest zabezpieczony hasłem. Zdejmij hasło w Edytorze PDF by Paker i dodaj go ponownie.');
    if (m === 'missing') return T('Nie ma już tego pliku.');
    if (m === 'empty') return T('W pliku nie znaleziono treści do czytania.');
    if (e && (e.name === 'QuotaExceededError' || /quota/i.test(m))) return T('Brak miejsca na urządzeniu.');
    return T('Nie udało się otworzyć pliku: {f}', { f });
  };
  async function addFiles(files) {
    bErr(''); const errs = []; let added = 0; const audio = files.filter((f) => M.isAudio(f.name)); files = files.filter((f) => !M.isAudio(f.name));
    if (audio.length) { // kilka nagrań dodanych naraz to jeden audiobook; pliki M4B są osobnymi książkami
      const sets = audio.length > 1 && !audio.every((f) => /\.m4b$/i.test(f.name)) ? [audio.sort((a, b) => C.naturalCompare(a.name, b.name))] : audio.map((f) => [f]);
      for (const set of sets) {
        const size = set.reduce((a, f) => a + f.size, 0), name = set[0].name;
        if (size > MAX_AUDIO) { errs.push(name + ': ' + T('Plik jest za duży (limit {s}).', { s: C.fmtBytes(MAX_AUDIO) })); continue; }
        if (recs.some((r) => !r.ref && r.name === name && r.size === size)) continue;
        try {
          const rec = { id: uid(), name, size, format: 'audio', title: name.replace(/\.[^.]+$/, ''), author: '', added: Date.now(), opened: 0, last: { ch: 0, frac: 0 }, progress: 0, marks: [], tracks: set.map((f) => ({ name: f.name })) };
          await DB.add(rec, set); await audioInfo(rec); await keep(rec); added++;
        } catch (e) { errs.push(name + ': ' + errMsg(e, name)); }
      }
    }
    for (const f of files) {
      if (f.size > MAX_FILE) { errs.push(f.name + ': ' + T('Plik jest za duży (limit {s}).', { s: C.fmtBytes(MAX_FILE) })); continue; }
      if (recs.some((r) => !r.ref && r.name === f.name && r.size === f.size)) continue;
      try {
        const buf = await f.arrayBuffer(), bk = await openAny(new Uint8Array(buf.slice(0)), f.name);
        const rec = { id: uid(), name: f.name, size: f.size, format: bk.format, title: bk.title || f.name.replace(/\.[^.]+$/, ''), author: bk.author || '', added: Date.now(), opened: 0, last: { ch: 0, frac: 0 }, progress: 0, marks: [], cover: await thumb(await bk.cover().catch(() => null)) };
        if (bk.close) bk.close(); await DB.add(rec, buf); added++;
      } catch (e) { errs.push(f.name + ': ' + errMsg(e, f.name)); }
    }
    await loadLib();
    if (errs.length) bErr(errs.slice(0, 5).join('\n'));
    if (added) toast(T('Dodano: {n}', { n: added }));
  }
  if (F) {
    $('#bDir').hidden = false;
    $('#bDir').onclick = async () => { const d = await F.pick(); if (d) setDir(d); };
    $('#dirRe').onclick = async () => { await setDir(await F.scan()); toast(T('Odświeżono')); };
    $('#dirOff').onclick = async () => { await F.off(); setDir(null); };
  }
  $('#bAdd').onclick = () => $('#bFile').click();
  $('#bFile').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; addFiles(fs); };
  const drop = $('#bList');
  window.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); drop.classList.add('over'); } });
  window.addEventListener('dragleave', () => drop.classList.remove('over'));
  window.addEventListener('drop', (e) => { drop.classList.remove('over'); if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); if (!$('#pgLib').hidden) addFiles([...e.dataTransfer.files]); } });
  $('#bList').onclick = async (e) => {
    const b = e.target.closest('[data-a]'), row = e.target.closest('.book'); if (!row) return;
    const rec = recs.find((r) => r.id === row.dataset.id); if (!rec) return;
    if (!b || b.dataset.a === 'open') { openRec(rec); return; }
    if (rec.ref) { if (confirm(T('Ukryć „{t}” w bibliotece? Plik zostanie w folderze.', { t: rec.title || rec.name }))) { rec.hidden = true; await keep(rec); await loadLib(); } return; }
    if (confirm(T('Usunąć „{t}” z biblioteki?', { t: rec.title || rec.name }))) { await DB.del(rec.id); await loadLib(); }
  };

  /* ====================== czytnik ====================== */
  const R = { rec: null, book: null, ch: 0, urls: [], token: 0, t0: 0, touched: false, panel: '' };
  const cfg = Object.assign({ fs: 19, font: 'serif', theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', zoom: 1 }, store.get('reader', {}));
  const applyCfg = () => {
    const rd = $('#pgRead'); rd.dataset.theme = cfg.theme; rd.dataset.font = cfg.font; rd.style.setProperty('--fs', cfg.fs + 'px'); rd.style.setProperty('--zoom', cfg.zoom);
    $('#rTheme').value = cfg.theme; $('#rFont').value = cfg.font; store.set('reader', cfg);
  };
  const zoomBy = (d) => { cfg.zoom = C.clamp(Math.round((cfg.zoom + d) * 100) / 100, 0.5, 4); applyCfg(); if (R.book && R.book.pdf) show(R.ch, fracNow()); };
  $('#rPlus').onclick = () => { if (R.book && R.book.comic) return zoomBy(0.25); cfg.fs = Math.min(36, cfg.fs + 2); applyCfg(); };
  $('#rMinus').onclick = () => { if (R.book && R.book.comic) return zoomBy(-0.25); cfg.fs = Math.max(12, cfg.fs - 2); applyCfg(); };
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
  let saveTimer = 0, syncT = 0;
  function savePos(now) {
    if (!R.rec || !R.book) return; clearTimeout(saveTimer);
    const go = () => { const pr = status(); R.rec.last = { ch: R.ch, frac: +fracNow().toFixed(4) }; R.rec.progress = pr; R.rec.opened = Date.now(); keep(R.rec); clearTimeout(syncT); if (now) sync(R.rec); else { const x = R.rec; syncT = setTimeout(() => sync(x), 8000); } };
    if (now) go(); else saveTimer = setTimeout(go, 700);
  }
  const revoke = () => { for (const u of R.urls) URL.revokeObjectURL(u); R.urls = []; };
  const blobUrl = (im) => { const u = URL.createObjectURL(new Blob([im.bytes], { type: im.mime })); R.urls.push(u); return u; };

  async function show(i, frac, frag) {
    const bk = R.book, n = bk.chapters.length, tk = ++R.token;
    R.ch = C.clamp(i, 0, n - 1); R.touched = false; R.t0 = Date.now();
    try {
      if (bk.comic) {
        const im = await bk.image(bk.pages[R.ch], Math.min($('#rComic').clientWidth, 900) * cfg.zoom * Math.min(3, window.devicePixelRatio || 1)); if (tk !== R.token) return;
        revoke(); const el = $('#rImg'); el.onload = () => { if (tk !== R.token) return; const c = $('#rComic'); c.scrollTop = (c.scrollHeight - c.clientHeight) * (frac || 0); status(); savePos(); };
        el.src = im ? blobUrl(im) : ''; return;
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
    bErr(''); if (rec.format === 'audio') return openAudio(rec);
    try {
      R.book = await openAny(await bytesOf(rec), rec.name); R.rec = rec;
      if (rec.fresh) { delete rec.fresh; rec.title = R.book.title || rec.title; rec.author = R.book.author || ''; rec.cover = await thumb(await R.book.cover().catch(() => null)); }
    } catch (e) { bErr(rec.name + ': ' + errMsg(e, rec.name)); return; }
    rec.opened = Date.now(); rec.marks = rec.marks || [];
    $('#pgLib').hidden = true; $('#pgRead').hidden = false;
    $('#rTitle').textContent = rec.title || rec.name; $('#rBody').hidden = R.book.comic; $('#rComic').hidden = !R.book.comic; $('#rFont').hidden = R.book.comic; $('#pgRead').dataset.kind = R.book.pdf ? 'pdf' : R.book.comic ? 'comic' : 'text';
    closePanel(); show(rec.last ? rec.last.ch : 0, rec.last ? rec.last.frac : 0);
    (R.book.comic ? $('#rComic') : $('#rBody')).focus();
  }
  function closeBook() {
    savePos(true); R.token++; revoke(); if (R.book.close) R.book.close(); R.book = null; R.rec = null; $('#rBody').innerHTML = ''; $('#rImg').removeAttribute('src');
    $('#pgRead').hidden = true; $('#pgLib').hidden = false; closePanel(); loadLib();
  }
  $('#rBack').onclick = closeBook;
  $('#rPrev').onclick = () => { if (R.book) show(R.ch - 1, 0); };
  $('#rNext').onclick = () => { if (R.book) show(R.ch + 1, 0); };
  $('#rSeek').oninput = () => { if (R.book) show(parseInt($('#rSeek').value, 10) || 0, 0); };
  window.addEventListener('keydown', (e) => {
    if ($('#pgRead').hidden || !R.book || e.target.closest('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowRight' || e.key === ']') { e.preventDefault(); $('#rNext').click(); }
    else if (e.key === 'ArrowLeft' || e.key === '[') { e.preventDefault(); $('#rPrev').click(); }
    else if (e.key === 'Escape') { if (R.panel) closePanel(); else closeBook(); }
  });
  $('#rComic').addEventListener('click', (e) => { const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width; if (cfg.zoom > 1.2) return; if (x < 0.3) $('#rPrev').click(); else if (x > 0.7) $('#rNext').click(); });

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
        if (e.target.id === 'mAdd') { R.rec.marks.unshift({ ch: R.ch, frac: +fracNow().toFixed(4), label: chTitle(R.ch) + ' · ' + Math.round(C.progress(R.ch, fracNow(), R.book.chapters.length) * 100) + '%' }); R.rec.marks = R.rec.marks.slice(0, 100); await keep(R.rec); R.panel = ''; openPanel('marks'); return; }
        const d = e.target.closest('[data-d]'); if (d) { R.rec.marks.splice(+d.dataset.d, 1); await keep(R.rec); R.panel = ''; openPanel('marks'); return; }
        const x = e.target.closest('[data-k]'); if (x) { const m = R.rec.marks[+x.dataset.k]; closePanel(); show(m.ch, m.frac); }
      };
    }
  }
  $('#rToc').onclick = () => openPanel('toc'); $('#rMarks').onclick = () => openPanel('marks'); $('#rPanelX').onclick = closePanel;

  /* ====================== audiobook ====================== */
  const A = { rec: null, src: [], i: 0, url: '', saved: 0, until: 0, marks: false }, au = $('#aEl');
  const parts = () => (A.src.length > 1 ? A.src.map((x, i) => ({ title: x.name.replace(/\.[^.]+$/, ''), track: i, start: 0 })) : (A.rec.chaps && A.rec.chaps.length ? A.rec.chaps.map((c, i) => ({ title: c.title || T('Rozdział {n}', { n: i + 1 }), track: 0, start: c.start })) : [{ title: A.rec.title, track: 0, start: 0 }]));
  const partNow = () => { const p = parts(); let k = 0; for (let i = 0; i < p.length; i++) if (p[i].track < A.i || (p[i].track === A.i && p[i].start <= au.currentTime + 0.3)) k = i; return k; };
  async function openAudio(rec) {
    try { A.src = rec.fresh || !rec.chaps ? await audioInfo(rec) : await sources(rec); if (!A.src.length) throw new Error('missing'); } catch (e) { bErr(rec.name + ': ' + errMsg(e, rec.name)); return; }
    delete rec.fresh; A.rec = rec; rec.marks = rec.marks || []; rec.opened = Date.now();
    $('#pgLib').hidden = true; $('#pgAudio').hidden = false; $('#aTitle').textContent = rec.title || rec.name; $('#aAuthor').textContent = rec.author || '';
    $('#aCover').innerHTML = tile(rec).match(/<img[^>]*>|<span class="gen"[\s\S]*?<\/span>/)[0]; $('#aRate').value = String(store.get('rate', 1)); $('#aSleep').value = '0'; A.until = 0;
    const l = rec.last || {}; load(C.clamp(l.ch || 0, 0, A.src.length - 1), l.frac || 0, false); drawParts();
    if (navigator.mediaSession && window.MediaMetadata) {
      try { navigator.mediaSession.metadata = new MediaMetadata({ title: rec.title, artist: rec.author || '', artwork: rec.cover ? [{ src: covers.get(rec.id), type: 'image/jpeg' }] : [] });
        const on = { play: () => au.play(), pause: () => au.pause(), seekbackward: () => skip(-15), seekforward: () => skip(30), previoustrack: () => step(-1), nexttrack: () => step(1) }; for (const k in on) navigator.mediaSession.setActionHandler(k, on[k]); } catch (e) { /* starsza przeglądarka */ }
    }
  }
  function load(i, at, play) {
    A.i = i; const x = A.src[i]; if (A.url) URL.revokeObjectURL(A.url); A.url = x.blob ? URL.createObjectURL(x.blob) : ''; au.src = A.url || x.url;
    au.onloadedmetadata = () => { au.playbackRate = +$('#aRate').value; if (at > 0) au.currentTime = Math.min(at, Math.max(0, (au.duration || at) - 1)); if (play) au.play().catch(() => {}); tick(); };
  }
  function tick() {
    if (!A.rec) return; const d = isFinite(au.duration) ? au.duration : 0, t = au.currentTime, k = partNow(), p = parts();
    $('#aSeek').max = Math.max(1, Math.round(d)); if (document.activeElement !== $('#aSeek') || !au.seeking) $('#aSeek').value = Math.round(t); $('#aCur').textContent = M.fmtTime(t); $('#aDur').textContent = M.fmtTime(d);
    $('#aPart').textContent = p.length > 1 ? (k + 1) + ' / ' + p.length + ' · ' + p[k].title : ''; $('#aLeft').textContent = A.until ? '⏾ ' + M.fmtTime((A.until - Date.now()) / 1000) : '';
    for (const e of document.querySelectorAll('#aList [data-p]')) e.classList.toggle('cur', +e.dataset.p === k);
    A.rec.last = { ch: A.i, frac: Math.round(t) }; A.rec.progress = C.clamp((A.i + (d ? t / d : 0)) / A.src.length, 0, 1);
    if (Date.now() - A.saved > 5000) { A.saved = Date.now(); A.rec.opened = Date.now(); keep(A.rec); if (Date.now() - (A.synced || 0) > 60000) { A.synced = Date.now(); sync(A.rec); } }
    if (A.until && Date.now() > A.until) { A.until = 0; $('#aSleep').value = '0'; au.pause(); }
    if (A.stopAt != null && k !== A.stopAt) { A.stopAt = null; $('#aSleep').value = '0'; au.pause(); }
  }
  const skip = (s) => { const t = au.currentTime + s; if (t < 0 && A.i > 0) { load(A.i - 1, 1e9, !au.paused); return; } au.currentTime = C.clamp(t, 0, (au.duration || t) - 0.2); };
  function step(d) { const p = parts(), k = partNow(); if (d < 0 && au.currentTime - (p[k].track === A.i ? p[k].start : 0) > 4) return goPart(k); goPart(C.clamp(k + d, 0, p.length - 1)); }
  function goPart(k) { const p = parts()[k], play = !au.paused; if (A.stopAt != null) A.stopAt = k; if (p.track !== A.i) load(p.track, p.start, play); else { au.currentTime = p.start; if (play) au.play().catch(() => {}); } tick(); }
  function drawParts() {
    const m = A.rec.marks || [], p = parts();
    $('#aList').innerHTML = (m.length ? `<h3>${T('Zakładki')}</h3><ul class="toc">${m.map((x, k) => `<li><button class="lnk" data-m="${k}">${esc(x.label)}</button><button class="btn sm danger" data-d="${k}" aria-label="${T('Usuń')}">✕</button></li>`).join('')}</ul>` : '') + (p.length > 1 ? `<h3>${T('Rozdziały')}</h3><ul class="toc">${p.map((x, k) => `<li><button class="lnk" data-p="${k}">${k + 1}. ${esc(x.title)}</button>${x.start ? `<span class="mut">${M.fmtTime(x.start)}</span>` : ''}</li>`).join('')}</ul>` : ''); tick();
  }
  $('#aList').onclick = (e) => { const x = e.target.closest('button'); if (!x) return; if (x.dataset.p) { goPart(+x.dataset.p); au.play().catch(() => {}); } else if (x.dataset.m) { const m = A.rec.marks[+x.dataset.m]; if (m.ch !== A.i) load(m.ch, m.frac, true); else { au.currentTime = m.frac; au.play().catch(() => {}); } } else { A.rec.marks.splice(+x.dataset.d, 1); keep(A.rec); drawParts(); } };
  $('#aMarks').onclick = () => { const p = parts(), k = partNow(); A.rec.marks.unshift({ ch: A.i, frac: Math.round(au.currentTime), label: (p.length > 1 ? p[k].title + ' · ' : '') + M.fmtTime(au.currentTime) }); A.rec.marks = A.rec.marks.slice(0, 100); keep(A.rec); drawParts(); toast(T('Dodano zakładkę')); };
  $('#aPlay').onclick = () => (au.paused ? au.play().catch(() => toast(T('Nie da się odtworzyć tego pliku.'))) : au.pause());
  $('#aBk').onclick = () => skip(-15); $('#aFw').onclick = () => skip(30); $('#aPrev').onclick = () => step(-1); $('#aNext').onclick = () => step(1);
  $('#aSeek').oninput = () => { au.currentTime = +$('#aSeek').value; };
  $('#aRate').onchange = () => { au.playbackRate = +$('#aRate').value; store.set('rate', au.playbackRate); };
  $('#aSleep').onchange = () => { const v = $('#aSleep').value; A.until = +v ? Date.now() + v * 60000 : 0; A.stopAt = v === 'end' ? partNow() : null; tick(); };
  const playing = (on) => { $('#aPlay').textContent = on ? '⏸' : '▶'; $('#aPlay').setAttribute('aria-label', T(on ? 'Pauza' : 'Odtwarzaj')); if (android && window.PakerAndroid.playing) window.PakerAndroid.playing(on, A.rec ? A.rec.title : ''); };
  au.onplay = () => playing(true); au.onpause = () => { playing(false); A.saved = 0; tick(); }; au.ontimeupdate = tick; au.onerror = () => { if (A.rec && au.getAttribute('src')) toast(T('Nie da się odtworzyć tego pliku.')); };
  au.onended = () => { if (A.stopAt != null) { A.stopAt = null; $('#aSleep').value = '0'; if (A.i + 1 < A.src.length) load(A.i + 1, 0, false); return; } if (A.i + 1 < A.src.length) load(A.i + 1, 0, true); else { A.rec.progress = 1; keep(A.rec); } };
  function closeAudio() { au.pause(); tick(); keep(A.rec); sync(A.rec); au.removeAttribute('src'); au.load(); if (A.url) URL.revokeObjectURL(A.url); A.url = ''; A.rec = null; A.stopAt = null; $('#pgAudio').hidden = true; $('#pgLib').hidden = false; loadLib(); }
  $('#aBack').onclick = closeAudio;
  window.addEventListener('keydown', (e) => { if (!A.rec || e.target.closest('input,select')) return; if (e.key === ' ') { e.preventDefault(); $('#aPlay').click(); } else if (e.key === 'ArrowLeft') skip(-15); else if (e.key === 'ArrowRight') skip(30); else if (e.key === 'Escape') closeAudio(); });

  /* ====================== skąd wziąć książki ====================== */
  const FREE = [['Wolne Lektury', 'https://wolnelektury.pl/', 'PL'], ['Project Gutenberg', 'https://www.gutenberg.org/', 'EN…'], ['LibriVox', 'https://librivox.org/', '🎧'], ['Standard Ebooks', 'https://standardebooks.org/ebooks', 'EN'], ['Internet Archive', 'https://archive.org/details/texts', '🌍']];
  const PAID = [['Legimi', 'https://www.legimi.pl/'], ['Empik Go', 'https://www.empik.com/go'], ['Audioteka', 'https://audioteka.com/'], ['Storytel', 'https://www.storytel.com/'], ['Publio', 'https://www.publio.pl/'], ['Woblink', 'https://woblink.com/'], ['Google Play', 'https://play.google.com/books'], ['Kobo', 'https://www.kobo.com/']];
  const card = (x) => `<button class="tilek" data-u="${x[1]}"><i style="--h:${hue(x[0])}">${x[0][0]}</i><b>${x[0]}</b>${x[2] ? `<small>${x[2]}</small>` : ''}</button>`, inApp = !!(window.paker && window.paker.svcOpen);
  $('#svcHome').innerHTML = `<h3>${T('Za darmo i legalnie')}</h3><p class="mut">${T(inApp ? 'Pobrana książka sama trafi do Twojej biblioteki.' : 'Pobierz plik, a potem dodaj go w Bibliotece.')}</p><div class="tilesk">${FREE.map(card).join('')}</div>
    <h3>${T('Sklepy i abonamenty')}</h3><p class="mut">${T('Zaloguj się na stronie serwisu. Książki kupione bez zabezpieczeń (EPUB, PDF, MP3) dodasz do biblioteki; zabezpieczone DRM otworzy tylko program danego serwisu.')}</p><div class="tilesk">${PAID.map(card).join('')}</div>`;
  let svcOn = false;
  const place = () => { if (!inApp) return; const a = $('#svcArea'), ok = svcOn && !$('#tabSvc').hidden && !$('#pgLib').hidden && !$('#paker-set') && !$('.guide'), b = ok ? a.getBoundingClientRect() : null; window.paker.svcPlace(b ? { x: b.left, y: b.top, width: b.width, height: b.height } : null); };
  const tab = (n) => { for (const b of document.querySelectorAll('.mtab')) { b.classList.toggle('on', b.dataset.tab === n); b.setAttribute('aria-selected', String(b.dataset.tab === n)); } $('#tabLib').hidden = n !== 'lib'; $('#tabSvc').hidden = n !== 'svc'; place(); };
  for (const b of document.querySelectorAll('.mtab')) b.onclick = () => tab(b.dataset.tab);
  $('#svcHome').onclick = async (e) => {
    const b = e.target.closest('[data-u]'); if (!b) return; const u = b.dataset.u;
    if (inApp) { if (await window.paker.svcOpen(u)) { svcOn = true; $('#svcHome').hidden = true; $('#svcView').hidden = false; $('#svcAddr').textContent = new URL(u).hostname; place(); } }
    else if (android && window.PakerAndroid.openUrl) window.PakerAndroid.openUrl(u); else window.open(u, '_blank', 'noopener,noreferrer');
  };
  if (inApp) {
    $('#svcView').onclick = (e) => { const b = e.target.closest('[data-n]'); if (!b) return; if (b.dataset.n === 'close') { svcOn = false; $('#svcHome').hidden = false; $('#svcView').hidden = true; } window.paker.svcNav(b.dataset.n); };
    window.paker.onSvc((st) => { if (st.download) toast(T('Pobieram: {f}', { f: st.download })); else if (st.failed) toast(T('Nie udało się otworzyć strony')); else if (st.url) try { $('#svcAddr').textContent = new URL(st.url).hostname; } catch (e) { /* pusta strona */ } });
    window.paker.onBook((b) => { const bin = atob(b.data), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); addFiles([new File([u], b.name)]); });
    window.addEventListener('resize', place); new ResizeObserver(place).observe($('#svcArea')); new MutationObserver(place).observe(document.body, { childList: true });
  }

  window.pakerBack = () => { const g = $('.guide .ghead .btn'); if (g) { g.click(); return true; } if (A.rec) { closeAudio(); return true; } if (!$('#pgRead').hidden) { if (R.panel) closePanel(); else closeBook(); return true; } if (!$('#tabSvc').hidden) { tab('lib'); return true; } return false; };
  const leave = () => { if (R.book) savePos(true); if (A.rec) { A.saved = 0; tick(); sync(A.rec); } };
  window.pakerPause = leave; window.addEventListener('pagehide', leave);
  loadLib().then(async () => { if (F) { const d = await Promise.resolve(F.scan()).catch(() => null); if (d) setDir(d); } });

  /* ====================== instrukcja „Jak to działa” (wspólna: pakersoft.com/pomoc) ====================== */
  $('#howTo').onclick = () => {
    const title = T('Jak to działa');
    if (!navigator.onLine) { toast(T('Do obejrzenia instrukcji potrzebny jest internet.')); return; }
    const g = $('#tabSvc').hidden ? 0 : 3;
    const d = document.createElement('div'); d.className = 'guide'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', title);
    d.innerHTML = `<div class="gbox"><div class="ghead"><h2>${title}</h2><button class="btn sm" aria-label="${T('Zamknij')}">✕</button></div><iframe title="${title}" src="https://pakersoft.com/pomoc/?app=books&amp;embed=1&amp;g=${g}&amp;lang=${LANG}&amp;theme=${document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'}"></iframe></div>`;
    const key = (e) => { if (e.key === 'Escape') close(); }, close = () => { d.remove(); document.removeEventListener('keydown', key); $('#howTo').focus(); };
    document.addEventListener('keydown', key); d.onclick = (e) => { if (e.target === d || e.target.closest('.ghead .btn')) close(); };
    document.body.appendChild(d); $('.ghead .btn', d).focus();
  };
})();
