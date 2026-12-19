const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  run: (action, data) => ipcRenderer.invoke('run', action, data),
  preview: form => ipcRenderer.sendSync('preview', form),
  confirm: message => ipcRenderer.sendSync('confirm', message),
});
