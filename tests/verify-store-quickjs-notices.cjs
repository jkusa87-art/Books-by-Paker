const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const a=fs.readFileSync('msix-unpacked/resources/app.asar');
const h=a.readUInt32LE(4),j=a.readUInt32LE(12);
const root=JSON.parse(a.subarray(16,16+j).toString('utf8'));
const items=root.files.app.files.pdfjs.files.wasm.files;
function payload(name){const x=items[name];assert(x && !x.unpacked, name+' is missing from package'); const start=8+h+Number(x.offset);return a.subarray(start,start+x.size);}
for(const name of ['LICENSE_QUICKJS','LICENSE_PDFJS_QUICKJS','QUICKJS-SOURCE.txt']){
  assert.deepEqual(payload(name),fs.readFileSync('shared/pdfjs/wasm/'+name),name+' differs from source');
}
const wasm=payload('quickjs-eval.wasm');
assert.equal(crypto.createHash('sha256').update(wasm).digest('hex'),'7a40e1732934f0f78de3166e1d7a0d2b85f172862f7ace69a02d250426cb14bb','QuickJS WASM is not the inspected original');
const glue=Buffer.from(payload('quickjs-eval.js').toString('utf8').replace(/\r\n/g,'\n'));
assert.equal(crypto.createHash('sha1').update('blob '+glue.length+'\0').update(glue).digest('hex'),'ab9ae8b5b187d075f5d5d2c4a7c5163fef797a4b','QuickJS glue differs from upstream PDF.js v5.7.284');
console.log('PASS: exact QuickJS binary and original licence text in MSIX ASAR.');
