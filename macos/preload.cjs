// Fait croire à l'interface qu'elle tourne sur une plateforme Capacitor nommée « macos ».
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.executeInMainWorld({
  func: (methods, call, listen) => {
    const heard = new Map()
    let last = 0
    listen((plugin, event, data) => {
      for (const l of [...heard.values()]) if (l.plugin === plugin && l.event === event) l.f(data)
    })
    const listeners = ['addListener', 'removeListener'].map((name) => ({ name, rtype: 'callback' }))
    window.CapacitorCustomPlatform = { name: 'macos', plugins: {} }
    window.Capacitor = {
      PluginHeaders: Object.entries(methods).map(([name, list]) => ({ name, methods: [...list.map((m) => ({ name: m, rtype: 'promise' })), ...listeners] })),
      nativePromise: async (plugin, method, options) => {
        const r = await call(plugin, method, options)
        if (r.error === undefined) return r.value
        throw Object.assign(new Error(r.error), { code: r.code })
      },
      nativeCallback: (plugin, method, options, f) => {
        if (method === 'removeListener') return void heard.delete(options.callbackId)
        const id = String(++last)
        heard.set(id, { plugin, event: options.eventName, f })
        return id
      },
    }
  },
  args: [
    ipcRenderer.sendSync('ecrin-methods'),
    (plugin, method, options) => ipcRenderer.invoke('ecrin-call', plugin, method, options),
    (f) => void ipcRenderer.on('ecrin-event', (e, plugin, event, data) => f(plugin, event, data)),
  ],
})
