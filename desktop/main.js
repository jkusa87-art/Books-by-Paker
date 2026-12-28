const { app, BrowserWindow, ipcMain, Menu, shell, dialog, session, protocol, WebContentsView } = require('electron');
require('./starsze.js'); // Electron 22 w wydaniu dla starszych Windows
require('./menu-pol.js'); // Wklej pod prawym przyciskiem
const path = require('path');
const saveDir = require('./paker-folder')('Książki', 'Books'); // Pulpit/Paker/<nazwa>, do zmiany w ustawieniach
const fs = require('fs');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const { Readable } = require('stream');
const createFolder = require('./folder.js');
const createServices = require('./serwisy.js');
const M = require(path.join(__dirname, 'app', 'media.js'));
protocol.registerSchemesAsPrivileged([{ scheme: 'ksiazka', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

const APP_URL = pathToFileURL(path.join(__dirname, 'app', 'index.html')).href;
let win = null;
const trusted = e => win && !win.isDestroyed() && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame && e.senderFrame.url === APP_URL;
const trustedWC = wc => win && !win.isDestroyed() && wc === win.webContents && wc.getURL() === APP_URL;

/* Pliki wybrane przez użytkownika w oknach dialogowych dostają krótkotrwały żeton; zapis „w to samo miejsce”
   jest możliwy wyłącznie dla żetonów, które wydał program (strona nigdy nie podaje ścieżki). */
const tokens = new Map();
function grant(p) { const t = crypto.randomBytes(12).toString('hex'); tokens.set(t, p); if (tokens.size > 200) tokens.delete(tokens.keys().next().value); return t; }
const BAD_EXT = /\.(exe|bat|cmd|com|msi|scr|ps1|vbs|lnk|dll|reg|jar|pif|hta|cpl)$/i;
const okName = n => typeof n === 'string' && n.length > 0 && n.length <= 100 && !/[\\/:*?"<>|\u0000-\u001f]/.test(n) && !/^[. ]|[. ]$/.test(n) && /\.[A-Za-z0-9]{1,8}$/.test(n) && !BAD_EXT.test(n);
function decodeB64(data, max) {
  if (typeof data !== 'string' || data.length > max * 1.4 + 8) return null;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data)) return null;
  const bytes = Buffer.from(data, 'base64');
  return bytes.length <= max ? bytes : null;
}
const MAX_SAVE = 64 * 1024 * 1024;

/* tytuł okna w języku systemu (14 języków, inaczej angielski) – strona i tak ustawia go po wybraniu języka */
function appTitle() {
  try { const I = require(path.join(__dirname, 'app', 'i18n.js')); return I.APP_NAMES[I.pick('', [app.getLocale()])]; }
  catch { return 'Books by Paker'; }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180, height: 780, minWidth: 700, minHeight: 520, backgroundColor: '#0f1420',
    title: appTitle(), icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { try { const u = new URL(url); if (['http:', 'https:'].includes(u.protocol) && u.hostname && !u.username && !u.password) shell.openExternal(u.href).catch(() => {}); } catch (e) { /* zły adres */ } return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (url !== APP_URL) e.preventDefault(); });
}

Menu.setApplicationMenu(null);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

  /* open({ filters:[{name,extensions}], multi, maxMB }) -> [{ name, token, data }] */
  ipcMain.handle('open', async (e, o) => {
    if (!trusted(e)) return [];
    o = o && typeof o === 'object' ? o : {};
    const filters = (Array.isArray(o.filters) ? o.filters : []).slice(0, 8).map(f => ({ name: String(f && f.name || '').slice(0, 60), extensions: (Array.isArray(f && f.extensions) ? f.extensions : []).filter(x => typeof x === 'string' && /^[A-Za-z0-9*]{1,10}$/.test(x)).slice(0, 40) })).filter(f => f.extensions.length);
    const max = Math.min(Math.max(+o.maxMB || 20, 1), 400) * 1024 * 1024;
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'].concat(o.multi ? ['multiSelections'] : []), filters });
    if (r.canceled) return [];
    const out = [];
    for (const p of r.filePaths.slice(0, 50)) {
      try {
        const st = await fs.promises.stat(p);
        if (!st.isFile() || st.size > max) { out.push({ name: path.basename(p), tooBig: true }); continue; }
        out.push({ name: path.basename(p), token: grant(p), data: (await fs.promises.readFile(p)).toString('base64') });
      } catch (err) { out.push({ name: path.basename(p), error: true }); }
    }
    return out;
  });

  ipcMain.handle('saveAs', async (e, name, data) => {
    if (!trusted(e) || !okName(name)) return null;
    const bytes = decodeB64(data, MAX_SAVE); if (!bytes) return null;
    const ext = path.extname(name).slice(1);
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(saveDir(), name), filters: [{ name: ext.toUpperCase(), extensions: [ext] }, { name: '*', extensions: ['*'] }] });
    if (r.canceled || !r.filePath || BAD_EXT.test(r.filePath)) return null;
    await fs.promises.writeFile(r.filePath, bytes);
    return { token: grant(r.filePath), name: path.basename(r.filePath) };
  });

  ipcMain.handle('write', async (e, token, data) => {
    if (!trusted(e) || typeof token !== 'string' || !tokens.has(token)) return null;
    const bytes = decodeB64(data, MAX_SAVE); if (!bytes) return null;
    const p = tokens.get(token);
    await fs.promises.writeFile(p, bytes);
    return { name: path.basename(p) };
  });

  /* folder z książkami */
  let folder = null, services = null;
  const getFolder = () => folder || (folder = createFolder({ fs, path, crypto, stateFile: path.join(app.getPath('userData'), 'folder.json'), accept: (n) => M.isBook(n) || M.isAudio(n) }));
  ipcMain.handle('libPick', async (e) => { if (!trusted(e)) return null; const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], defaultPath: getFolder().root || app.getPath('documents') }); return r.canceled || !r.filePaths[0] ? null : getFolder().set(r.filePaths[0]); });
  ipcMain.handle('libScan', (e) => (trusted(e) ? getFolder().scan() : null));
  ipcMain.handle('libSave', (e, id, x) => (trusted(e) ? getFolder().save(id, x) : false));
  ipcMain.handle('libOff', (e) => (trusted(e) ? getFolder().off() : false));
  /* strony z książkami wewnątrz programu; pobrany plik trafia do biblioteki */
  const inbox = () => path.join(app.getPath('temp'), 'paker-ksiazki');
  const getServices = () => services || (services = createServices({ win, WebContentsView, session, shell, fs, path, getDir: inbox,
    core: { parseUrl: (u) => { try { const x = new URL(u); return ['http:', 'https:'].includes(x.protocol) && x.hostname ? x : null; } catch (err) { return null; } }, safeName: (n, d) => (String(n || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/^[. ]+|[. ]+$/g, '').slice(-140) || d), uniqueName: (n, taken) => { if (!taken(n)) return n; const m = /^(.*?)(\.[^.]*)?$/.exec(n); let i = 1; while (taken(m[1] + ' (' + i + ')' + (m[2] || ''))) i++; return m[1] + ' (' + i + ')' + (m[2] || ''); } },
    onDone: async (d) => {
      try {
        const st = await fs.promises.stat(d.path);
        if ((M.isBook(d.name) || M.isAudio(d.name)) && st.size <= 300 * 1048576 && win && !win.isDestroyed()) { win.webContents.send('svcBook', { name: d.name, data: (await fs.promises.readFile(d.path)).toString('base64') }); await fs.promises.rm(d.path, { force: true }); }
        else { const to = path.join(saveDir(), d.name); await fs.promises.copyFile(d.path, to, fs.constants.COPYFILE_EXCL).catch(() => {}); shell.showItemInFolder(to); } // np. ZIP z nagraniami: zostaje w folderze zapisu
      } catch (err) { /* plik już zabrany */ }
    }, onState: (s) => { if (win && !win.isDestroyed()) win.webContents.send('svcState', s); } }));
  ipcMain.handle('svcOpen', (e, u) => (trusted(e) && typeof u === 'string' ? getServices().open(u) : false));
  ipcMain.on('svcPlace', (e, b) => { if (trusted(e) && services) services.place(b); });
  ipcMain.handle('svcNav', (e, a) => (trusted(e) && services ? services.nav(a) : false));

  app.whenReady().then(() => {
    protocol.handle('ksiazka', (rq) => { const o = getFolder().open(new URL(rq.url).pathname.slice(1), rq.headers.get('range')); return o ? new Response(o.stream ? Readable.toWeb(o.stream) : null, { status: o.status, headers: o.headers }) : new Response('', { status: 404 }); });
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => { cb(false) });
    session.defaultSession.setPermissionCheckHandler((wc, permission, origin, details) => { return false; });
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
