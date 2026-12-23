// Kopiuje wspólne pliki (../shared) do app/, żeby trafiły do paczki.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'shared'), dst = path.join(__dirname, 'app');
fs.mkdirSync(dst, { recursive: true });
for (const f of ["app.js", "core.js", "media.js", "i18n.js", "index.html", "paker-ads.js", "paker-theme.js", "register-sw.js", "style.css", "icon.png"]) fs.copyFileSync(path.join(src, f), path.join(dst, f));
fs.cpSync(path.join(src, 'pdfjs'), path.join(dst, 'pdfjs'), { recursive: true });
console.log('Zsynchronizowano pliki wspólne.');
