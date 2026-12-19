// Fonctions propres au téléphone : widget d'écran d'accueil, liens youtmusic://, diffusion TV,
// sauvegarde automatique.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { exportAll, getSettings, saveSettings } from './storage'

const Device = registerPlugin<{ updateWidget(o: { title: string; subtitle: string; route: string }): Promise<void>; openCast(): Promise<void> }>('Device')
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
  if (path.startsWith('watch/')) return `/watch/${path.slice(6)}`
  if (path === 'shorts' || path === 'music' || path === 'library') return `/${path}`
  if (path === 'voice') return '/?voice=1'
  return '/'
}

export function listenDeepLinks() {
  if (!native()) return
  import('@capacitor/app')
    .then(({ App }) => {
      const go = (url?: string) => {
        const r = url && routeFromUrl(url)
        if (!r) return
        if (r === '/?voice=1') {
          location.hash = '#/'
          setTimeout(() => document.querySelector<HTMLElement>('.mic-btn')?.click(), 600)
        } else location.hash = '#' + r
      }
      App.addListener('appUrlOpen', (e) => go(e.url))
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
  const name = `youtmusic-sauvegarde-auto-${new Date().toISOString().slice(0, 10)}.json`
  const r = await files.saveText({ name, text: exportAll(), folder: s.folderUri || undefined })
  saveSettings({ lastBackup: Date.now() })
  return r.path
}
