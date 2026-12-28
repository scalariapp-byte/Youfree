// Réserve de Shorts : les suivants, pas encore vus, sont gardés d'une visite à l'autre.
// À l'ouverture, le premier s'affiche tout de suite et la suite se charge pendant qu'on le regarde.
import { onlyLang } from './i18n'
import { isSlow } from './net'
import { getSettings } from './storage'
import { getVideoStreams } from './stream'
import { applyFilters, getShorts, isAvailable, wantedInterests, type Video } from './youtube'

const KEY = 'youfree:shortsStock'
const SEEN = 'youfree:seenShorts'
/** Au-delà, la réserve ne reflète plus rien de récent. */
const OLD = 3 * 86400_000
/** Goûts ou langue changés : la réserve ne correspond plus. */
const taste = () => {
  const s = getSettings()
  return `${s.lang}:${s.region}:${s.animeOnly ? 'anime!' : ''}${s.interests.join('.')}`
}
const read = <T,>(k: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null')
  } catch {
    return null
  }
}

export function shortsStock(): Video[] {
  const r = read<{ taste?: string; at?: number; list?: Video[] }>(KEY)
  if (!r || r.taste !== taste() || Date.now() - (r.at ?? 0) > OLD || !Array.isArray(r.list)) return []
  const seen = new Set(read<string[]>(SEEN) ?? [])
  const list = applyFilters(r.list.filter((v) => v?.id && !seen.has(v.id)))
  return list.length ? onlyLang(list, getSettings().lang, 1) : []
}

export function keepShorts(list: Video[]) {
  if (!list.length) return
  try {
    localStorage.setItem(KEY, JSON.stringify({ taste: taste(), at: Date.now(), list: list.slice(0, 20).map((v) => ({ ...v, description: (v.description ?? '').slice(0, 300) })) }))
  } catch {
    /* stockage plein */
  }
}

/** Prépare la lecture (adresses des flux) des Shorts donnés, sans télécharger la vidéo. */
export const readyShorts = (list: Video[]) => list.forEach((v) => void getVideoStreams(v.id).catch(() => {}))

/** Peu après le démarrage : réserve remplie si elle est vide, et les deux premiers Shorts prêts à être lus. */
export async function warmShorts() {
  if (!isAvailable() || !getSettings().showShorts || !getSettings().onboarded || isSlow()) return
  let list = shortsStock()
  if (list.length < 2) {
    const pool = wantedInterests(getSettings().interests).sort(() => Math.random() - 0.5)
    const r = await getShorts(pool[0])
    keepShorts(onlyLang(r.videos, getSettings().lang))
    list = shortsStock()
  }
  if (!isSlow()) readyShorts(list.slice(0, 2))
}
