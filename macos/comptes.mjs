// Sites ouverts avec le compte de l'utilisateur : YouTube, YouTube Studio, TikTok, Spotify.
// Il se connecte lui-même sur le vrai site ; l'appli ne lit ni mot de passe, ni message.
import { BrowserWindow, ipcMain, session, WebContentsView } from 'electron'
import path from 'node:path'
import { conf, HERE, HIDDEN, raw, save, sleep } from './commun.mjs'
import { anon } from './http.mjs'

const CHROME = process.versions.chrome.split('.')[0]
export const UA = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME}.0.0.0 Safari/537.36`
const HOME = 'https://www.youtube.com/'
const SIGNIN = 'https://accounts.google.com/ServiceLogin?service=youtube&uilel=3&passive=true&hl=fr&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26app%3Ddesktop%26hl%3Dfr%26next%3Dhttps%253A%252F%252Fwww.youtube.com%252F'

// ---------- Un compte de l'appli = une session à part
const good = (id) => typeof id === 'string' && /^[a-z0-9]{1,40}$/.test(id)
const jarOf = (id) => {
  const s = session.fromPartition(good(id) ? `persist:web-${id}` : 'persist:web')
  s.setUserAgent(UA)
  const ok = new Set(['fullscreen', 'clipboard-sanitized-write', 'storage-access', 'top-level-storage-access'])
  s.setPermissionRequestHandler((wc, p, done) => done(ok.has(p)))
  s.setPermissionCheckHandler((wc, p) => ok.has(p))
  return s
}
export const jar = () => jarOf(conf.profile)
export async function use(id) {
  close()
  conf.profile = good(id) ? id : ''
  save()
}
export async function remove(id) {
  if (!good(id) || id === conf.profile) return
  await jarOf(id).clearStorageData()
  await jarOf(id).clearCache()
}
/** Déconnecte un seul site : la session des autres reste. */
export async function forget(...domains) {
  const c = jar().cookies
  for (const domain of domains)
    for (const k of await c.get({ domain })) await c.remove(`https://${k.domain.replace(/^\./, '')}${k.path}`, k.name).catch(() => {})
  await c.flushStore()
}
const has = async (url, re) => (await jar().cookies.get({ url })).some((c) => re.test(c.name) && c.value)
export const logged = (url, name) => has(url, new RegExp(`^${name}$`))
const google = () => has(HOME, /^(SAPISID|__Secure-3PAPISID)$/)
const tiktok = () => logged('https://www.tiktok.com/', 'sessionid')

// ---------- Fenêtres
/** Seulement des pages chiffrées, et jamais une autre appli ouverte à la place de celle-ci. */
export function guard(wc) {
  const safe = (u) => /^(https:|about:blank)/.test(u)
  const stop = (e) => !safe(e.url) && e.preventDefault()
  wc.on('will-navigate', stop)
  wc.on('will-redirect', stop)
  // « Continuer avec Google » : une petite fenêtre par-dessus, avec la même session.
  wc.setWindowOpenHandler(({ url }) =>
    safe(url) ? { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true, webPreferences: { preload: undefined, sandbox: true, contextIsolation: true, nodeIntegration: false } } } : { action: 'deny' },
  )
  wc.on('did-create-window', (w) => guard(w.webContents))
}
const prefs = () => ({ session: jar(), sandbox: true, contextIsolation: true, nodeIntegration: false })
/** Page jamais montrée, à la taille d'un écran d'ordinateur. */
function hidden() {
  const w = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { ...prefs(), backgroundThrottling: false } })
  w.webContents.setAudioMuted(true)
  guard(w.webContents)
  return w
}
const host = (wc) => {
  try {
    return new URL(wc.getURL()).host
  } catch {
    return ''
  }
}
const run = (wc, js) => (wc.isDestroyed() ? Promise.resolve(null) : wc.executeJavaScript(js, true).catch(() => null))
const within = (p, ms) => Promise.race([p, sleep(ms).then(() => null)])

// ---------- YouTube
export async function cookies() {
  return { cookie: (await jar().cookies.get({ url: HOME })).map((c) => `${c.name}=${c.value}`).join('; ') }
}
export async function login(parent) {
  close()
  const w = new BrowserWindow({ parent, show: !HIDDEN, width: 520, height: 720, title: 'Connexion à YouTube', autoHideMenuBar: true, webPreferences: prefs() })
  const wc = w.webContents
  guard(wc)
  // L'adresse du site est toujours visible : on sait où l'on tape son mot de passe.
  w.on('page-title-updated', (e) => (e.preventDefault(), w.setTitle(`🔒 ${host(wc)}`)))
  void wc.loadURL(SIGNIN).catch(() => {})
  while (!w.isDestroyed()) {
    await sleep(400)
    if (w.isDestroyed() || !/(^|\.)youtube\.com$/.test(host(wc)) || !(await google())) continue
    // Le cookie arrive avant la fin : on attend que YouTube lui-même se dise connecté (8 s au plus).
    for (let i = 0; i < 32 && !w.isDestroyed(); i++) {
      if (await within(run(wc, '(()=>{try{return !!window.ytcfg.get("LOGGED_IN")}catch{return false}})()'), 1000)) break
      await sleep(250)
    }
    await jar().cookies.flushStore()
    if (!w.isDestroyed()) w.destroy()
    return
  }
  throw new Error('Connexion annulée')
}
export async function logoutYoutube() {
  close()
  await forget('youtube.com', 'google.com')
}

/** Page vide de youtube.com, gardée ouverte : les demandes partent du navigateur où le compte est connecté. */
let desk = null
let ready = null
function close() {
  if (desk && !desk.isDestroyed()) desk.destroy()
  desk = ready = null
}
export async function request({ url, headers = {}, body = '' }) {
  if (!String(url).startsWith('https://www.youtube.com/youtubei/')) throw new Error('Adresse refusée')
  if (!desk || desk.isDestroyed()) {
    desk = hidden()
    ready = desk.loadURL(HOME + 'robots.txt').then(() => true, () => false)
  }
  const w = desk
  if (!(await within(ready, 15000)) || w.isDestroyed()) {
    if (w === desk) close()
    // Rien n'est parti : l'appli peut refaire la demande autrement, même un commentaire.
    throw Object.assign(new Error('Pas envoyé'), { code: 'UNSENT' })
  }
  const js = `fetch(${JSON.stringify(url)},{method:'POST',credentials:'include',headers:${JSON.stringify(headers)},body:${JSON.stringify(body)}}).then(async r=>({status:r.status,body:await r.text()}))`
  const r = await within(run(w.webContents, js), 25000)
  if (!r) {
    if (w === desk) close()
    throw new Error('Pas de réponse')
  }
  return r
}

/** Ce que montre une page de YouTube au compte connecté, sans l'afficher. */
export async function page({ path: p = '', data = false }) {
  if (!/^(|signin|profile|feed\/(history|subscriptions))$/.test(p)) throw new Error('Page refusée')
  const w = hidden()
  const wc = w.webContents
  try {
    void wc.loadURL(p === 'signin' ? SIGNIN : HOME + p).catch(() => {})
    const js = `(()=>{try{const c=window.ytcfg,d=window.ytInitialData;if(location.hostname!=='www.youtube.com'||!c||!c.get||c.get('LOGGED_IN')===undefined${data ? '||!d' : ''})return null;return {loggedIn:!!c.get('LOGGED_IN'),index:String(c.get('SESSION_INDEX')||'0')${data ? ',data:JSON.stringify(d)' : ''}}}catch{return null}})()`
    for (const end = Date.now() + 16000; Date.now() < end; await sleep(250)) {
      const r = await within(run(wc, js), 3000)
      if (!r) continue
      // Le temps que la page renouvelle ses cookies.
      if (!data) await sleep(1500)
      return r
    }
    // Resté sur la page de connexion de Google : la session est bien finie. Ailleurs : on ne sait pas.
    if (host(wc) === 'accounts.google.com') return { loggedIn: false, index: '0' }
    throw new Error('YouTube injoignable')
  } finally {
    await jar().cookies.flushStore()
    if (!w.isDestroyed()) w.destroy()
  }
}

// ---------- YouTube Studio et TikTok
const known = (u) => /^https:\/\/(studio\.youtube\.com|www\.youtube\.com|www\.tiktok\.com)\//.test(u ?? '')
export async function site({ url, before, title, read }, parent) {
  if (!known(url)) throw new Error('Adresse refusée')
  const w = new BrowserWindow({ parent, show: !HIDDEN, width: 1200, height: 800, title: title || 'Youfree', autoHideMenuBar: true, backgroundColor: '#111113', webPreferences: prefs() })
  const wc = w.webContents
  guard(wc)
  w.on('page-title-updated', (e) => e.preventDefault())
  const closed = new Promise((r) => w.once('closed', () => r(null)))
  void (async () => {
    // Plusieurs chaînes : YouTube apprend d'abord laquelle, puis on ouvre la page demandée.
    if (known(before)) await wc.loadURL(before).catch(() => {})
    if (!w.isDestroyed()) await wc.loadURL(url).catch(() => {})
  })()
  const got = read ? await Promise.race([closed, readTiktok(w).catch(() => null)]) : await closed
  if (!w.isDestroyed()) w.destroy()
  return { json: got ? JSON.stringify(got) : '', tiktok: await tiktok() }
}
/** Attend la connexion, puis lit qui est connecté, puis ses vidéos. */
async function readTiktok(w) {
  const wc = w.webContents
  const reader = raw('tiktok_reader.js')
  const ask = (what) => (host(wc) === 'www.tiktok.com' ? within(run(wc, `(function(){${reader}\nreturn ecrinTik(${JSON.stringify(what)})})()`), 5000) : null)
  while (!w.isDestroyed() && !(await tiktok())) await sleep(700)
  if (w.isDestroyed()) return null
  w.setTitle('Connecté. Lecture de ton profil…')
  void wc.loadURL('https://www.tiktok.com/foryou').catch(() => {})
  await sleep(2500)
  let who = null
  for (let i = 0; i <= 30 && !w.isDestroyed(); i++, await sleep(700)) {
    who = await ask('who')
    if (/^[\w.]{1,40}$/.test(who?.id ?? '')) break
    who = null
  }
  if (w.isDestroyed() || !who) return {}
  void wc.loadURL(`https://www.tiktok.com/@${who.id}`).catch(() => {})
  await sleep(2500)
  let best = who
  for (let i = 0; i <= 150 && !w.isDestroyed(); i++, await sleep(500)) {
    const o = await ask(who.id)
    if (!o || o.wait) continue
    best = o
    if (o.count > 0) w.setTitle(`Lecture de tes vidéos : ${o.count}`)
    if (o.done) break
  }
  // L'adresse de la photo expire en quelques jours : la photo elle-même est gardée.
  return { ...best, avatar: await photo(best.avatar) }
}
async function photo(url) {
  try {
    if (!/^https:\/\//.test(url ?? '')) return ''
    const r = await anon().fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(8000) })
    const type = (r.headers.get('content-type') ?? '').split(';')[0]
    const b = Buffer.from(await r.arrayBuffer())
    return r.ok && /^image\/(jpeg|png|webp)$/.test(type) && b.length <= 300_000 ? `data:${type};base64,${b.toString('base64')}` : ''
  } catch {
    return ''
  }
}

// ---------- Spotify : l'utilisateur se connecte, l'appli lit les listes affichées en les faisant défiler
export async function spotify({ url = '' }, parent) {
  const SP = 'https://open.spotify.com/'
  const BAR = 64
  const w = new BrowserWindow({ parent, show: !HIDDEN, width: 1200, height: 820, title: 'Importer depuis Spotify', autoHideMenuBar: true, backgroundColor: '#121212', webPreferences: { preload: path.join(HERE, 'barre-preload.cjs'), sandbox: true, contextIsolation: true } })
  const view = new WebContentsView({ webPreferences: { ...prefs(), backgroundThrottling: false } })
  const wc = view.webContents
  guard(wc)
  w.contentView.addChildView(view)
  const fit = () => {
    const [x, y] = w.getContentSize()
    view.setBounds({ x: 0, y: BAR, width: x, height: Math.max(0, y - BAR) })
  }
  fit()
  w.on('resize', fit)
  await w.loadFile(path.join(HERE, 'barre.html'))

  const reader = raw('spotify_reader.js')
  const lists = []
  let failed = 0
  let over = false
  let busy = false
  const say = (text) => !w.isDestroyed() && w.webContents.send('barre', { text, busy })
  const here = () => host(wc) === 'open.spotify.com'
  let end
  const finished = new Promise((r) => (end = r))
  w.once('closed', () => ((over = true), wc.isDestroyed() || wc.close(), end()))
  const stop = () => w.isDestroyed() || w.destroy()

  const start = async (what, p, prefix = '') => {
    // Garde-fous : une page qui ne répond plus (30 s) ou qui n'en finit pas ne bloque pas les autres.
    for (let i = 0, waits = 0; i < 900 && waits <= 75 && !over && here(); i++, await sleep(400)) {
      const o = await within(run(wc, `(function(){${reader}\nreturn vidzikRead(${JSON.stringify(what)},${JSON.stringify(p)})})()`), 5000)
      if (!o || o.wait) {
        waits++
        continue
      }
      if (o.done) return o
      if (o.count > 0) say(`${prefix}${o.name} : ${o.count}${o.total > 0 ? ` / ${o.total}` : ''} titres`)
    }
    return {}
  }
  const read = async (p, prefix) => {
    const o = await start('tracks', p, prefix)
    if (o.tracks?.length) lists.push(o)
    else failed++
  }
  const one = async () => {
    if (!here() || !/\/(playlist|album|collection\/tracks)/.test(wc.getURL())) return say('Ouvre d’abord une playlist (ou « Titres likés »), puis clique sur « Cette playlist ».')
    busy = true
    say('Lecture de la playlist…')
    await read('')
    stop()
  }
  const all = async () => {
    if (!here()) return say('Termine d’abord la connexion : l’import commence sur la page d’accueil de Spotify.')
    busy = true
    say('Recherche de tes playlists…')
    const o = await start('library', '')
    const paths = [...new Set(o.paths ?? [])].filter((x) => /^(playlist\/[A-Za-z0-9]{22}|collection\/tracks)$/.test(x))
    if (!paths.length) {
      busy = false
      return say('Aucune playlist trouvée. Vérifie que tu es connecté et que « Bibliothèque » est visible, ou ouvre une playlist et clique sur « Cette playlist ».')
    }
    for (let i = 0; i < paths.length && !over; i++) {
      say(`Playlist ${i + 1} sur ${paths.length}…`)
      void wc.loadURL(SP + paths[i]).catch(() => {})
      await sleep(1500)
      await read(paths[i], `Playlist ${i + 1} sur ${paths.length} : `)
    }
    stop()
  }
  const click = (e, what) => {
    if (w.isDestroyed() || e.sender !== w.webContents) return
    if (busy) return what === 'one' ? stop() : undefined
    void (what === 'all' ? all() : one())
  }
  ipcMain.on('barre-clic', click)
  if (url.startsWith(SP)) {
    // Lien public : lu tout de suite, sans connexion.
    busy = true
    say('Ouverture de la playlist…')
    void wc.loadURL(url).catch(() => {})
    void sleep(1500)
      .then(() => read(new URL(url).pathname))
      .then(stop)
  } else {
    say('Connecte-toi à Spotify, puis clique sur « Tout importer ». Ou ouvre une playlist et clique sur « Cette playlist ».')
    void wc.loadURL(SP).catch(() => {})
  }
  await finished
  ipcMain.off('barre-clic', click)
  await jar().cookies.flushStore()
  return { json: lists.length ? JSON.stringify({ lists, failed }) : '' }
}
