const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('viviIM', {
  chinese: process.argv.includes('--vivi-language=zh'),
  request: (command, data) => ipcRenderer.invoke('vivi:im', command, data),
});
