// Installe l'adaptation du site avant que sa page ne s'affiche. La page n'a aucun accès à l'appli.
const { ipcRenderer, webFrame } = require('electron')
const code = ipcRenderer.sendSync('ecrin-site')
if (code) void webFrame.executeJavaScript(code)
