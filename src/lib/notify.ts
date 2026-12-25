// Notifications de nouvelles vidéos pour les chaînes choisies (vérifiées tant que l'appli tourne).
import { LocalNotifications } from '@capacitor/local-notifications'
import { getLocalSubs, getSettings } from './storage'
import { isNative } from './nativeFetch'
import { toast } from './toast'

const LAST = 'youfree:lastSeen'
const last = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(LAST) || '{}')
  } catch {
    return {}
  }
}

export async function askPermission() {
  if (!isNative()) return false
  try {
    const p = await LocalNotifications.requestPermissions()
    if (p.display !== 'granted') toast('Notifications refusées par Android : autorise-les dans les réglages du téléphone.')
    return p.display === 'granted'
  } catch {
    return false // l'interrupteur doit fonctionner même si la demande échoue
  }
}

export async function checkNew() {
  if (!getSettings().notificationsOn) return
  const ids = getSettings().notifyChannels
  if (!isNative() || !ids.length) return
  const seen = last()
  const local = await import('./innertube')
  for (const c of getLocalSubs().filter((s) => ids.includes(s.id))) {
    try {
      const v = (await local.playlistVideos('UU' + c.id.slice(2), 1, undefined, false)).videos[0]
      if (!v) continue
      // Dernière vidéo supprimée par la chaîne : la précédente, plus ancienne, n'est pas une nouveauté.
      const recent = !v.publishedAt || Date.now() - Date.parse(v.publishedAt) < 3 * 864e5
      if (seen[c.id] && seen[c.id] !== v.id && recent)
        await LocalNotifications.schedule({
          notifications: [{ id: Math.floor(Math.random() * 1e9), title: c.title, body: v.title, extra: { id: v.id } }],
        })
      seen[c.id] = v.id
    } catch {
      /* chaîne indisponible */
    }
  }
  try {
    localStorage.setItem(LAST, JSON.stringify(seen))
  } catch {
    /* stockage plein */
  }
}

export function startNotifications() {
  if (!isNative()) return
  LocalNotifications.addListener('localNotificationActionPerformed', (a) => {
    const id = a.notification.extra?.id
    if (id) location.hash = `#/watch/${id}`
  })
  setTimeout(checkNew, 8000)
  setInterval(checkNew, 30 * 60_000)
}
