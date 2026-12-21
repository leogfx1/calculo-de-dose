const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  run: (action, data) => ipcRenderer.invoke('run', action, data),
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  preview: form => ipcRenderer.sendSync('preview', form),
  confirm: message => ipcRenderer.sendSync('confirm', message),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  downloadUpdate: () => ipcRenderer.invoke('updates:download'),
  installUpdate: () => ipcRenderer.invoke('updates:install'),
  onUpdateProgress: callback => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('updates:progress', listener);
    return () => ipcRenderer.removeListener('updates:progress', listener);
  },
});
