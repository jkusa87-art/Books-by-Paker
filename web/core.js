/* Books by Paker — logika wspólna: czytnik ZIP, mały parser XML, EPUB, FB2, CBZ, TXT.
   Bez zależności. Treść książek jest zamieniana na bezpieczny HTML przez białą listę znaczników,
   więc skrypty, style, ramki i zdalne zasoby z książki nigdy nie trafiają na stronę. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PakerBooks = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_ENTRY = 64 * 1024 * 1024;       // jeden plik w archiwum po rozpakowaniu
  const MAX_TEXT = 24 * 1024 * 1024;        // rozdział/OPF/XML
  const IMG_EXT = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i;
  const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml' };
  const mimeOf = (n) => MIME[(String(n).split('.').pop() || '').toLowerCase()] || 'application/octet-stream';

  /* ---------- ZIP (tylko odczyt) ---------- */
  async function inflateRaw(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const w = ds.writable.getWriter(); w.write(bytes).catch(() => {}); w.close().catch(() => {});
    return new Uint8Array(await new Response(ds.readable).arrayBuffer());
  }
  function readZipIndex(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let e = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('not-zip');
    const count = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    const list = [];
    for (let i = 0; i < count; i++) {
      if (p + 46 > bytes.length || dv.getUint32(p, true) !== 0x02014b50) throw new Error('bad-zip');
      const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/');
      list.push({ name, method, csize, size, off, dir: name.endsWith('/'), encrypted: !!(flags & 1) });
      p += 46 + nl + el + cl;
    }
    return list;
  }
  async function readEntry(bytes, ent, max) {
    if (ent.encrypted) throw new Error('encrypted');
    if (ent.size > (max || MAX_ENTRY)) throw new Error('too-big');
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (ent.off + 30 > bytes.length || dv.getUint32(ent.off, true) !== 0x04034b50) throw new Error('bad-zip');
    const start = ent.off + 30 + dv.getUint16(ent.off + 26, true) + dv.getUint16(ent.off + 28, true);
    if (start + ent.csize > bytes.length) throw new Error('bad-zip');
    const raw = bytes.subarray(start, start + ent.csize);
    if (ent.method === 0) return raw;
    if (ent.method === 8) return inflateRaw(raw);
    throw new Error('method');
  }
  function zipAccess(bytes) {
    const idx = readZipIndex(bytes).filter((e) => !e.dir && !/(^|\/)\.\.(\/|$)/.test(e.name));
    const exact = new Map(idx.map((e) => [e.name, e])), lower = new Map(idx.map((e) => [e.name.toLowerCase(), e]));
    const find = (p) => exact.get(p) || lower.get(String(p).toLowerCase()) || null;
    return {
      entries: idx, find,
      async bytes(p, max) { const e = find(p); return e ? readEntry(bytes, e, max) : null; },
      async text(p) { const e = find(p); if (!e) return null; const b = await readEntry(bytes, e, MAX_TEXT); return decodeXmlBytes(b); },
    };
  }

  /* ---------- tekst i kodowania ---------- */
  function decodeWith(bytes, label) { try { return new TextDecoder(label).decode(bytes); } catch (e) { return new TextDecoder('utf-8').decode(bytes); } }
  function decodeXmlBytes(b) {
    if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) return decodeWith(b, 'utf-16le');
    if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) return decodeWith(b, 'utf-16be');
    if (b.length >= 3 && b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return decodeWith(b.subarray(3), 'utf-8');
    const head = new TextDecoder('latin1').decode(b.subarray(0, 200));
    const m = /<\?xml[^>]*encoding\s*=\s*["']([A-Za-z0-9._-]+)["']/.exec(head);
    return decodeWith(b, m ? m[1] : 'utf-8');
  }
  function decodeText(b) {
    if (b.length >= 2 && ((b[0] === 0xFF && b[1] === 0xFE) || (b[0] === 0xFE && b[1] === 0xFF))) return decodeXmlBytes(b);
    if (b.length >= 3 && b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return decodeWith(b.subarray(3), 'utf-8');
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { /* nie UTF-8 */ }
    const s1251 = decodeWith(b, 'windows-1251');
    const cyr = (s1251.match(/[\u0400-\u04FF]/g) || []).length, lat = (s1251.match(/[A-Za-z]/g) || []).length;
    return cyr > 0 && cyr / (cyr + lat) > 0.6 ? s1251 : decodeWith(b, 'windows-1250');
  }

  /* ---------- mały parser XML/XHTML (bez DTD, bez jednostek zewnętrznych) ---------- */
  const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', shy: '\u00ad', ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', sbquo: '‚', bdquo: '„', copy: '©', reg: '®', trade: '™', deg: '°', middot: '·', bull: '•', times: '×', euro: '€', sect: '§', para: '¶', thinsp: '\u2009', ensp: '\u2002', emsp: '\u2003', zwj: '\u200d', zwnj: '\u200c' };
  function decodeEntities(s) {
    if (s.indexOf('&') < 0) return s;
    return s.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,10});/g, (m, g) => {
      if (g[0] === '#') { const cp = g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10); return cp > 0 && cp < 0x110000 && !(cp >= 0xD800 && cp < 0xE000) ? String.fromCodePoint(cp) : ''; }
      return Object.prototype.hasOwnProperty.call(NAMED, g) ? NAMED[g] : m;
    });
  }
  const VOID = new Set(['br', 'hr', 'img', 'meta', 'link', 'input', 'col', 'area', 'base', 'wbr', 'param', 'source']);
  const local = (n) => { const i = n.indexOf(':'); return (i < 0 ? n : n.slice(i + 1)).toLowerCase(); };
  function parseXml(src) {
    const root = { name: '#root', attrs: {}, kids: [] }, stack = [root], n = src.length;
    let i = 0, nodes = 0;
    const top = () => stack[stack.length - 1];
    const addText = (t) => { if (t) { const k = top().kids; if (typeof k[k.length - 1] === 'string') k[k.length - 1] += t; else k.push(t); } };
    while (i < n) {
      const lt = src.indexOf('<', i);
      if (lt < 0) { addText(decodeEntities(src.slice(i))); break; }
      if (lt > i) addText(decodeEntities(src.slice(i, lt)));
      if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); i = e < 0 ? n : e + 3; continue; }
      if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt + 9); addText(src.slice(lt + 9, e < 0 ? n : e)); i = e < 0 ? n : e + 3; continue; }
      if (src.startsWith('<?', lt)) { const e = src.indexOf('?>', lt + 2); i = e < 0 ? n : e + 2; continue; }
      if (src.startsWith('<!', lt)) { let d = 0, j = lt + 2; for (; j < n; j++) { const c = src[j]; if (c === '[') d++; else if (c === ']') d--; else if (c === '>' && d <= 0) break; } i = j + 1; continue; }
      if (src[lt + 1] === '/') {
        const e = src.indexOf('>', lt); const name = local(src.slice(lt + 2, e < 0 ? n : e).trim());
        let k = stack.length - 1; while (k > 0 && stack[k].name !== name) k--;
        if (k > 0) stack.length = k;
        i = e < 0 ? n : e + 1; continue;
      }
      // znacznik otwierający; szukamy końca z uwzględnieniem cudzysłowów
      let j = lt + 1, q = '';
      for (; j < n; j++) { const c = src[j]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; }
      let body = src.slice(lt + 1, j); const selfClose = body.endsWith('/'); if (selfClose) body = body.slice(0, -1);
      const nm = /^[^\s/>]+/.exec(body);
      i = j + 1;
      if (!nm) continue;
      const name = local(nm[0]), attrs = {};
      const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g; re.lastIndex = nm[0].length;
      let m; while ((m = re.exec(body))) { const k = m[1]; if (/^xmlns(:|$)/i.test(k)) continue; const v = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : ''; attrs[local(k)] = decodeEntities(v); }
      if (++nodes > 3000000) throw new Error('xml-too-big');
      const el = { name, attrs, kids: [] };
      if (stack.length > 400) { continue; } // patologiczna głębokość: pomijamy znacznik
      top().kids.push(el);
      if (!selfClose && !VOID.has(name)) stack.push(el);
    }
    return root;
  }
  const isEl = (x) => x && typeof x === 'object';
  function text(el) { if (!isEl(el)) return String(el || ''); let s = ''; for (const k of el.kids) s += typeof k === 'string' ? k : text(k); return s; }
  function findAll(el, name, out) { out = out || []; for (const k of el.kids) if (isEl(k)) { if (k.name === name) out.push(k); findAll(k, name, out); } return out; }
  function find(el, name) { for (const k of el.kids) if (isEl(k)) { if (k.name === name) return k; const r = find(k, name); if (r) return r; } return null; }
  const childEls = (el, name) => el.kids.filter((k) => isEl(k) && (!name || k.name === name));
  const clean = (s) => String(s).replace(/\s+/g, ' ').trim();

  /* ---------- ścieżki ---------- */
  const dirname = (p) => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); };
  function resolvePath(base, href) {
    let h = String(href).split('#')[0];
    try { h = decodeURIComponent(h); } catch (e) { /* zostaw */ }
    if (/^[a-z][a-z0-9+.-]*:/i.test(h) || h.startsWith('//')) return null;
    const parts = h.startsWith('/') ? [] : dirname(base).split('/').filter(Boolean);
    for (const s of h.split('/')) { if (s === '' || s === '.') continue; if (s === '..') { if (!parts.length) return null; parts.pop(); } else parts.push(s); }
    return parts.join('/');
  }
  const fragOf = (href) => { const i = String(href).indexOf('#'); if (i < 0) return ''; try { return decodeURIComponent(href.slice(i + 1)); } catch (e) { return href.slice(i + 1); } };
  function naturalCompare(a, b) {
    const ra = String(a).toLowerCase().split(/(\d+)/), rb = String(b).toLowerCase().split(/(\d+)/);
    for (let i = 0; i < Math.min(ra.length, rb.length); i++) {
      if (ra[i] === rb[i]) continue;
      if (i % 2) return (parseInt(ra[i], 10) - parseInt(rb[i], 10)) || (ra[i] < rb[i] ? -1 : 1);
      return ra[i] < rb[i] ? -1 : 1;
    }
    return ra.length - rb.length;
  }

  /* ---------- bezpieczny HTML ---------- */
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SKIP = new Set(['script', 'style', 'head', 'title', 'link', 'meta', 'object', 'embed', 'iframe', 'frame', 'frameset', 'audio', 'video', 'canvas', 'input', 'button', 'select', 'textarea', 'noscript', 'template', 'math', 'applet', 'base', 'form']);
  const RENAME = { section: 'div', article: 'div', aside: 'div', nav: 'div', header: 'div', footer: 'div', main: 'div', center: 'div', body: 'div', html: 'div', strike: 's', del: 's', ins: 'u', big: 'span', tt: 'code', font: 'span', label: 'span' };
  const KEEP = new Set(['p', 'div', 'span', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'em', 'strong', 'i', 'b', 'u', 's', 'sub', 'sup', 'small', 'code', 'kbd', 'samp', 'cite', 'q', 'abbr', 'dfn', 'mark', 'var', 'br', 'hr', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'pre', 'figure', 'figcaption', 'ruby', 'rt', 'rp']);
  const SAFE_ID = /^[\p{L}\p{N}_.:-]{1,100}$/u;
  const idAttr = (el) => { const v = el.attrs.id || el.attrs.name; return v && SAFE_ID.test(v) ? ' id="b-' + esc(v) + '"' : ''; };

  /* ctx: { path, imgs:Set, link(href)->{int}|{ext}|null, img(href)->ścieżka|null } */
  function renderChildren(el, ctx, depth) { let s = ''; for (const k of el.kids) s += typeof k === 'string' ? esc(k) : renderNode(k, ctx, depth + 1); return s; }
  function renderImg(href, alt, ctx) {
    const p = ctx.img(href); if (!p) return '';
    ctx.imgs.add(p); return '<img data-img="' + esc(p) + '" alt="' + esc(alt || '') + '">';
  }
  function renderNode(el, ctx, depth) {
    if (depth > 120) return '';
    const n = el.name;
    if (SKIP.has(n)) return '';
    if (n === 'svg') { let s = ''; for (const im of findAll(el, 'image')) s += renderImg(im.attrs.href || '', '', ctx); return s; }
    if (n === 'img') return renderImg(el.attrs.src || '', el.attrs.alt, ctx);
    if (n === 'a') {
      const href = (el.attrs.href || '').trim(), id = idAttr(el), inner = renderChildren(el, ctx, depth);
      const l = href ? ctx.link(href) : null;
      if (l && l.int) return '<a' + id + ' data-int="' + esc(l.int) + '" href="#">' + inner + '</a>';
      if (l && l.ext) return '<a' + id + ' data-ext="' + esc(l.ext) + '" href="#">' + inner + '</a>';
      return id ? '<span' + id + '>' + inner + '</span>' : inner;
    }
    const tag = RENAME[n] || n;
    if (!KEEP.has(tag)) return renderChildren(el, ctx, depth);   // nieznany znacznik: sama zawartość
    const id = idAttr(el);
    if (tag === 'br' || tag === 'hr') return '<' + tag + '>';
    let extra = '';
    if (tag === 'td' || tag === 'th') for (const a of ['colspan', 'rowspan']) { const v = parseInt(el.attrs[a], 10); if (v > 1 && v <= 100) extra += ' ' + a + '="' + v + '"'; }
    if (el.attrs.dir === 'rtl' || el.attrs.dir === 'ltr') extra += ' dir="' + el.attrs.dir + '"';
    return '<' + tag + id + extra + '>' + renderChildren(el, ctx, depth) + '</' + tag + '>';
  }
  const externalOk = (h) => /^(https?:\/\/|mailto:)/i.test(h) && h.length < 2000 && !/[\u0000-\u001f\s]/.test(h);

  /* ---------- EPUB ---------- */
  async function openEpub(bytes) {
    const z = zipAccess(bytes);
    const encXml = await z.text('META-INF/encryption.xml');
    if (encXml) {
      for (const ed of findAll(parseXml(encXml), 'encrypteddata')) {
        const m = find(ed, 'encryptionmethod'), c = find(ed, 'cipherreference'), alg = (m && m.attrs.algorithm) || '', uri = (c && c.attrs.uri) || '';
        if (!/idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc#RC/i.test(alg) && !/\.(otf|ttf|woff2?)$/i.test(uri)) throw new Error('drm');
      }
    }
    const cont = await z.text('META-INF/container.xml'); if (!cont) throw new Error('bad-epub');
    const rf = findAll(parseXml(cont), 'rootfile')[0]; if (!rf || !rf.attrs['full-path']) throw new Error('bad-epub');
    const opfPath = rf.attrs['full-path'].replace(/^\//, '');
    const opfText = await z.text(opfPath); if (!opfText) throw new Error('bad-epub');
    const opf = parseXml(opfText);
    const meta = find(opf, 'metadata') || opf;
    const md = (n) => { const e = find(meta, n); return e ? clean(text(e)) : ''; };
    const manifest = new Map();
    for (const it of findAll(opf, 'item')) { const p = resolvePath(opfPath, it.attrs.href || ''); if (it.attrs.id && p != null) manifest.set(it.attrs.id, { id: it.attrs.id, path: p, type: it.attrs['media-type'] || '', props: it.attrs.properties || '' }); }
    const spine = [];
    const spineEl = find(opf, 'spine');
    for (const ir of spineEl ? findAll(spineEl, 'itemref') : []) { const m = manifest.get(ir.attrs.idref); if (m && /x?html|xml/i.test(m.type + m.path) && z.find(m.path)) spine.push(m); }
    if (!spine.length) throw new Error('empty');
    const byPath = new Map(spine.map((s, i) => [s.path.toLowerCase(), i]));
    const chIndex = (p) => (p == null ? -1 : (byPath.has(p.toLowerCase()) ? byPath.get(p.toLowerCase()) : -1));

    // spis treści: nav (EPUB 3) albo NCX (EPUB 2)
    const toc = [];
    const addToc = (title, base, href, level) => { const p = resolvePath(base, href); const ch = chIndex(p); if (ch >= 0 && title) toc.push({ title: title.slice(0, 200), ch, frag: fragOf(href), level: Math.min(level, 5) }); };
    const navItem = [...manifest.values()].find((m) => /(^|\s)nav(\s|$)/.test(m.props));
    if (navItem) {
      const t = await z.text(navItem.path);
      if (t) {
        const navs = findAll(parseXml(t), 'nav'), nav = navs.find((x) => /(^|\s)toc(\s|$)/.test(x.attrs.type || '')) || navs[0];
        const walk = (list, level) => { for (const li of childEls(list, 'li')) { const a = find(li, 'a') || find(li, 'span'); if (a) addToc(clean(text(a)), navItem.path, a.attrs.href || '', level); for (const sub of childEls(li)) if (sub.name === 'ol' || sub.name === 'ul') walk(sub, level + 1); } };
        const lst = nav && (find(nav, 'ol') || find(nav, 'ul')); if (lst) walk(lst, 0);
      }
    }
    if (!toc.length) {
      const ncxId = spineEl && spineEl.attrs.toc, ncx = (ncxId && manifest.get(ncxId)) || [...manifest.values()].find((m) => /dtbncx/i.test(m.type));
      const t = ncx && await z.text(ncx.path);
      if (t) {
        const walk = (pt, level) => { for (const np of childEls(pt, 'navpoint')) { const lab = find(np, 'navlabel'), c = childEls(np, 'content')[0]; if (lab && c) addToc(clean(text(lab)), ncx.path, c.attrs.src || '', level); walk(np, level + 1); } };
        const nm = find(parseXml(t), 'navmap'); if (nm) walk(nm, 0);
      }
    }
    const titleOf = new Map(); for (const e of toc) if (!titleOf.has(e.ch)) titleOf.set(e.ch, e.title);
    const chapters = spine.map((s, i) => ({ title: titleOf.get(i) || '' }));

    let coverPath = null;
    const cm = findAll(meta, 'meta').find((m) => m.attrs.name === 'cover'); if (cm && manifest.get(cm.attrs.content)) coverPath = manifest.get(cm.attrs.content).path;
    const ci = [...manifest.values()].find((m) => /(^|\s)cover-image(\s|$)/.test(m.props)); if (ci) coverPath = ci.path;

    return {
      format: 'epub', title: md('title'), author: md('creator'), lang: md('language'), chapters, toc, comic: false,
      async chapter(i) {
        const s = spine[i]; if (!s) throw new Error('range');
        const t = await z.text(s.path); if (t == null) throw new Error('missing');
        const tree = parseXml(t), body = find(tree, 'body') || tree, imgs = new Set();
        const ctx = {
          imgs,
          img: (h) => { const p = resolvePath(s.path, h); return p && IMG_EXT.test(p) && z.find(p) ? z.find(p).name : null; },
          link: (h) => {
            if (externalOk(h)) return { ext: h };
            if (/^[a-z][a-z0-9+.-]*:/i.test(h)) return null;
            if (h[0] === '#') return { int: s.path + '#' + fragOf(h) };
            const p = resolvePath(s.path, h); const ch = chIndex(p); return ch >= 0 ? { int: spine[ch].path + (h.includes('#') ? '#' + fragOf(h) : '') } : null;
          },
        };
        return { html: renderChildren(body, ctx, 0), images: [...imgs] };
      },
      locate(ref) { const p = String(ref).split('#')[0]; return { ch: chIndex(p), frag: fragOf(ref) }; },
      async image(p) { const b = await z.bytes(p); return b ? { mime: mimeOf(p), bytes: b } : null; },
      async cover() { if (!coverPath || !z.find(coverPath)) return null; return this.image(z.find(coverPath).name); },
    };
  }

  /* ---------- FB2 ---------- */
  const b64ToBytes = (s) => { const bin = atob(String(s).replace(/[^A-Za-z0-9+/=]/g, '')); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const hrefOf = (el) => el.attrs.href || '';
  function fb2Name(a) {
    const g = (n) => { const e = find(a, n); return e ? clean(text(e)) : ''; };
    return clean([g('first-name'), g('middle-name'), g('last-name')].filter(Boolean).join(' ')) || g('nickname');
  }
  function openFb2(xmlText) {
    const tree = parseXml(xmlText), fb = find(tree, 'fictionbook'); if (!fb) throw new Error('bad-fb2');
    const ti = find(fb, 'title-info');
    const title = ti && find(ti, 'book-title') ? clean(text(find(ti, 'book-title'))) : '';
    const author = ti ? childEls(ti, 'author').map(fb2Name).filter(Boolean).join(', ') : '';
    const lang = ti && find(ti, 'lang') ? clean(text(find(ti, 'lang'))) : '';
    const bin = new Map(); for (const b of childEls(fb, 'binary')) if (b.attrs.id) bin.set(b.attrs.id, { mime: b.attrs['content-type'] || 'image/jpeg', b64: text(b) });
    const bodies = childEls(fb, 'body'), main = bodies.find((b) => !b.attrs.name) || bodies[0];
    if (!main) throw new Error('bad-fb2');
    const notes = bodies.filter((b) => b !== main);
    const units = []; // { title, els:[...] }
    const tOf = (el) => { const t = childEls(el, 'title')[0]; return t ? clean(text(t)) : ''; };
    const mainTitle = tOf(main); let lead = [];
    for (const k of childEls(main)) {
      if (k.name === 'section') { if (lead.length) { units.push({ title: mainTitle, els: lead }); lead = []; } units.push({ title: tOf(k), els: [k] }); }
      else lead.push(k);
    }
    if (lead.length) units.push({ title: mainTitle, els: lead });
    for (const nb of notes) units.push({ title: tOf(nb) || nb.attrs.name || '', els: childEls(nb), notes: true });
    if (!units.length) throw new Error('empty');
    const anchors = new Map();
    const collect = (el, ch) => { if (el.attrs.id && !anchors.has(el.attrs.id)) anchors.set(el.attrs.id, ch); for (const k of el.kids) if (isEl(k)) collect(k, ch); };
    units.forEach((u, i) => u.els.forEach((e) => collect(e, i)));

    const inl = (el, ctx, d) => {
      let s = ''; for (const k of el.kids) s += typeof k === 'string' ? esc(k) : rnd(k, ctx, d + 1); return s;
    };
    const rnd = (el, ctx, d) => {
      if (d > 100) return '';
      const id = idAttr(el);
      switch (el.name) {
        case 'section': return '<div' + id + '>' + inl(el, ctx, d) + '</div>';
        case 'title': return '<h' + Math.min(6, ctx.level + 1) + id + '>' + childEls(el).map((k) => inl(k, ctx, d)).join(' ') + '</h' + Math.min(6, ctx.level + 1) + '>';
        case 'subtitle': return '<h5' + id + '>' + inl(el, ctx, d) + '</h5>';
        case 'p': return '<p' + id + '>' + inl(el, ctx, d) + '</p>';
        case 'v': return '<p' + id + '>' + inl(el, ctx, d) + '</p>';
        case 'empty-line': return '<br>';
        case 'poem': return '<blockquote' + id + '>' + inl(el, ctx, d) + '</blockquote>';
        case 'stanza': return '<div' + id + '>' + inl(el, ctx, d) + '<br></div>';
        case 'epigraph': case 'cite': return '<blockquote' + id + '>' + inl(el, ctx, d) + '</blockquote>';
        case 'text-author': return '<p' + id + '><em>' + inl(el, ctx, d) + '</em></p>';
        case 'annotation': return '<div' + id + '>' + inl(el, ctx, d) + '</div>';
        case 'emphasis': return '<em>' + inl(el, ctx, d) + '</em>';
        case 'strong': return '<strong>' + inl(el, ctx, d) + '</strong>';
        case 'strikethrough': return '<s>' + inl(el, ctx, d) + '</s>';
        case 'sub': return '<sub>' + inl(el, ctx, d) + '</sub>';
        case 'sup': return '<sup>' + inl(el, ctx, d) + '</sup>';
        case 'code': return '<code>' + inl(el, ctx, d) + '</code>';
        case 'style': return inl(el, ctx, d);
        case 'image': { const h = hrefOf(el); if (h[0] !== '#' || !bin.has(h.slice(1))) return ''; ctx.imgs.add(h); return '<img data-img="' + esc(h) + '" alt="">'; }
        case 'a': { const h = hrefOf(el).trim(), inner = inl(el, ctx, d); if (h[0] === '#' && anchors.has(h.slice(1))) return '<a data-int="' + esc(h) + '" href="#">' + inner + '</a>'; if (externalOk(h)) return '<a data-ext="' + esc(h) + '" href="#">' + inner + '</a>'; return inner; }
        case 'table': return '<table' + id + '>' + inl(el, ctx, d) + '</table>';
        case 'tr': return '<tr>' + inl(el, ctx, d) + '</tr>';
        case 'th': case 'td': { let ex = ''; for (const a of ['colspan', 'rowspan']) { const v = parseInt(el.attrs[a], 10); if (v > 1 && v <= 100) ex += ' ' + a + '="' + v + '"'; } return '<' + el.name + ex + '>' + inl(el, ctx, d) + '</' + el.name + '>'; }
        default: return inl(el, ctx, d);
      }
    };
    // poziom nagłówka zależy od zagnieżdżenia sekcji
    const sec = (el, ctx, d, lvl) => {
      ctx.level = lvl; let s = '';
      if (el.name === 'section') {
        s += '<div' + idAttr(el) + '>';
        for (const k of el.kids) if (isEl(k)) s += k.name === 'section' ? sec(k, ctx, d + 1, lvl + 1) : ((ctx.level = lvl), rnd(k, ctx, d + 1));
        return s + '</div>';
      }
      return rnd(el, ctx, d);
    };
    return {
      format: 'fb2', title, author, lang, chapters: units.map((u, i) => ({ title: u.title || String(i + 1) })), comic: false,
      toc: units.map((u, i) => ({ title: u.title || String(i + 1), ch: i, frag: '', level: 0 })),
      async chapter(i) { const u = units[i]; if (!u) throw new Error('range'); const ctx = { imgs: new Set(), level: 1 }; let html = ''; for (const e of u.els) html += sec(e, ctx, 0, 1); return { html, images: [...ctx.imgs] }; },
      locate(ref) { const id = String(ref).replace(/^#/, ''); return { ch: anchors.has(id) ? anchors.get(id) : -1, frag: id }; },
      async image(p) { const b = bin.get(String(p).replace(/^#/, '')); if (!b) return null; const bytes = b64ToBytes(b.b64); return bytes.length > MAX_ENTRY ? null : { mime: /^image\//.test(b.mime) ? b.mime : 'image/jpeg', bytes }; },
      async cover() { const c = ti && find(ti, 'coverpage'), im = c && find(c, 'image'); return im && hrefOf(im)[0] === '#' ? this.image(hrefOf(im)) : null; },
    };
  }

  /* ---------- CBZ (komiks jako zdjęcia w ZIP) ---------- */
  function openCbz(bytes) {
    const z = zipAccess(bytes);
    const pages = z.entries.filter((e) => IMG_EXT.test(e.name) && !/(^|\/)(__MACOSX|\.)/.test(e.name) && !/\.svg$/i.test(e.name)).map((e) => e.name).sort(naturalCompare);
    if (!pages.length) throw new Error('empty');
    const name = (p) => p.split('/').pop();
    return {
      format: 'cbz', title: '', author: '', lang: '', comic: true, pages,
      chapters: pages.map((p, i) => ({ title: String(i + 1) })), toc: [],
      async chapter() { throw new Error('comic'); },
      locate() { return { ch: -1, frag: '' }; },
      async image(p) { const b = await z.bytes(p, 40 * 1024 * 1024); return b ? { mime: mimeOf(p), bytes: b } : null; },
      async cover() { return this.image(pages[0]); },
      pageName: name,
    };
  }

  /* ---------- zwykły tekst ---------- */
  function openTxt(bytes, name) {
    const raw = decodeText(bytes).replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
    const lines = raw.split('\n'), blank = lines.filter((l) => !l.trim()).length;
    const oneLine = blank < lines.length / 10; // brak pustych wierszy: każdy wiersz to akapit
    let paras;
    if (oneLine) paras = lines.map((l) => l.trim()).filter(Boolean);
    else paras = raw.split(/\n\s*\n/).map((p) => p.split('\n').map((l) => l.trim()).filter(Boolean).join(' ')).filter(Boolean);
    const chunks = []; let cur = [], len = 0;
    for (const p of paras) { cur.push(p); len += p.length; if (len >= 12000) { chunks.push(cur); cur = []; len = 0; } }
    if (cur.length) chunks.push(cur);
    if (!chunks.length) throw new Error('empty');
    const title = String(name || '').replace(/\.[^.]+$/, '');
    return {
      format: 'txt', title, author: '', lang: '', comic: false,
      chapters: chunks.map((c, i) => ({ title: String(i + 1) })), toc: [],
      async chapter(i) { const c = chunks[i]; if (!c) throw new Error('range'); return { html: c.map((p) => '<p>' + esc(p) + '</p>').join(''), images: [] }; },
      locate() { return { ch: -1, frag: '' }; },
      async image() { return null; }, async cover() { return null; },
    };
  }

  /* ---------- wejście: rozpoznanie formatu ---------- */
  async function openBook(bytes, name) {
    name = String(name || '');
    if (/\.(mobi|azw3?|prc|kfx)$/i.test(name) || (bytes.length > 68 && new TextDecoder('latin1').decode(bytes.subarray(60, 68)) === 'BOOKMOBI')) throw new Error('mobi');
    if (bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) throw new Error('pdf');
    if (bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4B) {
      let z; try { z = zipAccess(bytes); } catch (e) { throw new Error('bad-zip'); }
      if (z.find('META-INF/container.xml')) return openEpub(bytes);
      const fb = z.entries.find((e) => /\.fb2$/i.test(e.name));
      if (fb) return openFb2(decodeXmlBytes(await readEntry(bytes, fb, MAX_TEXT)));
      return openCbz(bytes);
    }
    const head = decodeText(bytes.subarray(0, 4096));
    if (/<FictionBook[\s>]/i.test(head)) return openFb2(decodeXmlBytes(bytes));
    if (/^\s*<(\?xml|!doctype html|html)/i.test(head) && /\.(x?html?)$/i.test(name)) throw new Error('unsupported');
    return openTxt(bytes, name);
  }

  /* ---------- pomocnicze ---------- */
  const fmtBytes = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  /* postęp 0..1 z numeru rozdziału i położenia w nim */
  const progress = (ch, frac, total) => (total > 0 ? clamp((ch + clamp(frac || 0, 0, 1)) / total, 0, 1) : 0);

  return { readZipIndex, readEntry, zipAccess, parseXml, text, find, findAll, decodeEntities, decodeText, decodeXmlBytes, resolvePath, naturalCompare, esc,
    openBook, openEpub, openFb2, openCbz, openTxt, fmtBytes, clamp, progress, mimeOf, IMG_EXT };
});
