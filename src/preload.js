const { contextBridge, ipcRenderer } = require('electron');

const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('clods', {
  state: () => call('state'),
  open: (id) => call('open', id),
  login: (id) => call('login', id),
  cancelLogin: () => call('cancel-login'),
  add: (p) => call('add', p),
  update: (p) => call('update', p),
  remove: (p) => call('remove', p),
  shortcut: (id) => call('shortcut', id),
  confirmDelete: (name) => call('confirm-delete', name),
  openFolder: (id) => call('open-folder', id),
  openLog: () => call('open-log'),
  colors: () => call('colors'),
  onStateChanged: (fn) => ipcRenderer.on('state-changed', fn),
});
