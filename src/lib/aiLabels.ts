// Étiquette « IA » posée par YouTube lui-même (sous la vidéo, et par-dessus les Shorts).
// Elle n'est pas dans les listes : on la demande vidéo par vidéo, juste avant qu'une vignette arrive à l'écran.
// La réponse est réduite aux deux champs utiles (moins de 1 Ko) et le verdict est gardé.
import { useEffect, useSyncExternalStore, type RefObject } from 'react'
import { canUseLocal, localFetch } from './nativeFetch'
import { getSettings } from './storage'

const KEY = 'youfree:aiLabels'
const DAY = 86400_000
const MAX = 3000
const MASK =
  'contents.twoColumnWatchNextResults.results.results.contents.videoPrimaryInfoRenderer.badges.metadataBadgeRenderer(label,accessibilityData),' +
  'engagementPanels.engagementPanelSectionListRenderer.content.structuredDescriptionContentRenderer.items.howThisWasMadeSectionViewModel(bodyHeader,bodyText)'
// Pages d'aide de l'étiquette IA. La même case sert au doublage automatique (15569972), qui n'est pas concerné.
const AI_HELP = /answer\/(15447836|14328491)\b/
const AI_WORDS = /\bmade with ai\b|altered or synthetic|altered or fully generated/i

/* eslint-disable @typescript-eslint/no-explicit-any */
/** La réponse de YouTube dit-elle « fait avec l'IA » ? */
export function readsAsAI(r: any): boolean {
  for (const c of r?.contents?.twoColumnWatchNextResults?.results?.results?.contents ?? [])
    for (const b of c?.videoPrimaryInfoRenderer?.badges ?? []) {
      const m = b?.metadataBadgeRenderer
      if (m && (m.label === 'AI' || AI_WORDS.test(m.accessibilityData?.label ?? ''))) return true
    }
  for (const p of r?.engagementPanels ?? [])
    for (const i of p?.engagementPanelSectionListRenderer?.content?.structuredDescriptionContentRenderer?.items ?? []) {
      const m = i?.howThisWasMadeSectionViewModel
      if (m && (AI_WORDS.test(m.bodyHeader?.content ?? '') || AI_HELP.test(JSON.stringify(m.bodyText ?? '')))) return true
    }
  return false
}

/** id → [date du verdict, 1 = IA]. */
let known: Map<string, [number, 0 | 1]> | undefined
function table() {
  if (known) return known
  try {
    known = new Map(JSON.parse(localStorage.getItem(KEY) || '[]'))
  } catch {
    known = new Map()
  }
  return known
}
const verdict = (id: string) => {
  const v = table().get(id)
  // Une étiquette peut être ajoutée après coup : « pas IA » est revérifié au bout de 3 jours.
  return v && Date.now() - v[0] < (v[1] ? 60 : 3) * DAY ? v[1] : undefined
}
export const isLabelledAI = (id: string) => verdict(id) === 1

let saving: ReturnType<typeof setTimeout> | undefined
function save() {
  clearTimeout(saving)
  saving = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify([...table()].slice(-MAX)))
    } catch {
      /* stockage plein : gardé en mémoire */
    }
  }, 1500)
}

const subs = new Set<() => void>()
let version = 0
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f))
/** Change à chaque vidéo reconnue comme IA : l'écran se met à jour. */
export const useAIVersion = () => useSyncExternalStore(subscribe, () => version)

const queue: string[] = []
const asked = new Set<string>()
let running = 0
let restUntil = 0
async function ask(id: string) {
  const r = await localFetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-fieldmask': MASK },
    // En anglais : les mots de l'étiquette sont les mêmes quel que soit le pays.
    body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20261222.00.00', hl: 'en', gl: getSettings().region } }, videoId: id }),
  })
  if (!r.ok) throw new Error(String(r.status))
  const data = await r.json()
  if (!data?.contents && !data?.engagementPanels) throw new Error('vide')
  const ai = readsAsAI(data)
  table().delete(id)
  table().set(id, [Date.now(), ai ? 1 : 0])
  save()
  if (ai) {
    version++
    subs.forEach((f) => f())
  }
}
function pump() {
  if (Date.now() < restUntil) return
  while (running < 3 && queue.length) {
    const id = queue.shift()!
    running++
    ask(id)
      .catch(() => {
        // YouTube refuse ou hors connexion : on laisse la vidéo et on se repose une minute.
        asked.delete(id)
        restUntil = Date.now() + 60_000
        queue.splice(0).forEach((x) => asked.delete(x))
      })
      .finally(() => {
        running--
        pump()
      })
  }
}
/** Vérifie des vidéos en arrière-plan (jamais deux fois la même). */
export function checkAI(ids: string[]) {
  if (!canUseLocal()) return
  for (const id of ids) {
    if (!/^[\w-]{11}$/.test(id) || asked.has(id) || verdict(id) !== undefined) continue
    asked.add(id)
    queue.push(id)
  }
  pump()
}

/** Vignette : vérifiée un peu avant d'arriver à l'écran. Vrai = à masquer. */
export function useHiddenAI(id: string, ref: RefObject<HTMLElement | null>, off: boolean) {
  useAIVersion()
  const on = !off && !!getSettings().hideAI
  useEffect(() => {
    const el = ref.current
    if (!on || !el || verdict(id) !== undefined) return
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && (io.disconnect(), checkAI([id])), { rootMargin: '700px 300px' })
    io.observe(el)
    return () => io.disconnect()
  }, [id, on, ref])
  return on && isLabelledAI(id)
}
/** Page d'une vidéo : porte-t-elle l'étiquette ? */
export function useAILabel(id: string) {
  useAIVersion()
  useEffect(() => checkAI([id]), [id])
  return isLabelledAI(id)
}
