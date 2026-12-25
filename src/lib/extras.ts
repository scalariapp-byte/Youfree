// Services ouverts autour des vidéos : SponsorBlock (sauts), Return YouTube Dislike, chapitres.
import { localFetch } from './nativeFetch'
import { getSettings } from './storage'

export type SbCategory = 'sponsor' | 'selfpromo' | 'interaction' | 'intro' | 'outro' | 'preview' | 'music_offtopic' | 'filler'
export const SB_CATEGORIES: [SbCategory, string, string][] = [
  ['sponsor', 'Sponsor', '#00d400'],
  ['selfpromo', 'Autopromo', '#ffff00'],
  ['interaction', 'Rappel « abonnez-vous »', '#cc00ff'],
  ['intro', 'Intro / générique', '#00ffff'],
  ['outro', 'Fin / écran de fin', '#0202ed'],
  ['preview', 'Résumé / aperçu', '#008fd6'],
  ['music_offtopic', 'Passage sans musique (clips)', '#ff9900'],
  ['filler', 'Hors-sujet / blabla', '#7300ff'],
]
export const SB_DEFAULT: SbCategory[] = ['sponsor', 'selfpromo', 'interaction', 'music_offtopic']

export interface Segment {
  start: number
  end: number
  category: SbCategory
  action: string
}

async function sha256Hex(t: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

const sbCache = new Map<string, Promise<Segment[]>>()
/** Passages à sauter. Seul un préfixe du hachage de l'identifiant est envoyé (vie privée). */
export function sponsorSegments(id: string): Promise<Segment[]> {
  if (getSettings().sponsorBlock === false) return Promise.resolve([])
  if (!sbCache.has(id)) {
    const p = (async () => {
      const prefix = (await sha256Hex(id)).slice(0, 4)
      const cats = encodeURIComponent(JSON.stringify(SB_CATEGORIES.map((c) => c[0])))
      const r = await localFetch(`https://sponsor.ajay.app/api/skipSegments/${prefix}?categories=${cats}&actionTypes=${encodeURIComponent('["skip","mute"]')}`)
      if (r.status === 404) return []
      if (!r.ok) throw new Error(`SponsorBlock HTTP ${r.status}`)
      const list: { videoID: string; segments: { segment: [number, number]; category: SbCategory; actionType: string }[] }[] = await r.json()
      const mine = list.find((x) => x.videoID === id)
      return (mine?.segments ?? []).map((s) => ({ start: s.segment[0], end: s.segment[1], category: s.category, action: s.actionType })).sort((a, b) => a.start - b.start)
    })()
    sbCache.set(id, p)
    p.catch(() => sbCache.delete(id))
  }
  return sbCache.get(id)!
}
export const skipCats = (): SbCategory[] => getSettings().sbCategories ?? SB_DEFAULT

const rydCache = new Map<string, Promise<{ likes: number; dislikes: number } | null>>()
/** Nombre estimé de « Je n'aime pas » (Return YouTube Dislike). */
export function dislikes(id: string) {
  if (!rydCache.has(id))
    rydCache.set(
      id,
      localFetch(`https://returnyoutubedislikeapi.com/votes?videoId=${id}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => (j ? { likes: Number(j.likes) || 0, dislikes: Number(j.dislikes) || 0 } : null))
        .catch(() => null),
    )
  return rydCache.get(id)!
}

export interface Chapter {
  start: number
  title: string
}
/** Chapitres lus dans la description (« 0:00 Intro », « 12:34 - Partie 2 »…). */
export function parseChapters(desc: string): Chapter[] {
  const out: Chapter[] = []
  for (const raw of desc.split(/\r?\n/)) {
    // Espaces réduits et longues lignes ignorées : une description piégée pouvait figer l'appli.
    const line = raw.replace(/\s+/g, ' ').trim()
    if (line.length > 200) continue
    const m = line.match(/^\s*[([]?((?:\d{1,2}:)?\d{1,2}:\d{2})[)\]]?\s*[-–—:|·•]?\s*(.+?)\s*$/) ?? line.match(/^\s*(.+?)\s*[-–—:|]?\s*[([]?((?:\d{1,2}:)?\d{1,2}:\d{2})[)\]]?\s*$/)
    if (!m) continue
    const [ts, title] = /\d:\d{2}/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]]
    const sec = ts.split(':').reduce((a, x) => a * 60 + Number(x), 0)
    if (title && title.length < 120) out.push({ start: sec, title })
  }
  // De vrais chapitres : au moins 3, le premier à 0:00, dans l'ordre.
  if (out.length < 3 || out[0].start !== 0) return []
  for (let i = 1; i < out.length; i++) if (out[i].start <= out[i - 1].start) return []
  return out
}

/** Le lecteur publie son temps de lecture ; la page peut demander un saut. */
/** Dernier temps de lecture connu, par vidéo (pour « Quelle est cette musique ? »). */
export const lastTime: Record<string, number> = {}
export const emitTime = (id: string, t: number, d: number) => ((lastTime[id] = t), window.dispatchEvent(new CustomEvent('youfree:time', { detail: { id, t, d } })))
export const seekTo = (t: number) => window.dispatchEvent(new CustomEvent('youfree:seek', { detail: t }))
