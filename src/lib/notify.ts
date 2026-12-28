// Notifications de nouvelles vidéos pour les chaînes choisies (vérifiées tant que l'appli tourne).
import { LocalNotifications } from '@capacitor/local-notifications'
import { editMyList, getHistory, getLocalSubs, getMyList, getSeries, getSettings } from './storage'
import { DEVICE, isNative } from './nativeFetch'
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
    if (p.display !== 'granted') toast(`Notifications refusées : autorise-les dans les réglages du ${DEVICE}.`)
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
    localStorage.setItem(LAST, JSON.stringify({ ...last(), ...Object.fromEntries(ids.filter((i) => seen[i]).map((i) => [i, seen[i]])) }))
  } catch {
    /* stockage plein */
  }
}

/** Nouveaux épisodes des séries de « Ma liste » : on lit les dernières vidéos de leurs chaînes. */
export async function checkShows() {
  const s = getSettings()
  const list = getMyList().filter((x) => x.kind !== 'film_yt' && x.channels.length)
  if (!s.notificationsOn || s.notifyShows === false || !list.length) return
  const [local, { seriesOf }] = await Promise.all([import('./innertube'), import('./episodes')])
  const seen = last()
  const watched = new Set([...getHistory().map((h) => h.id), ...getSeries().flatMap((x) => x.done)])
  for (const c of [...new Set(list.flatMap((x) => x.channels))].slice(0, 15)) {
    try {
      const { videos } = await local.playlistVideos('UU' + c.slice(2), 30, undefined, false)
      for (const v of videos) {
        const x = list.find((y) => y.id === seriesOf(v)?.id)
        const key = `ep:${x?.id}`
        if (!x || watched.has(v.id)) continue
        const at = Date.parse(v.publishedAt)
        // Sorti avant l'ajout à la liste, ou il y a plus d'une semaine : ce n'est pas une nouveauté.
        if (!(at > x.at - 864e5) || Date.now() - at > 7 * 864e5 || (seen[key] ?? '').split(' ').includes(v.id)) continue
        seen[key] = [v.id, ...(seen[key] ?? '').split(' ')].slice(0, 30).join(' ').trim()
        editMyList(x.id, { fresh: v.id })
        if (isNative())
          await LocalNotifications.schedule({ notifications: [{ id: Math.floor(Math.random() * 1e9), title: `${x.name} : nouvel épisode`, body: v.title, extra: { id: v.id } }] }).catch(() => {})
      }
    } catch {
      /* chaîne indisponible */
    }
  }
  try {
    // Relu : la vérification des chaînes a pu écrire entre-temps.
    localStorage.setItem(LAST, JSON.stringify({ ...last(), ...Object.fromEntries(Object.entries(seen).filter(([k]) => k.startsWith('ep:'))) }))
  } catch {
    /* stockage plein */
  }
}

export function startNotifications() {
  setTimeout(checkShows, 15000)
  setInterval(checkShows, 60 * 60_000)
  if (!isNative()) return
  LocalNotifications.addListener('localNotificationActionPerformed', (a) => {
    const id = a.notification.extra?.id
    if (id) location.hash = `#/watch/${id}`
  })
  setTimeout(checkNew, 8000)
  setInterval(checkNew, 30 * 60_000)
}
