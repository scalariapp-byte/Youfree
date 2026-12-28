// Plusieurs comptes dans l'appli : chacun a ses goûts, ses playlists, son historique et sa session YouTube.
// Le compte actif reste dans localStorage (le reste de l'appli n'a rien à savoir) ; les autres dorment dans IndexedDB.
import { useSyncExternalStore } from 'react'
import { registerPlugin } from '@capacitor/core'
import { isNative } from './nativeFetch'

export interface Profile {
  /** 'main' : le premier compte. Sert aussi de nom à la session Google. */
  id: string
  name: string
  color: string
  /** Photo choisie : 'yt', 'tk', 'letter' (initiale) ou une image du téléphone (data:). Absent : photo du compte relié. */
  photo?: string
  /** Chaîne YouTube reliée, pour la reconnaître dans la liste. */
  yt?: { name: string; avatar: string; id?: string }
  tk?: { name: string; avatar: string }
}
interface State {
  cur: string
  list: Profile[]
}
export const photoOf = (p: Profile) => {
  if (p.photo === 'letter') return ''
  if (p.photo === 'yt') return p.yt?.avatar ?? ''
  if (p.photo === 'tk') return p.tk?.avatar ?? ''
  return /^data:image\/(jpeg|png|webp);base64,/.test(p.photo ?? '') ? p.photo! : p.yt?.avatar || p.tk?.avatar || ''
}
/** Image du téléphone → carré de 256 px au centre (une vingtaine de Ko, gardée sur l'appareil). */
export async function squarePhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file)
  const side = Math.min(img.width, img.height)
  const c = document.createElement('canvas')
  c.width = c.height = 256
  c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256)
  img.close()
  return c.toDataURL('image/jpeg', 0.85)
}
export const COLORS = ['#0a84ff', '#ff375f', '#30d158', '#ff9f0a', '#bf5af2', '#64d2ff', '#ffd60a', '#ff6961']
const KEY = 'youfree:profiles'
const PENDING = 'youfree:switch'
/** Tout ce qui appartient à une personne. Le reste (caches, lecteur, mises à jour) sert à tous. */
const OWN = ['settings', 'history', 'watchLater', 'subs', 'liked', 'blocked', 'playlists', 'shortsHistory', 'series', 'mylist', 'google', 'tiktok', 'kept', 'ytcookie', 'recentSearches', 'searchOpts', 'shortsOpts', 'seenShorts', 'shortsStock', 'likeQueue', 'likeSynced', 'sync', 'jobs', 'undo', 'myComments', 'topicHits', 'importJobs', 'homeLast', 'homeLast2', 'lastSeen', 'seed1', 'quickStart'].map((k) => 'youfree:' + k)
type Data = Record<string, string>

const Web = registerPlugin<{ use(o: { id: string }): Promise<void>; remove(o: { id: string }): Promise<void> }>('WebLogin')
const webName = (id: string) => (id === 'main' ? '' : id)

function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null') as State | null
    const list = Array.isArray(s?.list) ? s.list.filter((p) => p && /^[a-z0-9]{1,40}$/.test(p.id) && typeof p.name === 'string') : []
    if (list.length) return { cur: list.some((p) => p.id === s!.cur) ? s!.cur : list[0].id, list }
  } catch {
    /* valeur abîmée : un seul compte */
  }
  return { cur: 'main', list: [{ id: 'main', name: 'Moi', color: COLORS[0] }] }
}
let state = load()
const subs = new Set<() => void>()
function save(s: State) {
  state = s
  localStorage.setItem(KEY, JSON.stringify(s))
  subs.forEach((f) => f())
}
export const useProfiles = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  )
export const currentProfile = () => state.list.find((p) => p.id === state.cur)!
export const editProfile = (id: string, patch: Partial<Profile>) => save({ ...state, list: state.list.map((p) => (p.id === id ? { ...p, ...patch, id } : p)) })

function db<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, ko) => {
    const o = indexedDB.open('vidzik-comptes', 1)
    o.onupgradeneeded = () => o.result.createObjectStore('data')
    o.onerror = () => ko(o.error)
    o.onsuccess = () => {
      const t = o.result.transaction('data', mode)
      const r = f(t.objectStore('data'))
      // Réponse donnée quand tout est vraiment enregistré.
      t.oncomplete = () => (o.result.close(), ok(r.result))
      t.onabort = t.onerror = () => (o.result.close(), ko(t.error ?? r.error))
    }
  })
}
const snapshot = (): Data => Object.fromEntries(OWN.flatMap((k) => (localStorage.getItem(k) === null ? [] : [[k, localStorage.getItem(k)!]])))
function put(d: Data) {
  OWN.forEach((k) => localStorage.removeItem(k))
  Object.entries(d).forEach(([k, v]) => OWN.includes(k) && localStorage.setItem(k, v))
}

let busy = false
/** Passe à un autre compte. La page est rechargée : rien de l'ancien compte ne reste en mémoire. */
async function open(id: string, next: Data, list = state.list) {
  if (busy) return
  busy = true
  try {
    const { stopMusic } = await import('./music')
    stopMusic()
    const mine = snapshot()
    await db('readwrite', (s) => s.put(mine, state.cur))
    await db('readwrite', (s) => s.put(next, id))
    if (isNative()) await Web.use({ id: webName(id) })
    // Appli tuée au milieu : l'échange est terminé au prochain lancement.
    localStorage.setItem(PENDING, id)
    try {
      Object.keys(localStorage).filter((k) => k.startsWith('youfree:cache:')).forEach((k) => localStorage.removeItem(k))
      put(next)
      save({ cur: id, list })
    } catch (e) {
      put(mine)
      localStorage.removeItem(PENDING)
      if (isNative()) await Web.use({ id: webName(state.cur) })
      throw e
    }
    localStorage.removeItem(PENDING)
    sessionStorage.clear()
    // Une écriture tardive de l'ancien compte (position de lecture…) n'atteint pas le nouveau.
    Storage.prototype.setItem = () => {}
    Storage.prototype.removeItem = () => {}
    history.replaceState(null, '', location.pathname + '#/')
    location.reload()
  } finally {
    busy = false
  }
}
export async function switchProfile(id: string) {
  if (id === state.cur || !state.list.some((p) => p.id === id)) return
  await open(id, (await db<Data | undefined>('readonly', (s) => s.get(id))) ?? fresh())
}
/** Un compte neuf garde l'apparence et les exclusions ; goûts, listes et session partent de zéro. */
function fresh(): Data {
  const now = snapshot()
  const d: Data = {}
  try {
    const st = JSON.parse(now['youfree:settings'] || '{}')
    d['youfree:settings'] = JSON.stringify({ ...st, interests: [], myChannel: null, notifyChannels: [], onboarded: false, lastBackup: 0 })
  } catch {
    /* réglages par défaut */
  }
  for (const k of ['youfree:blocked', 'youfree:seed1']) if (now[k]) d[k] = now[k]
  d['youfree:quickStart'] = '1'
  return d
}
export function addProfile(name: string, color: string, photo?: string) {
  const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  return open(id, fresh(), [...state.list, { id, name, color, photo }])
}
export async function removeProfile(id: string) {
  if (id === state.cur || id === 'main') return
  await db('readwrite', (s) => s.delete(id))
  if (isNative()) await Web.remove({ id }).catch(() => {})
  save({ ...state, list: state.list.filter((p) => p.id !== id) })
}
/** Au lancement : termine un changement de compte interrompu. Vrai si la page va se recharger. */
export async function resumeSwitch() {
  const asked = localStorage.getItem(PENDING)
  if (!asked) return false
  // Compte pas encore inscrit dans la liste (création coupée) : on rend ses données au compte d'avant.
  const id = state.list.some((p) => p.id === asked) ? asked : state.cur
  const d = await db<Data | undefined>('readonly', (s) => s.get(id)).catch(() => undefined)
  localStorage.removeItem(PENDING)
  if (!d) return false
  put(d)
  if (isNative()) await Web.use({ id: webName(id) }).catch(() => {})
  save({ ...state, cur: id })
  location.reload()
  return true
}
/** Lancement court du nouveau compte (goûts, puis connexion YouTube). */
export const isQuickStart = () => localStorage.getItem('youfree:quickStart') === '1'
export const endQuickStart = () => localStorage.removeItem('youfree:quickStart')
