const assert = require('assert');
const C = require('../shared/core.js');
const I = require('../shared/i18n.js');
const enc = new TextEncoder();
const u8 = (s) => (typeof s === 'string' ? enc.encode(s) : s);

/* minimalny pisarz ZIP do testów (magazyn albo deflate) */
const T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
async function deflate(b) { const cs = new CompressionStream('deflate-raw'); const w = cs.writable.getWriter(); w.write(b); w.close(); return new Uint8Array(await new Response(cs.readable).arrayBuffer()); }
async function zip(files, useDeflate) {
  const parts = [], cd = []; let off = 0;
  for (const [name, data0] of Object.entries(files)) {
    const data = u8(data0), nm = enc.encode(name), def = useDeflate && data.length > 0, body = def ? await deflate(data) : data;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x800, 6); lh.writeUInt16LE(def ? 8 : 0, 8); lh.writeUInt32LE(crc(data), 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x800, 8); ch.writeUInt16LE(def ? 8 : 0, 10); ch.writeUInt32LE(crc(data), 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, nm, Buffer.from(body)); cd.push(ch, nm); off += 30 + nm.length + body.length;
  }
  const cdb = Buffer.concat(cd), eo = Buffer.alloc(22); eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(cd.length / 2, 8); eo.writeUInt16LE(cd.length / 2, 10); eo.writeUInt32LE(cdb.length, 12); eo.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...parts, cdb, eo]));
}

const CONTAINER = '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>';
const OPF = `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Żółta książka</dc:title><dc:creator>Jan Kowalski</dc:creator><dc:language>pl</dc:language><meta name="cover" content="cov"/></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c1" href="text/ch%201.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/><item id="cov" href="img/cover.png" media-type="image/png"/><item id="pic" href="img/pic.jpg" media-type="image/jpeg"/></manifest>
<spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`;
const NAV = '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="text/ch%201.xhtml">Początek</a><ol><li><a href="text/ch%201.xhtml#sec">Podrozdział</a></li></ol></li><li><a href="text/ch2.xhtml">Koniec</a></li></ol></nav></body></html>';
const CH1 = `<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title><style>body{display:none}</style><script>alert(1)</script></head>
<body onload="alert(2)"><h1 id="top">Początek</h1><p class="x" style="color:red" onclick="alert(3)">Ala &amp; kot &nbsp;&hellip; <em>kursywa</em> <script>alert(4)</script><a href="javascript:alert(5)">zły</a> <a href="https://example.com/a?b=1&amp;c=2">link</a> <a href="ch2.xhtml#x">dalej</a> <a href="#sec">tu</a> <a href="data:text/html,hi">dane</a></p>
<p id="sec">Sekcja <img src="../img/pic.jpg" alt='a "q"' onerror="alert(6)"/> <img src="https://evil.example/x.png"/><iframe src="https://evil.example"></iframe><object data="x"></object></p>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><script>alert(7)</script><image xlink:href="../img/cover.png"/></svg><table><tr><td colspan="2" onclick="x">a</td></tr></table><form action="https://evil"><input name="q"/><button>go</button></form><custom-tag>wnętrze</custom-tag><br/>koniec</body></html>`;
const CH2 = '<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Drugi rozdział</p></body></html>';
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

(async () => {
  /* ---- XML ---- */
  const x = C.parseXml('<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x "boom">]><a xmlns:l="u" l:href="#q" b=\'1 > 0\'>t&lt;<![CDATA[<raw>]]><b/><!-- c --><i>w</i>&x;&#x42;&#67;</a>');
  const a = x.kids[0]; assert.strictEqual(a.name, 'a'); assert.strictEqual(a.attrs.href, '#q'); assert.strictEqual(a.attrs.b, '1 > 0');
  assert.strictEqual(C.text(a), 't<<raw>w&x;BC', 'encje własne nie są rozwijane');
  assert.strictEqual(C.decodeEntities('&#x1F600;&#0;&#xD800;&nbsp;'), '😀\u00a0');
  assert.strictEqual(C.parseXml('<a>'.repeat(1000) + 'x').kids.length, 1); // głębokość nie przepełnia stosu

  /* ---- ścieżki ---- */
  assert.strictEqual(C.resolvePath('OEBPS/text/a.xhtml', '../img/p%20x.jpg#f'), 'OEBPS/img/p x.jpg');
  assert.strictEqual(C.resolvePath('a.xhtml', '../../etc/passwd'), null);
  assert.strictEqual(C.resolvePath('a/b.xhtml', 'https://x/y'), null);
  assert.strictEqual(C.resolvePath('a/b.xhtml', '/z.xhtml'), 'z.xhtml');
  assert.deepStrictEqual(['10.jpg', '2.jpg', '1.jpg', 'a/3.jpg'].sort(C.naturalCompare), ['1.jpg', '2.jpg', '10.jpg', 'a/3.jpg']);

  /* ---- EPUB (magazyn i deflate) ---- */
  for (const useDeflate of [false, true]) {
    const files = { mimetype: 'application/epub+zip', 'META-INF/container.xml': CONTAINER, 'OEBPS/content.opf': OPF, 'OEBPS/nav.xhtml': NAV, 'OEBPS/text/ch 1.xhtml': CH1, 'OEBPS/text/ch2.xhtml': CH2, 'OEBPS/img/cover.png': PNG, 'OEBPS/img/pic.jpg': PNG };
    const bk = await C.openBook(await zip(files, useDeflate), 'x.epub');
    assert.strictEqual(bk.format, 'epub'); assert.strictEqual(bk.title, 'Żółta książka'); assert.strictEqual(bk.author, 'Jan Kowalski'); assert.strictEqual(bk.lang, 'pl');
    assert.strictEqual(bk.chapters.length, 2);
    assert.deepStrictEqual(bk.toc.map((t) => [t.title, t.ch, t.frag, t.level]), [['Początek', 0, '', 0], ['Podrozdział', 0, 'sec', 1], ['Koniec', 1, '', 0]]);
    const ch = await bk.chapter(0), h = ch.html;
    for (const bad of ['<script', 'alert', 'onclick', 'onerror', 'onload', 'style=', 'class=', '<iframe', '<object', '<form', '<input', '<button', 'javascript:', 'evil.example', 'data:text', 'custom-tag', '<svg', '<head', '<title']) assert.ok(!h.includes(bad), 'nie powinno zawierać: ' + bad + '\n' + h);
    assert.ok(h.includes('<h1 id="b-top">Początek</h1>')); assert.ok(h.includes('Ala &amp; kot \u00a0… <em>kursywa</em>'));
    assert.ok(h.includes('data-ext="https://example.com/a?b=1&amp;c=2"'), h); assert.ok(h.includes('data-int="OEBPS/text/ch2.xhtml#x"')); assert.ok(h.includes('data-int="OEBPS/text/ch 1.xhtml#sec"'));
    assert.ok(h.includes('<img data-img="OEBPS/img/pic.jpg" alt="a &quot;q&quot;">')); assert.ok(h.includes('<img data-img="OEBPS/img/cover.png" alt="">'));
    assert.deepStrictEqual(ch.images.sort(), ['OEBPS/img/cover.png', 'OEBPS/img/pic.jpg']);
    assert.ok(h.includes('<td colspan="2">a</td>')); assert.ok(h.includes('wnętrze')); assert.ok(h.endsWith('<br>koniec'));
    assert.deepStrictEqual(bk.locate('OEBPS/text/ch2.xhtml#x'), { ch: 1, frag: 'x' });
    assert.deepStrictEqual(bk.locate('OEBPS/nieznany.xhtml'), { ch: -1, frag: '' });
    const im = await bk.image('OEBPS/img/pic.jpg'); assert.strictEqual(im.mime, 'image/jpeg'); assert.deepStrictEqual([...im.bytes], [...PNG]);
    assert.deepStrictEqual([...(await bk.cover()).bytes], [...PNG]);
  }
  // DRM i uszkodzone pliki
  const encr = (alg, uri) => `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="${alg}"/><enc:CipherData><enc:CipherReference URI="${uri}"/></enc:CipherData></enc:EncryptedData></encryption>`;
  const base = { 'META-INF/container.xml': CONTAINER, 'OEBPS/content.opf': OPF, 'OEBPS/nav.xhtml': NAV, 'OEBPS/text/ch 1.xhtml': CH1, 'OEBPS/text/ch2.xhtml': CH2 };
  await assert.rejects(C.openBook(await zip({ ...base, 'META-INF/encryption.xml': encr('http://www.w3.org/2001/04/xmlenc#aes128-cbc', 'OEBPS/text/ch2.xhtml') }), 'd.epub'), /drm/);
  const okFont = await C.openBook(await zip({ ...base, 'META-INF/encryption.xml': encr('http://www.idpf.org/2008/embedding', 'OEBPS/f.otf') }), 'f.epub'); assert.strictEqual(okFont.chapters.length, 2);
  await assert.rejects(C.openBook(await zip({ 'META-INF/container.xml': CONTAINER }), 'b.epub'), /bad-epub/);
  await assert.rejects(C.openBook(u8('PK\u0003\u0004 uszkodzony'), 'z.epub'), /bad-zip/);
  const zbomb = await zip({ ...base, 'OEBPS/text/ch2.xhtml': 'x' }); // rozmiar w nagłówku podmieniony na 100 MB
  const bomb = Buffer.from(zbomb); const cdOff = bomb.indexOf(Buffer.from([0x50, 0x4b, 1, 2])); for (let p = cdOff; p < bomb.length - 22; p++) if (bomb.readUInt32LE(p) === 0x02014b50) { const nl = bomb.readUInt16LE(p + 28); if (bomb.slice(p + 46, p + 46 + nl).toString() === 'OEBPS/text/ch2.xhtml') bomb.writeUInt32LE(100 * 1024 * 1024, p + 24); }
  const bb = await C.openBook(new Uint8Array(bomb), 'bomb.epub'); await assert.rejects(bb.chapter(1), /too-big/);

  /* ---- FB2 (win-1251) ---- */
  const fb2 = `<?xml version="1.0" encoding="windows-1251"?><FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink"><description><title-info><author><first-name>Иван</first-name><last-name>Петров</last-name></author><book-title>Книга</book-title><lang>ru</lang><coverpage><image l:href="#cov.png"/></coverpage></title-info></description>
<body><title><p>Книга</p></title><section id="s1"><title><p>Глава 1</p></title><p>Привет, <emphasis>мир</emphasis>! <a l:href="#n1" type="note">[1]</a> <a l:href="http://x.example/">сайт</a><a l:href="javascript:alert(1)">bad</a></p><empty-line/><poem><stanza><v>строка раз</v><v>строка два</v></stanza></poem><image l:href="#pic.png"/><section id="s11"><title><p>Вложенная</p></title><p>Текст</p></section></section><section><title><p>Глава 2</p></title><p>Конец</p></section></body>
<body name="notes"><title><p>Примечания</p></title><section id="n1"><title><p>1</p></title><p>Заметка</p></section></body>
<binary id="cov.png" content-type="image/png">iVBORw0KGgo=</binary><binary id="pic.png" content-type="image/png">iVBORw0KGgo=</binary></FictionBook>`;
  const fbBytes = new Uint8Array(Buffer.from(require('child_process').spawnSync('iconv', ['-f', 'utf-8', '-t', 'cp1251'], { input: fb2 }).stdout || []));
  const useBytes = fbBytes.length ? fbBytes : u8(fb2.replace('windows-1251', 'utf-8'));
  for (const wrap of [false, true]) {
    const input = wrap ? await zip({ 'книга.fb2': useBytes }, true) : useBytes;
    const bk = await C.openBook(input, wrap ? 'k.fb2.zip' : 'k.fb2');
    assert.strictEqual(bk.format, 'fb2'); assert.strictEqual(bk.title, 'Книга'); assert.strictEqual(bk.author, 'Иван Петров'); assert.strictEqual(bk.lang, 'ru');
    assert.deepStrictEqual(bk.chapters.map((c) => c.title), ['Книга', 'Глава 1', 'Глава 2', 'Примечания']);
    const c1 = await bk.chapter(1), h = c1.html;
    assert.ok(h.includes('Привет, <em>мир</em>!'), h); assert.ok(h.includes('<h2>Глава 1</h2>')); assert.ok(h.includes('<h3>Вложенная</h3>'), h);
    assert.ok(h.includes('data-int="#n1"')); assert.ok(h.includes('data-ext="http://x.example/"')); assert.ok(!h.includes('javascript')); assert.ok(h.includes('<p>строка раз</p><p>строка два</p>'));
    assert.ok(h.includes('<img data-img="#pic.png" alt="">')); assert.deepStrictEqual(c1.images, ['#pic.png']);
    assert.deepStrictEqual(bk.locate('#n1'), { ch: 3, frag: 'n1' }); assert.deepStrictEqual(bk.locate('#s11'), { ch: 1, frag: 's11' });
    assert.strictEqual((await bk.image('#pic.png')).mime, 'image/png'); assert.strictEqual((await bk.cover()).bytes.length, 8);
  }

  /* ---- CBZ ---- */
  const cbz = await C.openBook(await zip({ 'p/10.jpg': PNG, 'p/2.jpg': PNG, 'p/1.png': PNG, 'readme.txt': 'x', '__MACOSX/p/1.png': PNG }, false), 'k.cbz');
  assert.strictEqual(cbz.format, 'cbz'); assert.deepStrictEqual(cbz.pages, ['p/1.png', 'p/2.jpg', 'p/10.jpg']); assert.ok(cbz.comic);
  await assert.rejects(C.openBook(await zip({ 'a.txt': 'x' }, false), 'a.zip'), /empty/);

  /* ---- TXT ---- */
  const t1 = await C.openBook(u8('Pierwszy akapit\nciąg dalszy.\n\nDrugi <b>akapit</b>.\n'), 'a.txt');
  assert.strictEqual(t1.format, 'txt'); assert.strictEqual(t1.title, 'a'); assert.strictEqual((await t1.chapter(0)).html, '<p>Pierwszy akapit ciąg dalszy.</p><p>Drugi &lt;b&gt;akapit&lt;/b&gt;.</p>');
  const lines = Array.from({ length: 50 }, (_, i) => 'Wiersz ' + i).join('\n'); assert.strictEqual((await (await C.openBook(u8(lines), 'b.txt')).chapter(0)).html.split('</p><p>').length, 50);
  const big = Array.from({ length: 3000 }, (_, i) => 'Zdanie numer ' + i + ' w dość długim akapicie.').join('\n'); const t3 = await C.openBook(u8(big), 'c.txt'); assert.ok(t3.chapters.length >= 5);
  const ic = (txt, cp) => { const r = require('child_process').spawnSync('iconv', ['-f', 'utf-8', '-t', cp], { input: txt }); return r.status === 0 ? new Uint8Array(r.stdout) : null; };
  const pl = 'Zażółć gęślą jaźń. Wszystko to jest polskim tekstem bez UTF-8, zapisanym w starym kodowaniu systemu Windows.', plb = ic(pl, 'cp1250');
  if (plb) assert.strictEqual(C.decodeText(plb), pl, 'win-1250');
  assert.strictEqual(C.decodeText(Uint8Array.from([0xCF, 0xF0, 0xE8, 0xE2, 0xE5, 0xF2])), 'Привет', 'win-1251');
  assert.strictEqual(C.decodeText(Uint8Array.from([0xEF, 0xBB, 0xBF, 0x41])), 'A');
  assert.strictEqual(C.decodeText(Uint8Array.from([0xFF, 0xFE, 0x41, 0x00])), 'A');
  await assert.rejects(C.openBook(new Uint8Array(0), 'e.txt'), /empty/);

  /* ---- niewspierane ---- */
  await assert.rejects(C.openBook(u8('%PDF-1.4 ...'), 'x.pdf'), /pdf/);
  await assert.rejects(C.openBook(u8('x'), 'x.mobi'), /mobi/);
  const mobi = new Uint8Array(100); mobi.set(enc.encode('BOOKMOBI'), 60); await assert.rejects(C.openBook(mobi, 'x.bin'), /mobi/);

  /* ---- audiobooki: znaczniki i grupowanie ---- */
  {
    const M = require('../shared/media.js'), fs = require('fs'), os = require('os'), path = require('path');
    const size4 = (n) => [(n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
    const frame = (id, text) => { const b = Buffer.concat([Buffer.from([3]), Buffer.from(text, 'utf8')]); return Buffer.concat([Buffer.from(id), Buffer.from(size4(b.length)), Buffer.from([0, 0]), b]); };
    const fr = Buffer.concat([frame('TIT2', 'Rozdział 1'), frame('TALB', 'Opowieść zimowa'), frame('TPE1', 'Jan Żółkiewski')]), n = fr.length;
    const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.from([3, 0, 0, (n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127]), fr, Buffer.alloc(64)]);
    const m = await M.audioMeta(async (o, k) => new Uint8Array(mp3.subarray(o, o + k)), mp3.length);
    assert.deepStrictEqual([m.title, m.album, m.artist], ['Rozdział 1', 'Opowieść zimowa', 'Jan Żółkiewski']);
    const junk = await M.audioMeta(async (o, k) => new Uint8Array(k), 5000); assert.strictEqual(junk.title, '');
    assert(M.isAudio('a.M4B') && M.isBook('a.pdf') && !M.isBook('a.mp3') && !M.isAudio('a.exe'));
    assert.strictEqual(M.fmtTime(3725), '1:02:05');

    /* folder z książkami: grupowanie, zapis miejsca, fragmenty plików */
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-')), st = path.join(dir, 'stan', 'folder.json'), lib = path.join(dir, 'lib'); fs.mkdirSync(path.join(lib, 'Audio'), { recursive: true });
    for (const f of ['Audio/2.mp3', 'Audio/10.mp3', 'Powieść.epub', 'zdjecie.jpg', '.ukryty.txt']) fs.writeFileSync(path.join(lib, f), '0123456789');
    const make = () => require('../desktop/folder.js')({ fs, path, crypto: require('crypto'), stateFile: st, accept: (x) => M.isBook(x) || M.isAudio(x) });
    const F = make(); assert.strictEqual(await F.scan(), null); const d = await F.set(lib); assert.strictEqual(d.items.length, 3);
    const g = M.group(d.items, C.naturalCompare); assert.strictEqual(g.length, 2);
    const au = g.find((x) => x.audio); assert.deepStrictEqual(au.items.map((x) => x.rel), ['Audio/2.mp3', 'Audio/10.mp3']);
    assert.strictEqual(F.save(au.id, { last: { ch: 1, frac: 33 }, progress: 0.5, opened: 200, marks: [{ ch: 0, frac: 1, label: 'x' }] }), true);
    assert.strictEqual(F.save(au.id, { last: { ch: 0, frac: 1 }, opened: 100 }), false, 'starszy zapis nie może nadpisać nowszego');
    const F2 = make(), d2 = await F2.scan(); assert.strictEqual(d2.pos[au.id].last.frac, 33); assert.strictEqual(d2.items.length, 3);
    const rd = async (o) => { let t = ''; for await (const c of o.stream) t += c; return t; }, id = au.items[0].id;
    let o = F2.open(id, 'bytes=2-4'); assert.strictEqual(o.status, 206); assert.strictEqual(o.headers['Content-Range'], 'bytes 2-4/10'); assert.strictEqual(await rd(o), '234');
    o = F2.open(id, 'bytes=-3'); assert.strictEqual(await rd(o), '789'); assert.strictEqual(F2.open(id, 'bytes=50-').status, 416); assert.strictEqual(F2.open('../x', null), null);
    F2.off(); assert.strictEqual(await make().scan(), null); assert(fs.existsSync(path.join(lib, 'Powieść.epub')));
    fs.rmSync(dir, { recursive: true });
  }

  /* ---- pomocnicze ---- */
  assert.strictEqual(C.progress(1, 0.5, 4), 0.375); assert.strictEqual(C.progress(9, 2, 4), 1); assert.strictEqual(C.progress(0, 0, 0), 0);
  assert.strictEqual(C.fmtBytes(1536), '1.5 KB');

  /* ---- tłumaczenia ---- */
  for (const [k, v] of Object.entries(I.D)) {
    assert.strictEqual(v.length, 13, k);
    const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
    for (const t of v) assert.strictEqual(vars(t), vars(k), 'zmienne w „' + k + '” → „' + t + '”');
  }
  assert.strictEqual(I.APP_NAMES.pl, 'Książki by Paker');
  console.log('Książki: testy OK');
})().catch((e) => { console.error(e); process.exit(1); });

// Paker Design System: bound installer motion to one cycle and honor Windows preferences.
{
  const installer = require('node:fs').readFileSync(require('node:path').join(__dirname, '../desktop/installer/books.nsi'), 'utf8');
  assert.match(installer, /SystemParametersInfoW\(i 0x1042/);
  assert.match(installer, /\$\{If\} \$1 != 0\s+\$\{AndIf\} \$0 != 0\s+\$\{NSD_CreateTimer\} WelcomeAnimTick 200/);
  assert.match(installer, /\$\{If\} \$AnimIdx >= 6\s+\$\{NSD_KillTimer\} WelcomeAnimTick/);
  assert.match(installer, /Function WelcomeAnimLeave\s+\$\{NSD_KillTimer\} WelcomeAnimTick/);
}
