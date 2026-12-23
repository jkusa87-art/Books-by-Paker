const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('paker', {
  open: (o) => ipcRenderer.invoke('open', o),
  saveAs: (name, data) => ipcRenderer.invoke('saveAs', name, data),
  write: (token, data) => ipcRenderer.invoke('write', token, data),
  libPick: () => ipcRenderer.invoke('libPick'),
  libScan: () => ipcRenderer.invoke('libScan'),
  libSave: (id, e) => ipcRenderer.invoke('libSave', id, e),
  libOff: () => ipcRenderer.invoke('libOff'),
  svcOpen: (u) => ipcRenderer.invoke('svcOpen', u),
  svcPlace: (b) => ipcRenderer.send('svcPlace', b),
  svcNav: (a) => ipcRenderer.invoke('svcNav', a),
  onSvc: (cb) => { ipcRenderer.on('svcState', (e, s) => cb(s)); },
  onBook: (cb) => { ipcRenderer.on('svcBook', (e, b) => cb(b)); },

});
contextBridge.exposeInMainWorld('pakerFolder', (a) => ipcRenderer.invoke('paker-folder', a));
