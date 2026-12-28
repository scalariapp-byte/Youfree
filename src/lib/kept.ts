// Publications gardées sans compte (TikTok, Instagram) : rangées sur l'appareil, rien n'est envoyé aux sites.
import { useSyncExternalStore } from 'react'
import { getSettings } from './storage'

export interface Kept {
  net: 'tiktok' | 'instagram'
  id: string
  kind: 'video' | 'photo' | 'reel'
  user: string
  title: string
  img: string
  at: number
}
const KEY = 'youfree:kept'
const MAX = 300
/** Tout vient d'une page web : chaque champ est vérifié. */
export function readKept(v: unknown, net?: unknown, now = Date.now()): Kept | null {
  const o = v as Record<string, unknown>
  if (!o || typeof o !== 'object') return null
  const s = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '')
  const n = net ?? o.net
  const id = s(o.id, 60)
  if (!(n === 'tiktok' ? /^\d{8,25}$/ : n === 'instagram' ? /^[\w-]{5,60}$/ : /^$/).test(id) || !id) return null
  const user = s(o.user, 40)
  const img = typeof o.img === 'string' && o.img.length < 40_000 && (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(o.img) || /^https:\/\/[^\s"'<>]+$/.test(o.img)) ? o.img : ''
  return { net: n as Kept['net'], id, kind: o.kind === 'photo' ? 'photo' : o.kind === 'reel' ? 'reel' : 'video', user: /^[\w.]+$/.test(user) ? user : '', title: s(o.title, 160), img, at: typeof o.at === 'number' ? o.at : now }
}
let list: Kept[] = (() => {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(l) ? l.flatMap((x) => readKept(x) ?? []) : []
  } catch {
    return []
  }
})()
const subs = new Set<() => void>()
function save(l: Kept[]) {
  list = l.slice(0, MAX)
  // Mémoire pleine : les plus anciennes perdent leur image, jamais leur place.
  for (const n of [MAX, 60, 0]) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list.map((k, i) => (i < n ? k : { ...k, img: '' }))))
      break
    } catch {
      /* plein */
    }
  }
  subs.forEach((f) => f())
}
export const keptIds = (net: string) => list.filter((k) => k.net === net).map((k) => k.id)
export const dropKept = (k: Kept) => save(list.filter((x) => x.net !== k.net || x.id !== k.id))
/** Cœurs touchés dans la page depuis la dernière lecture. Rend vrai si la liste a changé. */
export function takeKept(net: 'tiktok' | 'instagram', json: string) {
  let l: unknown
  try {
    l = JSON.parse(json)
  } catch {
    return false
  }
  if (!Array.isArray(l) || !l.length) return false
  let next = list
  for (const o of l.slice(0, 50)) {
    const k = readKept({ ...o, at: undefined }, net)
    if (!k) continue
    next = next.filter((x) => x.net !== net || x.id !== k.id)
    if (o.on === true) next = [k, ...next]
  }
  save(next)
  return true
}
/** Un réseau rangé hors de la barre n'est nommé nulle part. */
export const useKept = (net?: string) => {
  const l = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => list,
  )
  const off = getSettings().discreet?.net
  return l.filter((k) => (net ? k.net === net : k.net !== off))
}
export const keptPath = (k: Kept) => `/social/${k.net}?p=${encodeURIComponent(k.net === 'tiktok' ? `@${k.user || 'u'}/${k.kind === 'photo' ? 'photo' : 'video'}/${k.id}` : `reel/${k.id}/`)}`
