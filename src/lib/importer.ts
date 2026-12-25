// Import de playlists (Spotify, CSV, YouTube) : chaque titre est cherché sur YouTube Music et rangé dans une playlist de l'appli.
// L'import en cours est gardé sur le téléphone : appli fermée ou réseau coupé, il reprend où il en était.
import { useSyncExternalStore } from 'react'
import { registerPlugin } from '@capacitor/core'
import type { Track } from './innertube'
import { isNative, localFetch } from './nativeFetch'
import { getPlaylists, updatePlaylist, upsertPlaylist, type PlaylistTrack } from './storage'
import { filterTracks } from './topics'
import { toast } from './toast'

/** Titre à retrouver : nom, artistes, durée en secondes (0 si inconnue). */
export type Wanted = [title: string, artist: string, sec: number]
export interface ListIn {
  src: string
  name: string
  tracks: Wanted[]
}
interface Job extends ListIn {
  /** Titres déjà traités. */
  at: number
  pid: string
}
export interface ImportState {
  jobs: Job[]
  running: boolean
  error: string
}

const KEY = 'youfree:importJobs'
const load = (): Job[] => {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(l) ? l.filter((j) => j && Array.isArray(j.tracks) && typeof j.pid === 'string') : []
  } catch {
    return []
  }
}
let state: ImportState = { jobs: load(), running: false, error: '' }
const subs = new Set<() => void>()
function set(p: Partial<ImportState>) {
  state = { ...state, ...p }
  if (p.jobs) {
    try {
      if (p.jobs.length) localStorage.setItem(KEY, JSON.stringify(p.jobs))
      else localStorage.removeItem(KEY)
    } catch {
      /* stockage plein : l'import continue tant que l'appli reste ouverte */
    }
  }
  subs.forEach((f) => f())
}
export const useImport = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => state)

// ---- Retrouver un titre

const VERSION = /\b(live|remix|karaok[eé]|instrumental|cover|acoustic|acoustique|sped up|slowed|nightcore|8d|reprise|en concert|remixed)\b/i
const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/\((?:feat|ft|with|avec)[^)]*\)|\[[^\]]*\]|\b(?:feat|ft)\.? .*$/g, ' ')
      .replace(/ - .*(?:remaster|version|edit|mono|stereo|from|bande originale|soundtrack).*$/g, ' ')
      .match(/[\p{L}\p{N}]+/gu) ?? [],
  )
const common = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x)).length
export const seconds = (d?: string) => (d && /^\d+(:\d+)+$/.test(d.trim()) ? d.trim().split(':').reduce((a, x) => a * 60 + Number(x), 0) : 0)

/** Ressemblance entre le titre voulu et un résultat (≥ 0,6 : c'est lui). */
export function score([title, artist, sec]: Wanted, t: Pick<Track, 'title' | 'artist' | 'duration'>) {
  const a = words(title)
  const b = words(t.title)
  const same = a.size && b.size ? common(a, b) / Math.max(a.size, Math.min(b.size, a.size + 3)) : Number(title.trim().toLowerCase() === t.title.trim().toLowerCase())
  const who = words(artist)
  const by = words(t.artist)
  const said = words(t.title)
  // Un seul des artistes suffit, mais son nom doit être complet. Cité seulement dans le titre : souvent une reprise.
  const artistOk = !who.size ? 0.5 : Math.max(...artist.split(/[,&;]/).map((x) => words(x)).filter((x) => x.size).map((x) => Math.max(common(x, by), common(x, said) * 0.5) / x.size), 0)
  const d = sec && seconds(t.duration) ? Math.abs(sec - seconds(t.duration)) : -1
  const time = d < 0 ? 0 : d <= 5 ? 0.1 : d > 40 ? -0.25 : 0
  const other = VERSION.test(title) === VERSION.test(t.title) ? 0 : -0.3
  // Aucun des artistes : une reprise du même nom, jamais le bon titre.
  if (who.size && !artistOk) return 0
  return same * 0.55 + artistOk * 0.4 + time + other
}

export async function find(w: Wanted): Promise<{ hit: PlaylistTrack | null; blocked: boolean }> {
  const { musicSearch } = await import('./innertube')
  const clean = w[0].replace(/\s*[([](?:feat|ft|with|avec)[^)\]]*[)\]]/gi, '').replace(/ - .*(?:remaster|version|edit|mono|stereo|from|bande originale|soundtrack).*$/i, '')
  let best: Track | null = null
  let top = 0
  for (const q of [`${clean} ${w[1].split(',').slice(0, 2).join(' ')}`, `${w[1].split(',')[0]} ${clean}`]) {
    for (const [i, t] of (await musicSearch(q)).slice(0, 8).entries()) {
      const s = score(w, t) - i * 0.005
      if (s > top) ((top = s), (best = t))
    }
    if (top >= 0.6) break
  }
  if (!best || top < 0.6) return { hit: null, blocked: false }
  if (!filterTracks([best]).length) return { hit: null, blocked: true }
  const { id, title, artist, thumbnail, artistId, duration } = best
  return { hit: { id, title, artist, thumbnail, ...(artistId && { artistId }), ...(duration && { duration }) }, blocked: false }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function retry<T>(f: () => Promise<T>): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await f()
    } catch (e) {
      if (n >= 2 || !navigator.onLine) throw e
      await sleep(1500 * (n + 1))
    }
  }
}

/** Traite les imports en attente, 5 titres à la fois, dans l'ordre de la playlist. */
export async function runImport() {
  if (state.running || !state.jobs.length) return
  set({ running: true, error: '' })
  try {
    while (state.jobs.length) {
      const j = state.jobs[0]
      // Playlist supprimée pendant l'import : on ne la recrée pas.
      if (!getPlaylists().some((p) => p.id === j.pid) || j.at >= j.tracks.length) {
        const p = getPlaylists().find((x) => x.id === j.pid)
        if (p) toast(`« ${p.name} » importée : ${p.tracks.length} titres${p.missing?.length ? `, ${p.missing.length} introuvables` : ''}`)
        set({ jobs: state.jobs.slice(1) })
        continue
      }
      const part = j.tracks.slice(j.at, j.at + 5)
      const got = await Promise.all(part.map((w) => retry(() => find(w))))
      const p = getPlaylists().find((x) => x.id === j.pid)
      if (!p || !state.jobs.some((x) => x.pid === j.pid)) continue
      const ids = new Set(p.tracks.map((t) => t.id))
      const fresh = got.flatMap((g) => (g.hit && !ids.has(g.hit.id) && ids.add(g.hit.id) ? [g.hit] : []))
      const lost = part.filter((_, i) => !got[i].hit && !got[i].blocked).map((w) => `${w[0]} — ${w[1]}`)
      updatePlaylist(j.pid, { tracks: [...p.tracks, ...fresh], missing: [...(p.missing ?? []), ...lost] })
      set({ jobs: state.jobs.map((x) => (x.pid === j.pid ? { ...x, at: x.at + part.length } : x)) })
    }
    set({ running: false })
  } catch (e) {
    set({ running: false, error: navigator.onLine ? `Import en pause : ${(e as Error).message}` : 'Import en pause : pas de connexion' })
  }
}
/** Reprise au démarrage et au retour du réseau. */
export function startImports() {
  window.addEventListener('online', () => void runImport())
  if (state.jobs.length) setTimeout(() => void runImport(), 4000)
}
export const cancelImport = (pid: string) => set({ jobs: state.jobs.filter((j) => j.pid !== pid), error: '' })

/** Ajoute des listes à l'import. Une liste déjà importée est complétée, pas dupliquée. */
export function importLists(lists: ListIn[]) {
  const jobs = lists
    .filter((l) => l.tracks.length)
    .map((l) => {
      const p = upsertPlaylist(l.src, l.name.trim() || 'Playlist importée', [])
      return { ...l, at: 0, pid: p.id }
    })
  // « Introuvables » recalculés à chaque import.
  jobs.forEach((j) => updatePlaylist(j.pid, { missing: [] }))
  const again = new Set(jobs.map((j) => j.pid))
  set({ jobs: [...state.jobs.filter((j) => !again.has(j.pid)), ...jobs], error: '' })
  void runImport()
  return jobs.length
}

// ---- Spotify

const Web = registerPlugin<{ spotify(o: { url: string }): Promise<{ json: string }> }>('WebLogin')

export const spotifyLink = (s: string) => {
  const m = s.match(/(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?|spotify:)(playlist|album|track)[/:]([A-Za-z0-9]{22})/)
  return m ? { kind: m[1], id: m[2] } : null
}

/** Lien public : liste donnée par le lecteur intégrable de Spotify, sans compte (100 titres au plus). */
export async function spotifyPublic(kind: string, id: string): Promise<ListIn> {
  const r = await localFetch(`https://open.spotify.com/embed/${kind}/${id}`, { headers: { 'accept-language': 'fr' } })
  if (!r.ok) throw new Error(r.status === 404 ? 'Playlist privée ou supprimée : passe par « Se connecter à Spotify »' : `Spotify répond ${r.status}`)
  return parseEmbed(await r.text(), kind, id)
}
export function parseEmbed(html: string, kind: string, id: string): ListIn {
  const raw = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1]
  let e: { name?: string; title?: string; duration?: number; artists?: { name: string }[]; trackList?: { title: string; subtitle: string; duration: number; entityType?: string }[] } | undefined
  try {
    e = raw ? JSON.parse(raw)?.props?.pageProps?.state?.data?.entity : undefined
  } catch {
    /* page inattendue */
  }
  if (!e) throw new Error('Playlist privée ou introuvable : passe par « Se connecter à Spotify »')
  const nb = (s: string) => s.replace(/\u00a0/g, ' ').trim()
  const list = e.trackList?.length ? e.trackList.filter((t) => !t.entityType || t.entityType === 'track').map((t): Wanted => [nb(t.title), nb(t.subtitle ?? ''), Math.round((t.duration ?? 0) / 1000)]) : kind === 'track' && e.name ? [[e.name, (e.artists ?? []).map((a) => a.name).join(', '), Math.round((e.duration ?? 0) / 1000)] as Wanted] : []
  if (!list.length) throw new Error('Cette playlist est vide')
  return { src: `sp:${kind}/${id}`, name: e.name || e.title || 'Spotify', tracks: list }
}

/** Fenêtre Spotify : l'utilisateur se connecte, l'appli lit les listes affichées. `url` : lire directement cette playlist. */
export async function spotifyWindow(url = ''): Promise<ListIn[]> {
  if (!isNative()) throw new Error('Possible seulement dans l’appli Android')
  const { json } = await Web.spotify({ url })
  return json ? parseWindow(json) : []
}
export function parseWindow(json: string): ListIn[] {
  const d = JSON.parse(json) as { lists?: { name?: string; path?: string; tracks?: [string, string, string][] }[] }
  return (d.lists ?? []).map((l) => {
    const path = (l.path ?? '').replace(/^\/(intl-[a-z-]+\/)?/, '')
    return { src: `sp:${path}`, name: path === 'collection/tracks' ? 'Titres likés (Spotify)' : l.name || 'Spotify', tracks: (l.tracks ?? []).filter((t) => t[0]).map((t): Wanted => [t[0], t[1] ?? '', seconds(t[2])]) }
  })
}

// ---- Fichiers : export officiel de Spotify (.zip ou .json) et tableaux .csv (Exportify, TuneMyMusic…)

export async function readFiles(files: File[]): Promise<ListIn[]> {
  const out: ListIn[] = []
  for (const f of files) {
    const parts = /\.zip$/i.test(f.name) ? await unzip(await f.arrayBuffer()) : [{ name: f.name, text: await f.text() }]
    for (const p of parts) out.push(...parseFile(p.name, p.text))
  }
  if (!out.length) throw new Error('Aucune playlist dans ce fichier. Attendus : le .zip envoyé par Spotify, « Playlist1.json », « YourLibrary.json » ou un tableau .csv')
  return out
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function parseFile(file: string, text: string): ListIn[] {
  const base = file.replace(/^.*\//, '').replace(/\.\w+$/, '')
  if (/\.json$/i.test(file)) {
    let d: any
    try {
      d = JSON.parse(text)
    } catch {
      return []
    }
    const out: ListIn[] = []
    for (const p of Array.isArray(d?.playlists) ? d.playlists : []) {
      const tracks = (p?.items ?? []).map((i: any) => i?.track).filter((t: any) => t?.trackName).map((t: any): Wanted => [String(t.trackName), String(t.artistName ?? ''), 0])
      if (tracks.length) out.push({ src: `spf:${p.name}`, name: String(p.name ?? 'Spotify'), tracks })
    }
    const liked = (Array.isArray(d?.tracks) ? d.tracks : []).filter((t: any) => t?.track).map((t: any): Wanted => [String(t.track), String(t.artist ?? ''), 0])
    if (liked.length) out.push({ src: 'sp:collection/tracks', name: 'Titres likés (Spotify)', tracks: liked })
    return out
  }
  if (!/\.(csv|tsv|txt)$/i.test(file)) return []
  const rows = parseCsv(text.replace(/^\uFEFF/, ''))
  const head = (rows.shift() ?? []).map((h) => h.trim().toLowerCase())
  const col = (re: RegExp) => head.findIndex((h) => re.test(h))
  const t = col(/^(track|song|title|titre|nom du titre|name)( ?name)?$/)
  const a = col(/^(artist|artiste)/)
  const l = col(/^playlist( ?name)?$/)
  const ms = col(/duration.*ms|durée.*ms/)
  if (t < 0 || a < 0) return []
  const by = new Map<string, Wanted[]>()
  for (const r of rows) {
    if (!r[t]?.trim()) continue
    const name = (l >= 0 && r[l]?.trim()) || base.replace(/_/g, ' ')
    const w: Wanted = [r[t].trim(), (r[a] ?? '').replace(/;/g, ', ').trim(), ms >= 0 ? Math.round(Number(r[ms]) / 1000) || 0 : 0]
    by.set(name, [...(by.get(name) ?? []), w])
  }
  return [...by].map(([name, tracks]) => ({ src: `spf:${name}`, name, tracks }))
}

export function parseCsv(s: string): string[][] {
  const first = s.slice(0, s.indexOf('\n') < 0 ? s.length : s.indexOf('\n'))
  const sep = [',', ';', '\t'].sort((x, y) => first.split(y).length - first.split(x).length)[0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (s[i + 1] === '"') ((cell += '"'), i++)
      else quoted = false
    } else if (c === '"' && !cell) quoted = true
    else if (c === sep) (row.push(cell), (cell = ''))
    else if (c === '\n') (row.push(cell.replace(/\r$/, '')), rows.push(row), (row = []), (cell = ''))
    else cell += c
  }
  if (cell || row.length) (row.push(cell), rows.push(row))
  return rows.filter((r) => r.some((x) => x.trim()))
}

/** Lecture d'un .zip sans bibliothèque (fichiers texte utiles seulement). */
export async function unzip(buf: ArrayBuffer): Promise<{ name: string; text: string }[]> {
  const v = new DataView(buf)
  let e = buf.byteLength - 22
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--
  if (e < 0) throw new Error('Fichier .zip abîmé')
  const out: { name: string; text: string }[] = []
  let p = v.getUint32(e + 16, true)
  for (let n = v.getUint16(e + 10, true); n > 0; n--) {
    if (v.getUint32(p, true) !== 0x02014b50) break
    const method = v.getUint16(p + 10, true)
    const size = v.getUint32(p + 20, true)
    const real = v.getUint32(p + 24, true)
    const nl = v.getUint16(p + 28, true)
    const at = v.getUint32(p + 42, true)
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nl))
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
    if (!/(^|\/)(playlist\d*|yourlibrary)\.json$|\.csv$/i.test(name) || real > 60e6) continue
    const data = new Uint8Array(buf, at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), size)
    const text = method === 0 ? new TextDecoder().decode(data) : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
    out.push({ name, text })
  }
  return out
}

/** Toutes les playlists du compte YouTube, copiées (ou complétées) dans l'appli. */
export async function importYoutube(progress: (t: string) => void) {
  const [{ ytPlaylists }, { getPlaylistFull }] = await Promise.all([import('./google'), import('./youtube')])
  const all = await ytPlaylists()
  let done = 0
  const failed: string[] = []
  for (const [i, p] of all.entries()) {
    progress(`${i + 1} / ${all.length} : ${p.title}`)
    try {
      const r = await getPlaylistFull(p.id)
      if (!r.videos.length) continue
      upsertPlaylist(`yt:${p.id}`, p.title, r.videos.map((v) => ({ id: v.id, title: v.title, artist: v.channelTitle, thumbnail: v.thumbnail })))
      done++
    } catch {
      failed.push(p.title)
    }
  }
  return { done, failed }
}
