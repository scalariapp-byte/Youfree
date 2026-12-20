import { DEFAULT_OPTS, type SearchOpts } from './searchPlus'
import type { SearchCursor, Video } from './youtube'

type Page = { videos: Video[]; cursor?: SearchCursor }
const cache = new Map<string, { at: number; p: Promise<Page> }>()
const TTL = 10 * 60_000
const key = (q: string, o: SearchOpts) => JSON.stringify([q.trim().toLowerCase(), o])

/** Première page d'une recherche, gardée 10 min : un retour ou une recherche déjà préchargée est instantané. */
export function cachedSearch(q: string, o: SearchOpts): Promise<Page> {
  const k = key(q, o)
  const hit = cache.get(k)
  if (hit && Date.now() - hit.at < TTL) return hit.p
  const p = import('./youtube').then((m) => m.searchPlus(q, o))
  p.catch(() => cache.delete(k))
  cache.set(k, { at: Date.now(), p })
  if (cache.size > 40) cache.delete(cache.keys().next().value as string)
  return p
}

/** Les filtres de recherche enregistrés (mêmes que la page Recherche). */
export function savedSearchOpts(): SearchOpts {
  try {
    return { ...DEFAULT_OPTS, ...JSON.parse(localStorage.getItem('youfree:searchOpts') || '{}') }
  } catch {
    return DEFAULT_OPTS
  }
}

/** Les filtres de la rangée de Shorts : ceux de la recherche, en mode Shorts. */
export const shortsOf = (o: SearchOpts): SearchOpts => ({ ...o, kind: 'shorts', duration: 'all' })

/** Précharge vidéos + Shorts pendant la saisie : les résultats sont prêts à la validation. */
export function prefetchSearch(q: string) {
  if (q.trim().length < 3 || /^https?:|youtu/.test(q)) return
  const o = savedSearchOpts()
  cachedSearch(q, o).catch(() => {})
  if (o.kind !== 'shorts') cachedSearch(q, shortsOf(o)).catch(() => {})
}
