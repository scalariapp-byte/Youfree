// Musique hors ligne : la piste audio est téléchargée par le téléphone (couche native, par morceaux)
// et rangée dans la mémoire de l'appli (IndexedDB). Lecture sans connexion.
import { useSyncExternalStore } from 'react'
import { range } from './blobAudio'
import { getStreams } from './stream'
import { DEVICE, isNative } from './nativeFetch'
import { autoCopy, dropAllFiles, dropFile } from './musicFiles'
import type { PlaylistTrack } from './storage'

interface Saved {
  id: string
  blob: Blob
  track: PlaylistTrack
  size: number
  at: number
}

const DB = 'youfree-offline'
let dbp: Promise<IDBDatabase> | null = null
function db() {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => r.result.createObjectStore('tracks', { keyPath: 'id' })
      r.onsuccess = () => res(r.result)
      r.onerror = () => ((dbp = null), rej(r.error)) // réessayé au prochain appel
    })
  return dbp
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db()
  return new Promise((res, rej) => {
    const t = d.transaction('tracks', mode)
    const r = f(t.objectStore('tracks'))
    // Fin de la transaction, pas de la demande : mémoire pleine, le titre était dit « enregistré » puis perdu.
    t.oncomplete = () => res(r.result)
    t.onabort = t.onerror = () => {
      const e = t.error ?? r.error
      rej(e?.name === 'QuotaExceededError' ? new Error(`mémoire du ${DEVICE} pleine`) : e ?? new Error('enregistrement interrompu'))
    }
  })
}

// État partagé : titres enregistrés et téléchargements en cours (pourcentage).
let saved: Record<string, { track: PlaylistTrack; size: number }> = {}
let progress: Record<string, number> = {}
let snap = { saved, progress }
const subs = new Set<() => void>()
const emit = () => ((snap = { saved, progress }), subs.forEach((f) => f()))
export const useOffline = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => snap,
  )

export const offlineReady = (async () => {
  try {
    const all = await tx<Saved[]>('readonly', (s) => s.getAll() as IDBRequest<Saved[]>)
    // Téléphone restauré depuis une sauvegarde : la liste revient sans le son. Ces titres redeviennent à télécharger.
    const heard = (x: Saved) => x.blob.slice(0, 1).arrayBuffer().then(() => true, () => false)
    if (all.length && !(await heard(all[0]))) {
      const ok = await Promise.all(all.map(heard))
      all.splice(0, all.length, ...all.filter((_, i) => ok[i]))
    }
    saved = Object.fromEntries(all.map((x) => [x.id, { track: x.track, size: x.size }]))
    emit()
  } catch {
    /* IndexedDB indisponible */
  }
})()

export const isOffline = (id: string) => !!saved[id]

export const offlineBlob = async (id: string) => (await tx<Saved | undefined>('readonly', (s) => s.get(id) as IDBRequest<Saved | undefined>))?.blob

const urls = new Map<string, string>()
/** URL locale d'un titre enregistré (ou null). */
export async function offlineUrl(id: string): Promise<string | null> {
  if (!saved[id]) return null
  if (urls.has(id)) return urls.get(id)!
  const x = await tx<Saved | undefined>('readonly', (s) => s.get(id) as IDBRequest<Saved | undefined>).catch(() => undefined)
  if (!x) return null
  const u = URL.createObjectURL(x.blob)
  urls.set(id, u)
  return u
}

const CHUNK = 1 << 20
export let lastOfflineError = ''

/** Un morceau, réessayé 3 fois (réseau mobile instable). */
async function chunk(url: string, from: number, to: number) {
  let err: unknown
  for (let i = 0; i < 3; i++) {
    try {
      return await range(url, from, to)
    } catch (e) {
      err = e
      await new Promise((r) => setTimeout(r, 600 * (i + 1)))
    }
  }
  throw err
}

/** Télécharge une piste entière ; s'arrête quand un morceau revient plus court (taille inconnue). */
async function fetchWhole(url: string, onPct: (p: number) => void) {
  const first = await chunk(url, 0, CHUNK - 1)
  if (!first.bytes.length) throw new Error('réponse vide')
  // Le serveur a renvoyé le fichier entier d'un coup (pas de découpage).
  if (first.status === 200) return [first.bytes]
  const parts: Uint8Array[] = [first.bytes]
  let done = first.bytes.length
  const known = first.total > first.bytes.length
  const total = known ? first.total : Infinity
  while (done < total && (known || parts[parts.length - 1].length >= CHUNK)) {
    const r = await chunk(url, done, (known ? Math.min(done + CHUNK, total) : done + CHUNK) - 1)
    if (!r.bytes.length) break
    parts.push(r.bytes)
    done += r.bytes.length
    if (known) onPct(Math.round((done / total) * 100))
  }
  if (known && done < total) throw new Error(`incomplet (${done}/${total})`)
  return parts
}

/** Vérifie que le téléphone sait lire le fichier avant de le ranger. */
function playable(blob: Blob) {
  return new Promise<boolean>((ok) => {
    const el = new Audio()
    const u = URL.createObjectURL(blob)
    const end = (v: boolean) => (URL.revokeObjectURL(u), ok(v))
    el.onloadedmetadata = () => end(true)
    el.onerror = () => end(false)
    setTimeout(() => end(true), 6000)
    el.src = u
  })
}

/** Télécharge un titre (audio seul, ~130 kbit/s) pour l'écouter hors ligne. */
const live = new Map<string, Promise<void>>()
/** Déjà en cours : on attend le même téléchargement, avec son vrai résultat. */
export function saveOffline(t: PlaylistTrack): Promise<void> {
  if (!live.has(t.id)) live.set(t.id, fetchTrack(t).finally(() => live.delete(t.id)))
  return live.get(t.id)!
}
/** Change quand tout est supprimé : un téléchargement commencé avant ne revient pas. */
let era = 0
async function store(t: PlaylistTrack, blob: Blob, me: number) {
  if (me !== era) return
  await tx('readwrite', (st) => st.put({ id: t.id, blob, track: t, size: blob.size, at: Date.now() } satisfies Saved))
  if (me !== era) return void (await tx('readwrite', (st) => st.delete(t.id)))
  saved = { ...saved, [t.id]: { track: t, size: blob.size } }
  await autoCopy(t, blob)
}
async function fetchTrack(t: PlaylistTrack) {
  if (saved[t.id]) return
  const me = era
  if (!isNative()) throw new Error('Téléchargement possible seulement dans l’appli Android')
  progress = { ...progress, [t.id]: 0 }
  emit()
  const errors: string[] = []
  try {
    const { getStreamsOther } = await import('./stream')
    const viaHls = async (hlsUrl?: string) => {
      if (!hlsUrl) return false
      try {
        const { downloadHlsAudio } = await import('./hls')
        const { getSettings } = await import('./storage')
        const blob = await downloadHlsAudio(hlsUrl, getSettings().lang, false, (pct) => ((progress = { ...progress, [t.id]: pct }), emit()))
        if (!(await playable(blob))) throw new Error(`fichier illisible (${blob.type})`)
        await store(t, blob, me)
        lastOfflineError = ''
        return true
      } catch (e) {
        errors.push(`HLS : ${(e as Error).message}`)
        progress = { ...progress, [t.id]: 0 }
        emit()
        return false
      }
    }
    // Flux HLS : servi sans jeton anti-robot (les pistes audio directes sans jeton renvoient 403).
    const s0 = await getStreams(t.id)
    if (!s0.client.includes('jeton') && (await viaHls(s0.hlsRaw))) return
    const tried = new Set<string>()
    // Toutes les pistes audio du premier client, puis celles d'un autre client si besoin.
    for (let round = 0; round < 2; round++) {
      const s = round === 0 ? await getStreams(t.id) : await getStreamsOther(t.id, (await getStreams(t.id)).client).catch((e) => (errors.push((e as Error).message), null))
      if (!s) break
      if (round === 1 && (await viaHls(s.hlsRaw))) return
      const cands = s.formats
        .filter((x) => x.audio && !x.video && !x.aiDub && !tried.has(x.url))
        .sort((x, y) => Number(!!y.original) - Number(!!x.original) || (/mp4/.test(y.mime) ? 1 : 0) - (/mp4/.test(x.mime) ? 1 : 0) || Math.abs(x.bitrate - 130000) - Math.abs(y.bitrate - 130000))
      // Dernier recours : format vidéo+son (plus lourd mais lisible partout).
      cands.push(...s.formats.filter((x) => x.audio && x.video && !tried.has(x.url)).sort((a, b) => a.height - b.height).slice(0, 1))
      for (const f of cands.slice(0, 3)) {
        tried.add(f.url)
        try {
          const parts = await fetchWhole(f.url, (pct) => ((progress = { ...progress, [t.id]: pct }), emit()))
          const blob = new Blob(parts as BlobPart[], { type: f.mime.split(';')[0] })
          if (!(await playable(blob))) throw new Error(`fichier illisible (${f.mime.split(';')[0]})`)
          await store(t, blob, me)
          lastOfflineError = ''
          return
        } catch (e) {
          errors.push(`${s.client} ${f.mime.split(';')[0]} ${Math.round(f.bitrate / 1000)}k : ${(e as Error).message}`)
          progress = { ...progress, [t.id]: 0 }
          emit()
        }
      }
    }
    lastOfflineError = errors.join(' · ') || 'aucune piste audio'
    try {
      ;(await import('./log')).log('hors ligne', `${t.id} échec : ${lastOfflineError}`)
    } catch {
      /* journal indisponible */
    }
    throw new Error(`Téléchargement impossible : ${lastOfflineError}`)
  } finally {
    const { [t.id]: _drop, ...rest } = progress
    void _drop
    progress = rest
    emit()
  }
}

// ---------- File d'attente : gardée sur le téléphone, elle reprend toute seule à la réouverture de l'appli.
const QUEUE = 'youfree:dlq'
interface Queue {
  list: PlaylistTrack[]
  total: number
  /** Commencée en Wi-Fi : attend le Wi-Fi plutôt que de vider le forfait. */
  wifi: boolean
  fails: number
}
let queue: Queue | null = null
let why = ''
let running = false
/** Change à chaque arrêt ou reprise : les anciens téléchargeurs s'arrêtent d'eux-mêmes. */
let turn = 0
const keep = () => {
  try {
    if (queue) localStorage.setItem(QUEUE, JSON.stringify(queue))
    else localStorage.removeItem(QUEUE)
  } catch {
    /* stockage plein : la file continue tant que l'appli est ouverte */
  }
}
const tell = (detail: string) => void window.dispatchEvent(new CustomEvent('youfree:toast', { detail }))
/** Forfait mobile en cours d'utilisation (inconnu : non). */
export const onMobileData = () => (navigator as { connection?: { type?: string } }).connection?.type === 'cellular'
export interface QueueState {
  left: number
  total: number
  /** En pause : pourquoi. Vide : en cours. */
  why: string
}
let shown: QueueState | null = null
function show() {
  shown = queue ? { left: queue.list.length, total: queue.total, why } : null
  emit()
}
export const useQueue = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => shown,
  )
function pause(reason: string) {
  why = reason
  running = false
  turn++
  show()
}
/** Télécharge plusieurs titres, deux à la fois, à la suite de ceux déjà demandés. */
export async function saveAllOffline(list: PlaylistTrack[]) {
  if (!isNative()) return tell('Téléchargement possible seulement dans l’appli Android')
  await offlineReady
  const have = new Set(queue?.list.map((t) => t.id))
  const add = list.filter((t) => !saved[t.id] && !have.has(t.id) && have.add(t.id))
  if (!add.length && !queue) return
  // Demandé sur le forfait : l'accord vaut pour toute la file.
  const wifi = !onMobileData()
  queue = queue ? { ...queue, list: [...queue.list, ...add], total: queue.total + add.length, wifi: queue.wifi && wifi } : { list: add, total: add.length, wifi, fails: 0 }
  keep()
  void navigator.storage?.persist?.().catch(() => {})
  await resumeQueue()
}
export async function resumeQueue() {
  if (running || !queue) return
  if (!navigator.onLine) return pause('Pas de connexion internet')
  if (queue.wifi && onMobileData()) return pause('En attente du Wi-Fi')
  running = true
  why = ''
  const me = ++turn
  show()
  let bad = 0
  const busy = new Set<string>()
  const failed = new Set<string>()
  const worker = async () => {
    while (me === turn && queue) {
      const t = queue.list.find((x) => !busy.has(x.id))
      if (!t) return
      busy.add(t.id)
      let error = ''
      if (!saved[t.id]) await saveOffline(t).then(() => void (bad = 0), (e: Error) => void (error = e.message))
      if (me !== turn || !queue) return
      if (error) {
        // Le titre n'y est pour rien : il reste dans la file, en pause.
        if (!navigator.onLine) return pause('Pas de connexion internet')
        if (/pleine/.test(error)) return pause(`Mémoire du ${DEVICE} pleine`)
        if (++bad >= 6) return pause('YouTube refuse pour l’instant : reprends dans quelques minutes')
        // Premier échec : un second essai, après les autres.
        if (!failed.has(t.id)) {
          failed.add(t.id)
          busy.delete(t.id)
          queue = { ...queue, list: [...queue.list.filter((x) => x.id !== t.id), t] }
          continue
        }
      }
      queue = { ...queue, list: queue.list.filter((x) => x.id !== t.id), fails: queue.fails + (error ? 1 : 0) }
      keep()
      show()
      if (queue.wifi && onMobileData()) return pause('En attente du Wi-Fi')
    }
  }
  await Promise.all([worker(), worker()])
  if (me !== turn || !queue) return
  running = false
  const { total, fails } = queue
  queue = null
  keep()
  show()
  tell(fails ? `${fails} titre(s) non téléchargé(s) : ${lastOfflineError}` : `${total} titre${total > 1 ? 's' : ''} enregistré${total > 1 ? 's' : ''} sur le ${DEVICE}`)
}
export const pauseQueue = () => queue && pause('En pause')
/** Les titres déjà enregistrés restent ; ceux en attente sont oubliés. */
export function cancelQueue() {
  queue = null
  running = false
  why = ''
  turn++
  keep()
  show()
}
/** À l'ouverture de l'appli, et quand le réseau revient. */
export async function startQueue() {
  if (!isNative() || queue) return
  try {
    const q = JSON.parse(localStorage.getItem(QUEUE) || 'null') as Queue | null
    if (!q || !Array.isArray(q.list)) return
    const list = q.list.filter((t) => /^[\w-]{11}$/.test(t?.id ?? ''))
    if (!list.length) return keep()
    queue = { list, total: Math.max(Number(q.total) || 0, list.length), wifi: q.wifi !== false, fails: Number(q.fails) || 0 }
  } catch {
    return
  }
  show()
  await offlineReady
  await resumeQueue()
}
const back = () => {
  if (queue && !running && (why === 'Pas de connexion internet' || why === 'En attente du Wi-Fi')) void resumeQueue()
}
window.addEventListener('online', back)
;(navigator as { connection?: EventTarget }).connection?.addEventListener?.('change', back)

export async function removeOffline(id: string) {
  await dropFile(id)
  await tx('readwrite', (s) => s.delete(id)).catch(() => {})
  const u = urls.get(id)
  if (u) URL.revokeObjectURL(u)
  urls.delete(id)
  const { [id]: _drop, ...rest } = saved
  void _drop
  saved = rest
  emit()
}

/** Supprime toutes les musiques du téléphone, copies comprises, et arrête les téléchargements. Les playlists restent. */
export async function removeAllOffline() {
  era++
  cancelQueue()
  await tx('readwrite', (s) => s.clear())
  urls.forEach((u) => URL.revokeObjectURL(u))
  urls.clear()
  saved = {}
  emit()
  return dropAllFiles()
}

export const offlineSize = () => Object.values(saved).reduce((a, x) => a + x.size, 0)
