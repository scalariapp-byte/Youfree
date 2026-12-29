// Sites ajoutés par l'utilisateur : le vrai site, tel quel, dans un onglet. Un lien vidéo direct s'ouvre dans le lecteur.
import { getSettings, MAX_SITES, saveSettings, siteUrl, type MySite } from './storage'

export const siteNet = (s: MySite) => `site_${s.id}` as const
export const isVideoLink = (url: string) => /\.(mp4|m4v|webm|mov|mkv|m3u8)$/i.test(new URL(url).pathname)
export const isStream = (url: string) => /\.m3u8$/i.test(new URL(url).pathname)
export const sitePath = (s: MySite) => (isVideoLink(s.url) ? `/play?u=${encodeURIComponent(s.url)}&t=${encodeURIComponent(s.name)}` : `/social/site/${s.id}`)

/** « arte.tv », « http://… » : complété en adresse sécurisée ; vide si ce n'est pas un lien. */
export function readLink(text: string) {
  const t = text.trim()
  if (!t || /\s/.test(t)) return ''
  return siteUrl(/^https?:\/\//i.test(t) ? t.replace(/^http:/i, 'https:') : /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(t) ? '' : `https://${t}`)
}
/** Nom proposé : celui du fichier pour une vidéo, sinon celui du site. */
export function nameOf(url: string) {
  const u = new URL(url)
  if (isVideoLink(url)) {
    let f = u.pathname.split('/').pop()!
    try {
      f = decodeURIComponent(f)
    } catch {
      /* nom mal codé : gardé tel quel */
    }
    return f.replace(/\.[^.]+$/, '').replace(/[._]+/g, ' ').trim().slice(0, 30) || 'Vidéo'
  }
  const h = u.hostname.replace(/^(www|m)\./, '')
  return (h[0].toUpperCase() + h.slice(1)).slice(0, 30)
}
export const SUGGESTED: [name: string, url: string][] = [
  ['Arte', 'https://www.arte.tv/fr/'],
  ['France TV', 'https://www.france.tv/'],
  ['TF1+', 'https://www.tf1.fr/'],
  ['M6+', 'https://www.m6.fr/'],
  ['Pluto TV', 'https://pluto.tv/fr/'],
]
export function addSite(url: string, name: string): MySite {
  const all = getSettings().sites ?? []
  const old = all.find((s) => s.url === url)
  if (old) return old
  if (all.length >= MAX_SITES) throw new Error(`${MAX_SITES} liens au plus : retires-en un d’abord`)
  const site = { id: crypto.randomUUID().replace(/-/g, '').slice(0, 10), name: name.trim().slice(0, 30) || nameOf(url), url }
  saveSettings({ sites: [...all, site] })
  return site
}
export const removeSite = (id: string) => saveSettings({ sites: (getSettings().sites ?? []).filter((s) => s.id !== id) })
/** Couleur stable, tirée de l'adresse. */
export const siteColor = (s: MySite) => `hsl(${[...new URL(s.url).hostname].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7)} 62% 42%)`
