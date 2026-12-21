const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mini', {
  zh: process.argv.includes('--vivi-language=zh'),
  dark: process.argv.includes('--vivi-theme=dark'),
  onLocale: callback => ipcRenderer.on('vivi:locale', (_, locale) => callback(locale.startsWith('zh'))),
  request: (action, data) => ipcRenderer.invoke('vivi:mini', action, data),
});
