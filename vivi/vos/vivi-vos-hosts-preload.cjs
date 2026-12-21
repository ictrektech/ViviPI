const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('viviVos', {
  chinese: process.argv.includes('--vivi-language=zh'),
  onLocale: callback => ipcRenderer.on('vivi:locale', (_, locale) => callback(locale.startsWith('zh'))),
  request: (command, data) => ipcRenderer.invoke('vivi:vos-hosts', command, data),
});
