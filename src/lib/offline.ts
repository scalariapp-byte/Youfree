// Musique hors ligne : la piste audio est téléchargée par le téléphone (couche native, par morceaux)
// et rangée dans la mémoire de l'appli (IndexedDB). Lecture sans connexion.
import { useSyncExternalStore } from 'react'
import { range } from './blobAudio'
import { getStreams } from './stream'
import { isNative } from './nativeFetch'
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
      rej(e?.name === 'QuotaExceededError' ? new Error('mémoire du téléphone pleine') : e ?? new Error('enregistrement interrompu'))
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
    saved = Object.fromEntries(all.map((x) => [x.id, { track: x.track, size: x.size }]))
    emit()
  } catch {
    /* IndexedDB indisponible */
  }
})()

export const isOffline = (id: string) => !!saved[id]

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
export async function saveOffline(t: PlaylistTrack) {
  if (saved[t.id] || progress[t.id] !== undefined) return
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
        await tx('readwrite', (st) => st.put({ id: t.id, blob, track: t, size: blob.size, at: Date.now() } satisfies Saved))
        saved = { ...saved, [t.id]: { track: t, size: blob.size } }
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
          await tx('readwrite', (st) => st.put({ id: t.id, blob, track: t, size: blob.size, at: Date.now() } satisfies Saved))
          saved = { ...saved, [t.id]: { track: t, size: blob.size } }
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

/** Télécharge plusieurs titres, deux à la fois. */
export async function saveAllOffline(list: PlaylistTrack[]) {
  const todo = list.filter((t) => !saved[t.id])
  let i = 0
  let fails = 0
  const worker = async () => {
    while (i < todo.length) {
      const t = todo[i++]
      await saveOffline(t).catch(() => fails++)
    }
  }
  await Promise.all([worker(), worker()])
  if (fails) window.dispatchEvent(new CustomEvent('youfree:toast', { detail: `${fails} titre(s) non téléchargé(s) : ${lastOfflineError}` }))
}

export async function removeOffline(id: string) {
  await tx('readwrite', (s) => s.delete(id)).catch(() => {})
  const u = urls.get(id)
  if (u) URL.revokeObjectURL(u)
  urls.delete(id)
  const { [id]: _drop, ...rest } = saved
  void _drop
  saved = rest
  emit()
}

export const offlineSize = () => Object.values(saved).reduce((a, x) => a + x.size, 0)
