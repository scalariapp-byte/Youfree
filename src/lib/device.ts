// Fonctions propres au téléphone : widget d'écran d'accueil, liens youtmusic://, diffusion TV,
// sauvegarde automatique.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { exportAll, getSettings, saveSettings } from './storage'

/** `on` / `total` : adresses que le téléphone ouvre dans l'appli ; `apps` : applis officielles installées, qui les gardent pour elles. */
export interface LinksState {
  choose: boolean
  on: number
  total: number
  apps: { pkg: string; name: string }[]
}
const Device = registerPlugin<{
  updateWidget(o: { title: string; subtitle: string; route: string }): Promise<void>
  openCast(): Promise<void>
  recognizeSong(): Promise<void>
  filesInfo(): Promise<{ count: number; bytes: number }>
  deleteFiles(): Promise<{ deleted: number; failed: number }>
  uninstall(): Promise<void>
  linksState(): Promise<LinksState>
  openLinks(o: { pkg?: string }): Promise<void>
  setImmersive(o: { on: boolean }): Promise<void>
  setOrientation(o: { mode: 'landscape' | 'portrait' | 'auto' }): Promise<void>
}>('Device')

/** Plein écran total (barres système cachées) et orientation de l'écran. */
export const setImmersive = (on: boolean) => (native() ? Device.setImmersive({ on }).catch(() => {}) : Promise.resolve())
export async function setOrientation(mode: 'landscape' | 'portrait' | 'auto') {
  if (native()) return Device.setOrientation({ mode }).catch(() => {})
  const o = screen.orientation as ScreenOrientation & { lock?: (m: string) => Promise<void> }
  if (mode === 'auto') o.unlock?.()
  else await o.lock?.(mode).catch(() => {})
}

/** Réglage Android « Ouvrir par défaut » : le nôtre, ou celui d'une appli officielle. */
export const linksState = () => Device.linksState()
export const openLinksSettings = (pkg?: string) => Device.openLinks({ pkg })

/** Supprime les vidéos, musiques et exports enregistrés par l'appli. */
export const deleteDownloads = () => Device.deleteFiles()

/** Vidéos, musiques et exports enregistrés par l'appli dans les dossiers du téléphone. */
export const filesInfo = () => (native() ? Device.filesInfo() : Promise.resolve({ count: 0, bytes: 0 }))

/**
 * Désinstallation : « tout » supprime d'abord les fichiers téléchargés et les données de l'appli,
 * puis ouvre la fenêtre de désinstallation d'Android. Sinon les fichiers restent dans le téléphone.
 */
export async function uninstallApp(everything: boolean) {
  let note = ''
  if (everything) {
    const r = await Device.deleteFiles()
    if (r.failed) note = `${r.failed} fichier(s) n’ont pas pu être supprimés (enregistrés par une ancienne installation) : supprime-les dans Fichiers › Téléchargements › Youfree (ou Vidzik, Youtmusic, les anciens noms).`
    try {
      const keep = Object.keys(localStorage).filter((k) => !k.startsWith('youfree:'))
      const saved = keep.map((k) => [k, localStorage.getItem(k)!] as const)
      localStorage.clear()
      saved.forEach(([k, v]) => localStorage.setItem(k, v))
      indexedDB.databases?.().then((dbs) => dbs.forEach((d) => d.name && indexedDB.deleteDatabase(d.name)))
      caches?.keys().then((ks) => ks.forEach((k) => caches.delete(k)))
    } catch {
      /* ignore */
    }
  }
  await Device.uninstall()
  return note
}
const native = () => Capacitor.isNativePlatform()

/** Le widget affiche la dernière vidéo regardée (« Reprendre »). */
export function updateWidget(title: string, subtitle: string, route: string) {
  if (native()) Device.updateWidget({ title, subtitle, route }).catch(() => {})
}

/** Diffuser sur la TV : écran partagé Android (Chromecast, TV connectée), sinon API du navigateur. */
export async function castToTv(video?: HTMLVideoElement | null): Promise<string | void> {
  if (native()) return Device.openCast()
  const remote = (video as unknown as { remote?: { prompt(): Promise<void> } } | null)?.remote
  if (remote) return remote.prompt()
  throw new Error('Diffusion indisponible dans ce navigateur')
}

/** youtmusic://watch/ID, shorts, music, voice, home → page de l'appli. */
export function routeFromUrl(url: string): string | null {
  const m = url.match(/^youtmusic:\/\/([^?#]*)/)
  if (!m) return null
  const path = m[1].replace(/\/+$/, '')
  // N'importe quelle page web peut ouvrir ce lien : seul un vrai identifiant de vidéo passe.
  if (path.startsWith('watch/')) return /^[\w-]{11}$/.test(path.slice(6)) ? `/watch/${path.slice(6)}` : '/'
  if (path === 'shorts' || path === 'music' || path === 'library') return `/${path}`
  if (path === 'voice') return '/?voice=1'
  return '/'
}

let byLink = false
/** Un lien reçu (WhatsApp, SMS…) vient d'être ouvert. */
export const openedByLink = () => byLink

export function listenDeepLinks() {
  if (!native()) return
  import('@capacitor/app')
    .then(({ App }) => {
      let last = { url: '', at: 0 }
      const go = (url?: string) => {
        // Au démarrage, Android donne le même lien par les deux chemins.
        if (!url || (url === last.url && Date.now() - last.at < 4000)) return
        last = { url, at: Date.now() }
        if (/^https?:/i.test(url)) {
          byLink = true
          document.querySelector<HTMLElement>('.np-close')?.click()
          // « o » change à chaque fois : le même lien touché deux fois ouvre bien deux fois la page.
          return void import('./links').then((l) => l.openLink(url, (to) => (location.hash = '#' + (to.startsWith('/social/') ? `${to}${to.includes('?') ? '&' : '?'}o=${Date.now() % 1e7}` : to))))
        }
        const r = routeFromUrl(url)
        if (!r) return
        if (r === '/?voice=1') {
          location.hash = '#/'
          setTimeout(() => document.querySelector<HTMLElement>('.mic-btn')?.click(), 600)
        } else location.hash = '#' + r
      }
      App.addListener('appUrlOpen', (e) => go(e.url))
      // Page rechargée (changement de compte) : le lien du démarrage ne se rouvre pas.
      if ((performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload') return
      App.getLaunchUrl().then((r) => go(r?.url))
    })
    .catch(() => {})
}

/** Sauvegarde automatique (quotidienne ou hebdomadaire) dans le dossier de stockage. */
export async function autoBackup(force = false): Promise<string | null> {
  const s = getSettings()
  if (!native() || (s.autoBackup === 'off' && !force)) return null
  const every = s.autoBackup === 'weekly' ? 7 * 864e5 : 864e5
  if (!force && Date.now() - (s.lastBackup || 0) < every) return null
  const files = registerPlugin<{ saveText(o: { name: string; text: string; folder?: string }): Promise<{ path: string }> }>('YoutmusicDownloader')
  // Un fichier par compte.
  const { currentProfile } = await import('./profiles')
  const who = currentProfile().id === 'main' ? '' : `${currentProfile().name.replace(/[^\p{L}\p{N}]+/gu, '-')}-`
  const name = `youfree-sauvegarde-auto-${who}${new Date().toISOString().slice(0, 10)}.json`
  const r = await files.saveText({ name, text: exportAll(), folder: s.folderUri || undefined })
  saveSettings({ lastBackup: Date.now() })
  return r.path
}

/** Ouvre la reconnaissance musicale de Google (ou Shazam) pendant que la vidéo joue. */
export async function recognizeSong() {
  if (!native()) throw new Error('Reconnaissance disponible dans l’appli Android')
  return Device.recognizeSong()
}
