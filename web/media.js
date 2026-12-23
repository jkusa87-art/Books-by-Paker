/* Books by Paker — audiobooki (opis, okładka i rozdziały z MP3 i M4B/M4A) oraz pliki PDF (biblioteka pdf.js).
   Opis czytamy z wycinków pliku, więc audiobook na kilkaset MB nie trafia cały do pamięci. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.PakerMedia = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const AUDIO = /\.(mp3|m4b|m4a|aac|ogg|oga|opus|flac|wav)$/i, BOOK = /\.(epub|fb2|fb2\.zip|cbz|txt|pdf)$/i;
  const isAudio = (n) => AUDIO.test(String(n)), isBook = (n) => BOOK.test(String(n));
  const utf8 = (b) => new TextDecoder().decode(b), latin = (b) => new TextDecoder('latin1').decode(b);
  const clean = (s) => String(s || '').replace(/\u0000+$/g, '').replace(/\u0000/g, ' / ').trim();
  const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

  /* ---------- ID3v2 (MP3) ---------- */
  function id3Text(b) { // pierwszy bajt: kodowanie
    const e = b[0], d = b.subarray(1); let s;
    if (e === 1) { const be = d[0] === 0xFE && d[1] === 0xFF, bom = be || (d[0] === 0xFF && d[1] === 0xFE); s = new TextDecoder(be ? 'utf-16be' : 'utf-16le').decode(bom ? d.subarray(2) : d); }
    else if (e === 2) s = new TextDecoder('utf-16be').decode(d); else if (e === 3) s = utf8(d);
    else { // „latin1” w polskich plikach to zwykle windows-1250
      s = d.some((x) => x > 127) ? new TextDecoder('windows-1250').decode(d) : latin(d); }
    return clean(s.replace(/\ufeff/g, ''));
  }
  const unsync = (b) => { const o = []; for (let i = 0; i < b.length; i++) { o.push(b[i]); if (b[i] === 0xFF && b[i + 1] === 0) i++; } return new Uint8Array(o); };
  function id3Frames(b, ver, out) {
    let p = 0; const hl = ver === 2 ? 6 : 10;
    while (p + hl < b.length && b[p] !== 0) {
      const id = latin(b.subarray(p, p + (ver === 2 ? 3 : 4)));
      const size = ver === 2 ? (b[p + 3] << 16) | (b[p + 4] << 8) | b[p + 5] : ver === 4 ? (b[p + 4] << 21) | (b[p + 5] << 14) | (b[p + 6] << 7) | b[p + 7] : u32(b, p + 4);
      if (!/^[A-Z0-9]{3,4}$/.test(id) || size <= 0 || p + hl + size > b.length) break;
      out.push({ id, data: b.subarray(p + hl, p + hl + size) }); p += hl + size;
    }
    return out;
  }
  function parseId3(b, head) {
    const r = { title: '', album: '', artist: '', track: 0, cover: null, chapters: [], dur: 0 }, ver = head[3];
    if (ver < 4 && head[5] & 0x80) b = unsync(b);
    if (head[5] & 0x40 && ver >= 3) b = b.subarray(ver === 4 ? ((b[0] << 21) | (b[1] << 14) | (b[2] << 7) | b[3]) : u32(b, 0) + 4);
    for (const f of id3Frames(b, ver, [])) {
      if (f.id === 'TIT2' || f.id === 'TT2') r.title = id3Text(f.data); else if (f.id === 'TALB' || f.id === 'TAL') r.album = id3Text(f.data);
      else if (f.id === 'TPE1' || f.id === 'TP1') r.artist = id3Text(f.data); else if (f.id === 'TRCK' || f.id === 'TRK') r.track = parseInt(id3Text(f.data), 10) || 0;
      else if ((f.id === 'APIC' || f.id === 'PIC') && !r.cover) {
        const d = f.data, wide = d[0] === 1 || d[0] === 2; let i = 1, mime;
        if (f.id === 'PIC') { mime = 'image/' + (latin(d.subarray(1, 4)) === 'PNG' ? 'png' : 'jpeg'); i = 4; } else { while (i < d.length && d[i]) i++; mime = latin(d.subarray(1, i)); i++; }
        i++; if (wide) { while (i + 1 < d.length && (d[i] || d[i + 1])) i += 2; i += 2; } else { while (i < d.length && d[i]) i++; i++; }
        if (d.length - i > 100) r.cover = { mime: /^image\/(png|webp|gif)$/.test(mime) ? mime : 'image/jpeg', bytes: d.slice(i) };
      } else if (f.id === 'CHAP') {
        let i = 0; while (i < f.data.length && f.data[i]) i++; const t = u32(f.data, i + 1) / 1000, sub = id3Frames(f.data.subarray(i + 17), ver, []).find((x) => x.id === 'TIT2');
        r.chapters.push({ start: t, title: sub ? id3Text(sub.data) : '' });
      }
    }
    r.chapters.sort((x, y) => x.start - y.start); return r;
  }

  /* ---------- MP4 (M4B, M4A) ---------- */
  function atoms(b, from, to) { const out = []; let p = from; while (p + 8 <= to) { let s = u32(b, p), h = 8; if (s === 1) { s = u32(b, p + 8) * 4294967296 + u32(b, p + 12); h = 16; } else if (s === 0) s = to - p; if (s < h || p + s > to) break; out.push({ type: latin(b.subarray(p + 4, p + 8)), a: p + h, z: p + s }); p += s; } return out; }
  function parseMoov(b) {
    const r = { title: '', album: '', artist: '', track: 0, cover: null, chapters: [], dur: 0 }, top = atoms(b, 0, b.length), get = (l, t) => l.find((x) => x.type === t);
    const mv = get(top, 'mvhd'); if (mv) { const v1 = b[mv.a] === 1, ts = u32(b, mv.a + (v1 ? 20 : 12)), d = v1 ? u32(b, mv.a + 24) * 4294967296 + u32(b, mv.a + 28) : u32(b, mv.a + 16); if (ts) r.dur = d / ts; }
    const ud = get(top, 'udta'); if (!ud) return r; const inUd = atoms(b, ud.a, ud.z);
    const ch = get(inUd, 'chpl');
    if (ch) { let p = ch.a; const v = b[p]; p += 4 + (v ? 4 : 0); const n = b[p++]; for (let i = 0; i < n && p + 9 <= ch.z; i++) { const t = (u32(b, p) * 4294967296 + u32(b, p + 4)) / 1e7, l = b[p + 8]; r.chapters.push({ start: t, title: clean(utf8(b.subarray(p + 9, p + 9 + l))) }); p += 9 + l; } }
    const me = get(inUd, 'meta'), il = me && get(atoms(b, me.a + 4, me.z), 'ilst');
    if (il) for (const it of atoms(b, il.a, il.z)) {
      const d = get(atoms(b, it.a, it.z), 'data'); if (!d) continue; const v = b.subarray(d.a + 8, d.z);
      if (it.type === '\u00a9nam') r.title = clean(utf8(v)); else if (it.type === '\u00a9alb') r.album = clean(utf8(v)); else if (it.type === '\u00a9ART' || (it.type === 'aART' && !r.artist)) r.artist = clean(utf8(v));
      else if (it.type === 'trkn') r.track = (v[2] << 8) | v[3]; else if (it.type === 'covr' && !r.cover) r.cover = { mime: v[0] === 0x89 ? 'image/png' : 'image/jpeg', bytes: v.slice() };
    }
    return r;
  }

  /* read(od, ile) → Uint8Array; size: wielkość pliku */
  async function audioMeta(read, size) {
    const none = { title: '', album: '', artist: '', track: 0, cover: null, chapters: [], dur: 0 };
    try {
      const h = await read(0, 16); if (h.length < 12) return none;
      if (h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33) { const n = (h[6] << 21) | (h[7] << 14) | (h[8] << 7) | h[9]; return n > 0 && n <= 32 * 1048576 ? parseId3(await read(10, n), h) : none; }
      if (latin(h.subarray(4, 8)) === 'ftyp') {
        let p = 0; for (let i = 0; i < 64 && p + 16 <= size; i++) {
          const a = await read(p, 16); let s = u32(a, 0), hl = 8; if (s === 1) { s = u32(a, 8) * 4294967296 + u32(a, 12); hl = 16; } else if (s === 0) s = size - p; if (s < hl) break;
          if (latin(a.subarray(4, 8)) === 'moov') return s <= 64 * 1048576 ? parseMoov(await read(p + hl, s - hl)) : none; p += s;
        }
      }
    } catch (e) { /* plik bez opisu też da się odtworzyć */ }
    return none;
  }
  const blobReader = (b) => async (o, n) => new Uint8Array(await b.slice(o, o + n).arrayBuffer());
  const urlReader = (u) => async (o, n) => { const r = await fetch(u, { headers: { Range: 'bytes=' + o + '-' + (o + n - 1) } }); const b = new Uint8Array(await r.arrayBuffer()); return r.status === 206 ? b : b.subarray(o, o + n); };
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x; };

  /* lista plików z folderu → książki; folder z co najmniej dwoma nagraniami to jeden audiobook */
  function group(items, cmp) {
    const dirs = new Map(), out = [];
    for (const i of items) { if (!isAudio(i.rel)) { if (isBook(i.rel)) out.push({ id: i.id, name: i.rel.split('/').pop(), size: i.size, items: [i], audio: false }); continue; } const d = i.rel.split('/').slice(0, -1).join('/'); if (!dirs.has(d)) dirs.set(d, []); dirs.get(d).push(i); }
    for (const [d, l] of dirs) {
      l.sort((a, b) => cmp(a.rel, b.rel));
      if (d && l.length > 1 && !l.every((x) => /\.m4b$/i.test(x.rel))) out.push({ id: 'd:' + d.toLowerCase(), name: d.split('/').pop(), size: l.reduce((a, x) => a + x.size, 0), items: l, audio: true });
      else for (const x of l) out.push({ id: x.id, name: x.rel.split('/').pop(), size: x.size, items: [x], audio: true });
    }
    return out;
  }

  /* ---------- PDF ---------- */
  let lib = null;
  async function openPdf(bytes) {
    if (!lib) { lib = await import(new URL('pdfjs/pdf.min.js', document.baseURI).href); lib.GlobalWorkerOptions.workerSrc = new URL('pdfjs/pdf.worker.min.js', document.baseURI).href; }
    const base = new URL('pdfjs/', document.baseURI).href; let doc;
    try { doc = await lib.getDocument({ data: bytes, cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/', isEvalSupported: false, enableXfa: false }).promise; }
    catch (e) { throw new Error(e && e.name === 'PasswordException' ? 'pdfpass' : 'bad-pdf'); }
    const info = (await doc.getMetadata().catch(() => null) || {}).info || {}, toc = [];
    const junk = (x) => { const t = clean(x); return /^(untitled|anonymous|unknown|unspecified|bez nazwy|microsoft word.*|document\d*)$/i.test(t) ? '' : t; };
    const walk = async (l, lv) => { for (const o of l || []) { if (toc.length > 600) return; try { let d = o.dest; if (typeof d === 'string') d = await doc.getDestination(d); if (d && d[0]) toc.push({ title: String(o.title || '').slice(0, 200), ch: typeof d[0] === 'number' ? d[0] : await doc.getPageIndex(d[0]), frag: '', level: Math.min(lv, 5) }); } catch (e) { /* zepsuty wpis spisu */ } await walk(o.items, lv + 1); } };
    await walk(await doc.getOutline().catch(() => null), 0);
    const pages = Array.from({ length: doc.numPages }, (x, i) => i);
    const book = {
      format: 'pdf', title: junk(info.Title), author: junk(info.Author), lang: '', comic: true, pdf: true, pages, chapters: pages.map((i) => ({ title: String(i + 1) })), toc,
      async image(i, width) {
        const pg = await doc.getPage(i + 1), v1 = pg.getViewport({ scale: 1 }), w = Math.min(3600, width || 1400), sc = Math.min(w / v1.width, Math.sqrt(24e6 / (v1.width * v1.height))), vp = pg.getViewport({ scale: sc });
        const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height); await pg.render({ canvasContext: c.getContext('2d', { alpha: false }), canvas: c, viewport: vp }).promise; pg.cleanup();
        const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.93)); c.width = c.height = 0; return { mime: 'image/jpeg', bytes: b };
      },
      locate: () => ({ ch: -1, frag: '' }), cover() { return this.image(0, 320); }, close: () => doc.destroy(),
    };
    return book;
  }
  return { isAudio, isBook, audioMeta, blobReader, urlReader, fmtTime, group, openPdf, parseId3, parseMoov };
});
