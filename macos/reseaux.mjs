// TikTok, Instagram et Facebook dans la fenêtre d'Écrin, sous sa barre. Chaque site garde sa page quand on passe à un autre.
import { ipcMain, WebContentsView } from 'electron'
import path from 'node:path'
import { HERE, raw } from './commun.mjs'
import { forget, guard, jar, logged, UA } from './comptes.mjs'

// Réseaux adaptés à l'appli, puis ceux affichés tels quels, sur toute la largeur.
const ADAPTED = { tiktok: ['www.tiktok.com'], instagram: ['www.instagram.com'], facebook: ['m.facebook.com', 'www.facebook.com'] }
const PLAIN = {
  x: ['x.com', 'twitter.com'],
  threads: ['www.threads.com', 'threads.net'],
  snapchat: ['www.snapchat.com', 'accounts.snapchat.com'],
  reddit: ['www.reddit.com'],
  pinterest: ['www.pinterest.com'],
  linkedin: ['www.linkedin.com'],
  twitch: ['www.twitch.tv'],
  discord: ['discord.com'],
  whatsapp: ['web.whatsapp.com'],
}
const HOSTS = { ...ADAPTED, ...PLAIN }
const plain = (n) => Object.hasOwn(PLAIN, n)
const HOME = { tiktok: 'https://www.tiktok.com/', instagram: 'https://www.instagram.com/', facebook: 'https://m.facebook.com/' }
// Les adaptations du site sont faites pour un écran de téléphone : on lui donne cette largeur, au milieu de la fenêtre.
const WIDTH = 520
const MOBILE = UA.replace(/\(.*?\)/, '(Linux; Android 14; Pixel 8)').replace(' Safari', ' Mobile Safari')

const sites = new Map()
let win = null
let current = ''
let shown = false
let dark = true
let script = ''

const isNet = (n) => typeof n === 'string' && Object.hasOwn(HOSTS, n)
function known(n, url) {
  try {
    const u = new URL(url)
    return isNet(n) && u.protocol === 'https:' && !u.username && !u.password && HOSTS[n].includes(u.host)
  } catch {
    return false
  }
}
const need = (n, url) => {
  if (!known(n, url)) throw new Error('Adresse refusée')
}
const js = (wc, code) => wc.executeJavaScript(code, true).catch(() => null)
const isLogged = (n) => logged(HOME[n], n === 'facebook' ? 'c_user' : 'sessionid')

// Avant tout le reste de la page, à chaque page du site (voir reseaux-preload.cjs).
ipcMain.on('ecrin-site', (e) => {
  let code = ''
  for (const [n, s] of sites) if (!plain(n) && s.view.webContents === e.sender && new RegExp(`(^|\\.)${n}\\.com$`).test(new URL(e.senderFrame?.url || 'about:blank').hostname)) code = `window.__ecrinConf=${s.conf};${script}`
  e.returnValue = code
})

export function drop(n) {
  const s = sites.get(n)
  if (!s) return
  sites.delete(n)
  if (win && !win.isDestroyed()) win.contentView.removeChildView(s.view)
  if (!s.view.webContents.isDestroyed()) s.view.webContents.close()
}
export function destroy() {
  for (const n of [...sites.keys()]) drop(n)
  current = ''
  shown = false
}
const quiet = (s) => {
  s.view.setVisible(false)
  s.view.webContents.setAudioMuted(true)
  void js(s.view.webContents, 'window.__ecrinQuiet&&window.__ecrinQuiet()')
}

/** Le site apprend s'il doit s'afficher en sombre, sans changer le thème du reste de l'appli. */
function theme(wc) {
  try {
    if (!wc.debugger.isAttached()) wc.debugger.attach()
    void wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] }).catch(() => {})
  } catch {
    /* le site garde le thème du Mac */
  }
}

function make(n, conf, fail) {
  const old = sites.get(n)
  if (old) return old
  script ||= raw('social.js')
  const view = new WebContentsView({ webPreferences: { session: jar(), sandbox: true, contextIsolation: true, preload: path.join(HERE, 'reseaux-preload.cjs') } })
  const s = { view, conf: JSON.stringify(conf ?? {}), loaded: false }
  sites.set(n, s)
  const wc = view.webContents
  // TikTok : sa version ordinateur est complète ; la mobile renvoie vers son appli.
  wc.setUserAgent(n === 'tiktok' || plain(n) ? UA : MOBILE)
  view.setBackgroundColor(dark ? '#111113' : '#ffffff')
  guard(wc)
  theme(wc)
  const broken = () => {
    if (sites.get(n) !== s) return
    drop(n)
    fail(n)
  }
  // -3 : page remplacée par une autre, ce n'est pas une panne.
  wc.on('did-fail-load', (e, code, why, url, main) => main && code !== -3 && setImmediate(broken))
  wc.on('render-process-gone', () => setImmediate(broken))
  view.setVisible(false)
  win.contentView.addChildView(view)
  return s
}
function place({ x = 0, y = 0, w = 0, h = 0, vw = 0 }) {
  if (!(vw > 0) || !win) return
  const k = win.getContentSize()[0] / vw
  for (const [n, s] of sites) {
    const width = plain(n) ? w * k : Math.min(w * k, WIDTH)
    s.view.setBounds({ x: Math.round(x * k + (w * k - width) / 2), y: Math.round(y * k), width: Math.round(width), height: Math.round(h * k) })
  }
}
function config(n, conf) {
  const s = sites.get(n)
  if (!s) return
  s.conf = JSON.stringify(conf ?? {})
  void js(s.view.webContents, `window.__ecrinSet&&window.__ecrinSet(${s.conf})`)
}
const pageOf = (n) => {
  const s = sites.get(n)
  if (!s) throw new Error('Page fermée')
  return s.view.webContents
}
const load = (s, url) => {
  s.loaded = true
  void s.view.webContents.loadURL(url).catch(() => {})
}
/** Part de l'écran très claire, de 0 à 100 ; -1 si on ne peut pas la mesurer. L'image n'est pas gardée. */
async function light(wc) {
  try {
    const b = (await wc.capturePage()).resize({ width: 40, height: 72 }).toBitmap()
    let hit = 0
    for (let i = 0; i < b.length; i += 4) if (b[i] > 225 && b[i + 1] > 225 && b[i + 2] > 225 && b[i + 3] > 200) hit++
    return b.length ? Math.floor((hit * 400) / b.length) : -1
  } catch {
    return -1
  }
}

export const plugin = (getWin, fail) => {
  const frame = (night) => {
    const w = getWin()
    if (w !== win || !!night !== dark) destroy()
    win = w
    dark = !!night
  }
  return {
    show(o) {
      need(o.net, o.url)
      frame(o.dark)
      const s = make(o.net, o.conf, fail)
      config(o.net, o.conf)
      place(o)
      for (const [n, x] of sites) if (n !== o.net) quiet(x)
      current = o.net
      shown = true
      s.view.setVisible(true)
      s.view.webContents.setAudioMuted(false)
      void js(s.view.webContents, 'window.__ecrinWake&&window.__ecrinWake()')
      if (o.open || !s.loaded) load(s, o.url)
    },
    /** Page préparée sans être montrée. Seulement pour un compte connecté. */
    async preload(o) {
      if (sites.size || plain(o.net) || !known(o.net, o.url) || !(await isLogged(o.net)) || sites.size) return
      frame(o.dark)
      const s = make(o.net, o.conf, fail)
      place(o)
      s.view.webContents.setAudioMuted(true)
      load(s, o.url)
      setTimeout(() => sites.get(o.net) === s && !(shown && current === o.net) && quiet(s), 20000)
    },
    bounds: place,
    config: (o) => config(o.net, o.conf),
    hide() {
      shown = false
      for (const s of sites.values()) quiet(s)
    },
    async go({ net: n, url, what = '' }) {
      need(n, url)
      if (!/^[a-z]{0,20}$/.test(what)) throw new Error('Adresse refusée')
      const s = sites.get(n)
      if (s && !(what && (await js(s.view.webContents, `!!(window.__ecrinGo&&window.__ecrinGo('${what}'))`)))) load(s, url)
    },
    back({ net: n }) {
      const h = sites.get(n)?.view.webContents.navigationHistory
      if (!h?.canGoBack()) return { done: false }
      h.goBack()
      return { done: true }
    },
    async pick({ net: n, on }) {
      const r = await js(pageOf(n), `window.__ecrinPick?window.__ecrinPick(${!!on}):'[]'`)
      return { json: typeof r === 'string' ? r : '[]' }
    },
    async scan({ net: n, what }) {
      const wc = pageOf(n)
      const c = what === 'comment'
      const l = c ? -1 : await light(wc)
      const r = await js(wc, `window.__ecrinScan?window.__ecrinScan(${c ? "'comment'" : ''}):''`)
      return { json: typeof r === 'string' ? r : '', light: l }
    },
    state: async ({ net: n }) => ({ logged: isNet(n) && (plain(n) || (await isLogged(n))) }),
    async logout({ net: n }) {
      if (!isNet(n)) throw new Error('Site inconnu')
      drop(n)
      if (!plain(n)) return forget(`${n}.com`)
      await forget(...PLAIN[n].map((h) => h.replace(/^(www|web|accounts)\./, '')))
      // Certains gardent la connexion ailleurs que dans les cookies (WhatsApp, Discord).
      for (const h of PLAIN[n]) await jar().clearStorageData({ origin: `https://${h}`, storages: ['localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] })
    },
  }
}
