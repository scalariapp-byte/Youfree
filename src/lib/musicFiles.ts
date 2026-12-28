// Copie des musiques hors ligne dans « Musique/Youfree/Artiste/ » : visibles dans les fichiers du téléphone et les autres lecteurs.
import { useSyncExternalStore } from 'react'
import { registerPlugin } from '@capacitor/core'
import { getSettings, type PlaylistTrack } from './storage'
import { toast } from './toast'
import { DEVICE } from './nativeFetch'

interface FilesPlugin {
  saveAudio(o: { job: string; data: string; first: boolean; last: boolean; mime?: string; title?: string; artist?: string }): Promise<{ uri?: string }>
  missingAudio(o: { uris: string[] }): Promise<{ missing: string[] }>
  deleteAudio(o: { uri: string }): Promise<void>
}
const Files = registerPlugin<FilesPlugin>('YoutmusicDownloader')

const KEY = 'youfree:musicFiles'
let files: Record<string, string> = {}
try {
  files = JSON.parse(localStorage.getItem(KEY) || '{}') ?? {}
} catch {
  /* liste abîmée : les titres seront recopiés */
}
export interface FilesState {
  files: Record<string, string>
  /** Copie de tous les titres en cours. */
  busy: { done: number; total: number } | null
}
let state: FilesState = { files, busy: null }
const subs = new Set<() => void>()
const set = (p: Partial<FilesState>) => {
  state = { ...state, ...p }
  if (p.files) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state.files))
    } catch {
      /* stockage plein */
    }
  }
  subs.forEach((f) => f())
}
export const useMusicFiles = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  )

/** Multiple de 3 : chaque morceau est un base64 complet. */
const PIECE = 3 << 18
const b64 = (b: Blob) =>
  new Promise<string>((ok, ko) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result).split(',')[1] ?? '')
    r.onerror = () => ko(new Error('titre illisible'))
    r.readAsDataURL(b)
  })
let jobs = 0
let era = 0
async function copy(t: PlaylistTrack, blob: Blob) {
  const job = `${Date.now()}${++jobs}`
  const me = era
  let uri: string | undefined
  for (let at = 0; at < blob.size; at += PIECE) {
    const last = at + PIECE >= blob.size
    const r = await Files.saveAudio({ job, data: await b64(blob.slice(at, at + PIECE)), first: at === 0, last, ...(last && { mime: blob.type, title: t.title, artist: t.artist.split(/, | & /)[0] }) })
    uri = r.uri
  }
  if (!uri) throw new Error('titre vide')
  // Tout a été supprimé pendant la copie.
  if (me !== era) return void (await Files.deleteAudio({ uri }).catch(() => {}))
  set({ files: { ...state.files, [t.id]: uri } })
}

let told = false
/** Après un téléchargement : la copie suit si le réglage est actif. Un échec laisse le titre écoutable dans l'appli. */
export async function autoCopy(t: PlaylistTrack, blob: Blob) {
  if (!getSettings().musicFiles || state.files[t.id]) return
  try {
    await copy(t, blob)
  } catch (e) {
    if (!told) toast(`Titre gardé dans l’appli, mais pas copié dans tes fichiers : ${(e as Error).message}`)
    told = true
  }
}

/** Oublie les fichiers supprimés depuis une autre appli. */
export async function checkFiles() {
  const uris = Object.values(state.files)
  if (!uris.length) return
  const { missing } = await Files.missingAudio({ uris })
  if (!missing.length) return
  const gone = new Set(missing)
  set({ files: Object.fromEntries(Object.entries(state.files).filter(([, u]) => !gone.has(u))) })
}

let stop = false
export const stopCopy = () => void (stop = true)
/** Copie les titres déjà enregistrés, un par un. */
export async function copyAll(list: PlaylistTrack[], blobOf: (id: string) => Promise<Blob | undefined>) {
  if (state.busy) return
  stop = false
  set({ busy: { done: 0, total: 0 } })
  let ok = 0
  let error = ''
  try {
    await checkFiles().catch(() => {})
    const todo = list.filter((t) => !state.files[t.id])
    for (let i = 0; i < todo.length && !stop; i++) {
      set({ busy: { done: i, total: todo.length } })
      try {
        const b = await blobOf(todo[i].id)
        // Retiré ou copié entre-temps.
        if (!b || state.files[todo[i].id]) continue
        await copy(todo[i], b)
        ok++
      } catch (e) {
        error = (e as Error).message
        if (/ENOSPC|space/i.test(error)) {
          error = `mémoire du ${DEVICE} pleine`
          break
        }
      }
    }
  } finally {
    set({ busy: null })
  }
  toast(`${ok} titre${ok > 1 ? 's' : ''} copié${ok > 1 ? 's' : ''} dans Musique/Youfree${error ? ` · ${error}` : ''}`)
}

/** Supprime toutes les copies de Musique/Youfree. Renvoie le nombre de fichiers qu'Android a refusé de supprimer. */
export async function dropAllFiles() {
  era++
  stop = true
  const all = Object.entries(state.files)
  if (!all.length) return 0
  const uris = all.map(([, u]) => u)
  for (const uri of uris) await Files.deleteAudio({ uri }).catch(() => {})
  const gone = new Set((await Files.missingAudio({ uris })).missing)
  // Ceux qui restent sont gardés en mémoire : on pourra réessayer.
  set({ files: Object.fromEntries(Object.entries(state.files).filter(([, u]) => !gone.has(u))) })
  return uris.length - gone.size
}

/** Titre retiré du téléphone : son fichier aussi. */
export async function dropFile(id: string) {
  const uri = state.files[id]
  if (!uri) return
  const { [id]: _drop, ...rest } = state.files
  void _drop
  set({ files: rest })
  await Files.deleteAudio({ uri }).catch(() => {})
}
