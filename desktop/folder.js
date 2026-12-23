'use strict';
/* Folder z książkami: pliki zostają na swoim miejscu, program tylko je czyta. Miejsce czytania zapisujemy
   w pliku „.paker-ksiazki.json” w tym folderze, dzięki czemu wędruje razem z folderem między komputerami. */
module.exports = function createFolder({ fs, path, crypto, stateFile, accept }) {
  const MAX = 20000, POS = '.paker-ksiazki.json'; let root = '', files = new Map();
  try { const d = JSON.parse(fs.readFileSync(stateFile, 'utf8')); if (typeof d.dir === 'string' && path.isAbsolute(d.dir)) root = d.dir; } catch (e) { /* folder niewybrany */ }
  const idOf = (rel) => crypto.createHash('sha1').update(rel.toLowerCase().normalize('NFC')).digest('hex').slice(0, 24);
  const store = () => { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify({ dir: root })); };
  const readPos = () => { try { const f = path.join(root, POS); if (fs.statSync(f).size > 20e6) return {}; const d = JSON.parse(fs.readFileSync(f, 'utf8')); return d && d.b && typeof d.b === 'object' ? d.b : {}; } catch (e) { return {}; } };
  async function scan() {
    if (!root) return null; files = new Map(); const items = [], stack = ['']; let dirs = 0;
    try { await fs.promises.access(root); } catch (e) { return { name: path.basename(root) || root, items: [], pos: {}, missing: true }; }
    while (stack.length && items.length < MAX && dirs++ < 20000) {
      const d = stack.pop(); let l; try { l = await fs.promises.readdir(path.join(root, d), { withFileTypes: true }); } catch (e) { continue; }
      for (const x of l) {
        if (x.name.startsWith('.')) continue; const rel = d ? d + '/' + x.name : x.name;
        if (x.isDirectory()) { if (rel.split('/').length < 12) stack.push(rel); continue; }
        if (!x.isFile() || !accept(x.name)) continue;
        try { const st = await fs.promises.stat(path.join(root, rel)); const id = idOf(rel); files.set(id, path.join(root, rel)); items.push({ id, rel, size: st.size }); } catch (e) { /* plik zniknął w trakcie */ }
      }
    }
    return { name: path.basename(root) || root, items, pos: readPos() };
  }
  function set(dir) { root = dir; store(); return scan(); }
  function off() { root = ''; files = new Map(); store(); return true; }
  function save(id, e) {
    if (!root || typeof id !== 'string' || id.length > 600 || !e || typeof e !== 'object') return false;
    const n = (v) => (isFinite(+v) ? +v : 0), marks = (Array.isArray(e.marks) ? e.marks : []).slice(0, 100).map((m) => ({ ch: n(m && m.ch), frac: n(m && m.frac), label: String((m && m.label) || '').slice(0, 300) }));
    const b = readPos(); if (b[id] && n(b[id].opened) > n(e.opened)) return false; // drugi komputer zapisał coś nowszego
    b[id] = { last: { ch: n(e.last && e.last.ch), frac: n(e.last && e.last.frac) }, progress: n(e.progress), opened: n(e.opened), marks };
    try { const f = path.join(root, POS); fs.writeFileSync(f + '.tmp', JSON.stringify({ v: 1, b })); fs.renameSync(f + '.tmp', f); return true; } catch (x) { return false; } // folder tylko do odczytu
  }
  const MIME = { mp3: 'audio/mpeg', m4b: 'audio/mp4', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', wav: 'audio/wav' };
  /* odpowiedź na ksiazka://p/<id>, także we fragmentach (przewijanie audiobooka) */
  function open(id, range) {
    const f = files.get(id); if (!f) return null; let st; try { st = fs.statSync(f); } catch (e) { return null; }
    const h = { 'Content-Type': MIME[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' }, m = /^bytes=(\d*)-(\d*)$/.exec(range || '');
    let a = 0, z = st.size - 1, status = 200;
    if (m && (m[1] || m[2])) { if (m[1]) { a = +m[1]; if (m[2]) z = Math.min(z, +m[2]); } else a = Math.max(0, st.size - +m[2]); if (a > z) return { status: 416, headers: Object.assign(h, { 'Content-Range': 'bytes */' + st.size }), stream: null }; status = 206; h['Content-Range'] = 'bytes ' + a + '-' + z + '/' + st.size; }
    h['Content-Length'] = String(Math.max(0, z - a + 1)); return { status, headers: h, stream: st.size ? fs.createReadStream(f, { start: a, end: z }) : null };
  }
  return { scan, set, off, save, open, get root() { return root; } };
};
