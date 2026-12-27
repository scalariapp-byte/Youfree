const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('barre', {
  clic: (what) => ipcRenderer.send('barre-clic', what),
  suivre: (f) => void ipcRenderer.on('barre', (e, o) => f(o)),
})
