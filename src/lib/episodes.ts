// Épisodes d'une série : cherchés une fois, partagés entre la page de la série, le lecteur et l'accueil.
import { useEffect, useSyncExternalStore } from 'react'
import { isAired, type Aired } from './aired'
import { DEFAULT_OPTS } from './searchPlus'
import { episodeOf, follows, nextEpisode, onePerEpisode, showKey, showOf } from './shows'
import { getSeries, saveSeries, type StoredVideo } from './storage'
import { searchPlus, type SearchCursor, type Video } from './youtube'

interface State {
  videos: Video[]
  full: boolean
  busy: boolean
  error: Error | null
}
const NONE: State = { videos: [], full: false, busy: false, error: null }
const known = new Map<string, State>()
const subs = new Set<() => void>()
export const showId = (kind: Aired, name: string) => `${kind}:${showKey(name)}`

function set(id: string, patch: Partial<State>) {
  known.set(id, { ...(known.get(id) ?? NONE), ...patch })
  if (known.size > 400) known.delete(known.keys().next().value!)
  subs.forEach((f) => f())
}
/** Épisodes rencontrés dans une liste : la page de la série s'ouvre aussitôt. */
export function learn(id: string, videos: Video[]) {
  const old = known.get(id)?.videos ?? []
  const all = new Map(old.map((v) => [v.id, v]))
  videos.forEach((v) => v.durationSec && lengths.set(v.id, v.durationSec))
  if (videos.every((v) => all.has(v.id))) return
  videos.forEach((v) => all.set(v.id, v))
  set(id, { videos: [...all.values()] })
}
/** Séries dont une chaîne publie tout, sous des titres trop variés pour la recherche : on lit la chaîne. */
const SOURCE: Record<string, string> = {
  'mysterieuses cites d or': 'UC0Wy5l5KuDCd7j4s27POrKw',
  moomins: 'UCFMY_efikVHx385x_f0bnyQ',
}
async function readChannel(channel: string, kind: Aired, name: string, stop: () => boolean) {
  const { playlistVideos } = await import('./innertube')
  let page: string | undefined
  for (let i = 0; i < 10; i++) {
    const r = await playlistVideos('UU' + channel.slice(2), 30, page)
    learn(showId(kind, name), r.videos.map((v) => ({ ...v, channelId: channel })).filter((v) => isAired(v, kind) && showKey(showOf(v)) === showKey(name)))
    if (!(page = r.next) || stop()) break
  }
  return !!page
}
export async function loadShow(kind: Aired, name: string) {
  const id = showId(kind, name)
  const now = known.get(id)
  if (now?.full || now?.busy) return
  set(id, { busy: true, error: null })
  try {
    const source = SOURCE[showKey(name)]
    if (source) await readChannel(source, kind, name, () => false)
    let cursor: SearchCursor | undefined
    // La chaîne n'a presque rien donné : recherche habituelle en plus.
    for (let i = 0; !(source && (known.get(id)?.videos.length ?? 0) > 5) && i < 5; i++) {
      const r = await searchPlus(name, { ...DEFAULT_OPTS, aired: kind }, cursor)
      learn(id, r.videos.filter((v) => showKey(showOf(v)) === showKey(name)))
      if (!(cursor = r.cursor)) break
    }
    set(id, { busy: false, full: true })
    keepCount(id, false)
  } catch (e) {
    set(id, { busy: false, error: e as Error })
  }
}

// ---- Nombre d'épisodes trouvés (filtre) : gardé une semaine
/** `more` : compte arrêté au-delà de MANY, il y en a peut-être davantage. */
export interface Count {
  n: number
  more: boolean
  at: number
}
const COUNTS = 'youfree:epCounts'
const MANY = 25
let counts: Record<string, Count> = (() => {
  try {
    const c = JSON.parse(localStorage.getItem(COUNTS) || '{}')
    return c && typeof c === 'object' && !Array.isArray(c) ? Object.fromEntries(Object.entries(c as Record<string, Count>).filter(([, x]) => x?.n > 0 && Date.now() - x.at < 7 * 864e5)) : {}
  } catch {
    return {}
  }
})()
function keepCount(id: string, more: boolean) {
  const n = onePerEpisode(known.get(id)?.videos ?? []).length
  // Rien trouvé (réseau coupé…) : on recomptera la prochaine fois, sans bloquer cette fois-ci.
  counts = { ...counts, [id]: { n, more, at: Date.now() } }
  try {
    localStorage.setItem(COUNTS, JSON.stringify(Object.fromEntries(Object.entries(counts).slice(-500))))
  } catch {
    /* stockage plein */
  }
  subs.forEach((f) => f())
}
export const useCounts = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => counts)
/** Compte les épisodes d'une série, sans tout charger quand il y en a beaucoup. */
export async function countShow(kind: Aired, name: string) {
  const id = showId(kind, name)
  if (counts[id]) return
  let cursor: SearchCursor | undefined
  let more = false
  const source = SOURCE[showKey(name)]
  try {
    if (source) more = await readChannel(source, kind, name, () => onePerEpisode(known.get(id)?.videos ?? []).length > MANY)
    for (let i = 0; !(source && (known.get(id)?.videos.length ?? 0) > 5) && i < 3; i++) {
      const r = await searchPlus(name, { ...DEFAULT_OPTS, aired: kind }, cursor)
      learn(id, r.videos.filter((v) => showKey(showOf(v)) === showKey(name)))
      cursor = r.cursor
      if (!cursor || onePerEpisode(known.get(id)?.videos ?? []).length > MANY) break
    }
  } catch {
    /* compté avec ce qu'on a déjà */
  }
  keepCount(id, more || !!cursor)
}
export const EPISODES = [['1-5', '1 à 5'], ['6-12', '6 à 12'], ['13-25', '13 à 25'], ['26', 'Plus de 25']] as const
export const inRange = (n: number, r: string) => {
  const [a, b] = r.split('-').map(Number)
  return n >= a && n <= (b || Infinity)
}

export function useShow(kind: Aired | undefined, name: string) {
  const id = kind ? showId(kind, name) : ''
  const s = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => known.get(id) ?? NONE,
  )
  useEffect(() => {
    if (kind && name) void loadShow(kind, name)
  }, [id])
  return s
}

/** Durée déjà rencontrée dans une liste d'épisodes. */
const lengths = new Map<string, number>()
export const lengthOf = (id: string) => lengths.get(id) ?? getSeries().flatMap((s) => [s.last, s.next]).find((x) => x?.id === id)?.durationSec ?? 0

/** Série à laquelle appartient une vidéo (épisode entier d'une chaîne retenue). */
export function seriesOf(v: Video | StoredVideo | undefined): { kind: Aired; name: string; id: string } | null {
  if (!v) return null
  // La fiche d'une vidéo arrive souvent sans durée : celle vue dans la liste, sinon un vrai numéro d'épisode suffit.
  const sec = v.durationSec || lengthOf(v.id) || (episodeOf(v) ? 1200 : 0)
  const kind = (['anime_yt', 'serie_yt'] as const).find((k) => isAired({ ...v, durationSec: sec }, k))
  if (!kind) return null
  const name = showOf(v)
  return { kind, name, id: showId(kind, name) }
}
const store = ({ id, title, channelId, channelTitle, thumbnail, durationSec }: StoredVideo): StoredVideo => ({ id, title, channelId, channelTitle, thumbnail, durationSec: durationSec || lengthOf(id) })
/** Retient où j'en suis. `done` : épisode regardé jusqu'au bout. */
export function track(v: Video | StoredVideo, done = false) {
  const s = seriesOf(v)
  if (!s) return
  const old = getSeries().find((x) => x.id === s.id)
  const next = nextEpisode(known.get(s.id)?.videos ?? [], v) ?? (old?.last.id === v.id ? old.next : undefined)
  saveSeries({ ...s, last: store(v), next: next && store(next), done: done ? [...new Set([...(old?.done ?? []), v.id])] : (old?.done ?? []), at: Date.now() })
}
/** L'épisode à lancer pour continuer : le dernier s'il n'est pas fini, sinon le suivant. */
export const toWatch = (s: { last: StoredVideo; next?: StoredVideo; done: string[] }) => (!s.done.includes(s.last.id) ? s.last : s.next && !s.done.includes(s.next.id) ? s.next : undefined)
export { follows, nextEpisode }
