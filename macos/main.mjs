// Youfree pour macOS : l'interface est la même que sur Android (dossier dist), ce programme remplace la partie native.
// L'interface parle à « Capacitor » comme sur le téléphone ; ici ce sont les modules ci-dessous qui répondent.
import { app, BrowserWindow, ipcMain, Menu, net, Notification, powerSaveBlocker, protocol, screen, session, shell, ShareMenu, clipboard, dialog } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { conf, HERE, HIDDEN, save, WEB, start as startConfig } from './commun.mjs'
import * as http from './http.mjs'
import * as fichiers from './fichiers.mjs'
import * as comptes from './comptes.mjs'
import * as reseaux from './reseaux.mjs'
import * as maj from './maj.mjs'
import * as tele from './tele.mjs'

const APP = 'ecrin://app'
const PAGE = `${APP}/index.html`
let win = null
let quitting = false
let launchUrl = ''

// Nom technique gardé : macOS chiffre les connexions (YouTube, TikTok) avec lui, le changer déconnecterait tout.
app.setName('Écrin')
app.setAboutPanelOptions({ applicationName: 'Youfree' })
// Les sites refusent un navigateur inconnu : même moteur, même version, sans le mot « Electron ».
app.userAgentFallback = comptes.UA
// La musique s'enchaîne sans que l'on touche à la fenêtre.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
protocol.registerSchemesAsPrivileged([{ scheme: 'ecrin', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }])

const emit = (plugin, event, data) => win?.webContents.send('ecrin-event', plugin, event, data)
const show = () => {
  if (!win || HIDDEN) return
  if (win.isMinimized()) win.restore()
  win.show()
}

// ---------- Ce que l'interface peut demander
let blocker = -1
const awake = (on) => {
  // Le Mac ne met pas l'appli en sommeil pendant l'écoute.
  if (on && blocker < 0) blocker = powerSaveBlocker.start('prevent-app-suspension')
  else if (!on && blocker >= 0) {
    powerSaveBlocker.stop(blocker)
    blocker = -1
  }
}
const nothing = () => {}
const notes = new Set()

const plugins = {
  CapacitorHttp: { request: http.request },
  App: {
    minimizeApp: nothing,
    getLaunchUrl: () => ({ url: launchUrl }),
  },
  BackgroundPlayback: {
    update: (o) => awake(!!o.playing),
    stop: () => awake(false),
    // Fermer la fenêtre la cache seulement : la musique n'est jamais coupée, il n'y a rien à reprendre.
    takeOver: () => ({ state: '' }),
    battery: () => ({ free: true }),
    askBattery: nothing,
  },
  Device: {
    updateWidget: nothing,
    setImmersive: nothing,
    setOrientation: nothing,
    filesInfo: fichiers.info,
    deleteFiles: fichiers.deleteAll,
    async uninstall() {
      const bundle = app.isPackaged && process.platform === 'darwin' ? path.resolve(app.getPath('exe'), '../../..') : app.getAppPath()
      shell.showItemInFolder(bundle)
      await dialog.showMessageBox(win, { type: 'info', message: 'Désinstaller Youfree', detail: 'Quitte Youfree (⌘Q), puis glisse son icône, montrée dans le Finder, vers la corbeille.', buttons: ['OK'] })
    },
  },
  LocalNotifications: {
    requestPermissions: () => ({ display: Notification.isSupported() ? 'granted' : 'denied' }),
    checkPermissions: () => ({ display: Notification.isSupported() ? 'granted' : 'denied' }),
    schedule({ notifications = [] }) {
      for (const n of notifications) {
        const x = new Notification({ title: String(n.title ?? ''), body: String(n.body ?? '') })
        // Gardée en mémoire, sinon le clic est perdu.
        notes.add(x)
        x.on('close', () => notes.delete(x))
        x.on('click', () => {
          notes.delete(x)
          show()
          emit('LocalNotifications', 'localNotificationActionPerformed', { actionId: 'tap', notification: n })
        })
        x.show()
      }
      return { notifications: notifications.map((n) => ({ id: n.id })) }
    },
  },
  Share: {
    share({ title, text, url }) {
      if (process.platform === 'darwin') new ShareMenu(url ? { urls: [url] } : { texts: [text ?? title ?? ''] }).popup({ window: win })
      else clipboard.writeText(url ?? text ?? '')
      return {}
    },
  },
  // Le menu Partager de macOS remplace la liste des applis d'Android.
  ShareTargets: { list: () => ({ apps: [] }) },
  YoutmusicDownloader: {
    download: (o) => fichiers.download(o, (p) => emit('YoutmusicDownloader', 'progress', p)),
    cancel: fichiers.cancel,
    saveText: fichiers.saveText,
    saveTextAs: (o) => fichiers.saveTextAs(o, win),
    pickFolder: () => fichiers.pickFolder(win),
    saveAudio: fichiers.saveAudio,
    missingAudio: fichiers.missingAudio,
    deleteAudio: fichiers.deleteAudio,
  },
  WebLogin: {
    login: () => comptes.login(win),
    logout: comptes.logoutYoutube,
    cookies: comptes.cookies,
    request: comptes.request,
    page: comptes.page,
    site: (o) => comptes.site(o, win),
    spotify: (o) => comptes.spotify(o, win),
    async logoutTiktok() {
      reseaux.drop('tiktok')
      await comptes.forget('tiktok.com')
    },
    async use({ id }) {
      reseaux.destroy()
      await comptes.use(id)
    },
    remove: ({ id }) => comptes.remove(id),
  },
  Tele: tele.plugin((s) => emit('Tele', 'state', s), (on) => win?.webContents.setAudioMuted(on)),
  Maj: { install: () => maj.update((p) => emit('Maj', 'progress', p)) },
  Social: reseaux.plugin(() => win, (net) => emit('Social', 'fail', { net })),
}

const mine = (url) => typeof url === 'string' && url.startsWith(APP + '/')
ipcMain.on('ecrin-methods', (e) => {
  e.returnValue = mine(e.senderFrame?.url) ? Object.fromEntries(Object.entries(plugins).map(([k, v]) => [k, Object.keys(v)])) : {}
})
ipcMain.handle('ecrin-call', async (e, plugin, method, options) => {
  // Seule l'interface de Youfree est écoutée, jamais une page affichée à l'intérieur.
  if (!mine(e.senderFrame?.url)) return { error: 'Refusé' }
  const f = Object.hasOwn(plugins, plugin) && Object.hasOwn(plugins[plugin], method) ? plugins[plugin][method] : null
  if (!f) return { error: `${plugin}.${method} n’existe pas sur Mac`, code: 'UNIMPLEMENTED' }
  try {
    return { value: await f(options ?? {}) }
  } catch (err) {
    return { error: err?.message || String(err), code: err?.code }
  }
})

// ---------- Fenêtre
const outside = (url) => {
  if (/^https:\/\//.test(url)) void shell.openExternal(url)
}

function prepareSession(s) {
  s.protocol.handle('ecrin', (req) => {
    const u = new URL(req.url)
    const file = path.join(WEB, path.normalize(decodeURIComponent(u.pathname)))
    if (u.host !== 'app' || !file.startsWith(WEB + path.sep)) return new Response('', { status: 404 })
    return net.fetch(pathToFileURL(file).toString()).catch(() => new Response('', { status: 404 }))
  })
  // Le lecteur intégré de YouTube refuse une page sans adresse d'origine (erreur 153).
  s.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/*'] }, (d, done) => {
    const h = d.requestHeaders
    if (d.resourceType === 'subFrame') h.Referer = 'https://localhost/'
    done({ requestHeaders: h })
  })
  const ok = new Set(['fullscreen', 'clipboard-sanitized-write', 'notifications', 'persistent-storage'])
  s.setPermissionRequestHandler((wc, p, done) => done(ok.has(p)))
  s.setPermissionCheckHandler((wc, p) => ok.has(p))
}

/** Taille et place de la dernière fois, si elles tiennent encore sur un écran ; sinon une bonne part de l'écran. */
function frame() {
  const w = conf.window
  if (w) {
    const a = screen.getDisplayMatching(w).workArea
    if (w.width <= a.width && w.height <= a.height && w.x >= a.x - 40 && w.y >= a.y && w.x + w.width <= a.x + a.width + 40 && w.y + w.height <= a.y + a.height + 40) return { ...w }
  }
  const a = screen.getPrimaryDisplay().workAreaSize
  return { width: Math.min(1440, Math.round(a.width * 0.88)), height: Math.min(960, Math.round(a.height * 0.9)) }
}
let sizing
const noteFrame = () => {
  clearTimeout(sizing)
  sizing = setTimeout(() => {
    if (!win || win.isDestroyed() || win.isFullScreen() || win.isMinimized()) return
    conf.window = win.getNormalBounds()
    save()
  }, 500)
}

function createWindow() {
  win = new BrowserWindow({
    ...frame(),
    minWidth: 420,
    minHeight: 560,
    show: false,
    title: 'Youfree',
    backgroundColor: '#1e1e1e',
    webPreferences: {
      partition: 'persist:ecrin',
      preload: path.join(HERE, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      // La musique ne ralentit pas quand la fenêtre est cachée.
      backgroundThrottling: false,
    },
  })
  const wc = win.webContents
  win.once('ready-to-show', show)
  win.on('page-title-updated', (e) => e.preventDefault())
  // Bouton rouge : la fenêtre se cache et la musique continue, comme dans Musique. ⌘Q quitte.
  win.on('close', (e) => {
    if (quitting || process.platform !== 'darwin') return
    e.preventDefault()
    if (win.isFullScreen()) {
      win.once('leave-full-screen', () => win.hide())
      win.setFullScreen(false)
    } else win.hide()
  })
  win.on('resize', noteFrame)
  win.on('move', noteFrame)
  win.on('closed', () => (win = null))
  win.on('swipe', (e, dir) => dir === 'left' && back())
  wc.setWindowOpenHandler(({ url }) => (outside(url), { action: 'deny' }))
  wc.on('will-navigate', (e) => {
    if (mine(e.url)) return
    e.preventDefault()
    outside(e.url)
  })
  // Page rechargée : plus personne n'annonce la lecture en cours.
  wc.on('did-start-loading', () => {
    awake(false)
    if (wc.isLoadingMainFrame()) tele.stop()
  })
  wc.on('render-process-gone', (e, d) => d.reason !== 'clean-exit' && !quitting && wc.reload())
  wc.on('context-menu', (e, p) => {
    if (!p.isEditable && !p.selectionText) return
    Menu.buildFromTemplate([
      { role: 'cut', label: 'Couper', visible: p.isEditable },
      { role: 'copy', label: 'Copier' },
      { role: 'paste', label: 'Coller', visible: p.isEditable },
    ]).popup({ window: win })
  })
  void win.loadURL(PAGE)
}

/** Lien copié dans WhatsApp, Messages… : l'appli l'ouvre si c'est un réseau connu, sinon elle le dit. */
const pasteLink = () => {
  const t = clipboard.readText().match(/https?:\/\/[^\s<>"]+/)?.[0]
  show()
  emit('App', 'appUrlOpen', { url: t ?? 'https://aucun.lien/' })
}
const back = () => emit('App', 'backButton', { canGoBack: true })
const go = (hash) => (show(), win?.webContents.executeJavaScript(`location.hash=${JSON.stringify(hash)}`))
const play = (action) => () => emit('BackgroundPlayback', 'action', { action })

function menus() {
  const music = [
    { label: 'Lecture / Pause', accelerator: 'CmdOrCtrl+P', click: play('toggle') },
    { label: 'Titre suivant', accelerator: 'CmdOrCtrl+Right', click: play('next') },
    { label: 'Titre précédent', accelerator: 'CmdOrCtrl+Left', click: play('prev') },
  ]
  const tv = [{ type: 'separator' }, { label: 'Regarder sur la télé…', accelerator: 'CmdOrCtrl+T', click: () => (show(), win?.webContents.executeJavaScript("window.dispatchEvent(new Event('youfree:tv'))")) }]
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'Youfree',
        submenu: [
          { role: 'about', label: 'À propos d’Youfree' },
          { type: 'separator' },
          { label: 'Réglages…', accelerator: 'CmdOrCtrl+,', click: () => go('#/settings') },
          { type: 'separator' },
          { role: 'hide', label: 'Masquer Youfree' },
          { role: 'hideOthers', label: 'Masquer les autres' },
          { role: 'unhide', label: 'Tout afficher' },
          { type: 'separator' },
          { role: 'quit', label: 'Quitter Youfree' },
        ],
      },
      {
        label: 'Édition',
        submenu: [
          { role: 'undo', label: 'Annuler' },
          { role: 'redo', label: 'Rétablir' },
          { type: 'separator' },
          { role: 'cut', label: 'Couper' },
          { role: 'copy', label: 'Copier' },
          { role: 'paste', label: 'Coller' },
          { role: 'selectAll', label: 'Tout sélectionner' },
        ],
      },
      {
        label: 'Aller',
        submenu: [
          { label: 'Retour', accelerator: 'CmdOrCtrl+[', click: back },
          { label: 'Ouvrir le lien copié', accelerator: 'CmdOrCtrl+O', click: pasteLink },
          { type: 'separator' },
          { label: 'Accueil', accelerator: 'CmdOrCtrl+1', click: () => go('#/') },
          { label: 'Shorts', accelerator: 'CmdOrCtrl+2', click: () => go('#/shorts') },
          { label: 'Abonnements', accelerator: 'CmdOrCtrl+3', click: () => go('#/subscriptions') },
          { label: 'Musique', accelerator: 'CmdOrCtrl+4', click: () => go('#/music') },
          { label: 'Bibliothèque', accelerator: 'CmdOrCtrl+5', click: () => go('#/library') },
        ],
      },
      { label: 'Lecture', submenu: [...music, ...tv] },
      {
        label: 'Présentation',
        submenu: [
          { label: 'Recharger', accelerator: 'CmdOrCtrl+R', click: () => win?.webContents.reload() },
          { type: 'separator' },
          { role: 'resetZoom', label: 'Taille réelle' },
          { role: 'zoomIn', label: 'Agrandir', accelerator: 'CmdOrCtrl+Plus' },
          { role: 'zoomOut', label: 'Réduire' },
          { type: 'separator' },
          { role: 'togglefullscreen', label: 'Plein écran' },
        ],
      },
      {
        role: 'windowMenu',
        label: 'Fenêtre',
        submenu: [
          { role: 'minimize', label: 'Placer dans le Dock' },
          { role: 'close', label: 'Fermer' },
          { type: 'separator' },
          { label: 'Youfree', accelerator: 'CmdOrCtrl+0', click: show },
        ],
      },
    ]),
  )
  app.dock?.setMenu(Menu.buildFromTemplate(music.map(({ label, click }) => ({ label, click }))))
}

// ---------- Vie de l'appli
const openLink = (url) => {
  if (!/^(youtmusic|https?):\/\//.test(url ?? '')) return
  launchUrl = url
  if (win) {
    show()
    emit('App', 'appUrlOpen', { url })
  }
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', (e, argv) => (show(), openLink(argv.find((a) => /^(youtmusic|https?):\/\//.test(a)))))
  app.on('open-url', (e, url) => (e.preventDefault(), openLink(url)))
  app.on('before-quit', () => ((quitting = true), tele.stop()))
  app.on('window-all-closed', () => app.quit())
  app.on('activate', () => (win ? show() : createWindow()))
  void app.whenReady().then(() => {
    startConfig()
    prepareSession(session.fromPartition('persist:ecrin'))
    menus()
    createWindow()
  })
}
