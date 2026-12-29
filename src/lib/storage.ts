// Persistance locale (navigateur). Tout reste sur l'appareil de l'utilisateur.
import { useSyncExternalStore } from 'react'

export interface Settings {
  region: string
  showShorts: boolean
  speed: number
  quality: number
  fit: 'contain' | 'cover'
  googleClientId: string
  lang: string
  interests: string[]
  onboarded: boolean
  theme: 'dark' | 'light' | 'system' | 'oled'
  /** La chaîne YouTube de l'utilisateur (choisie à la main, ou celle du compte Google). */
  myChannel?: LocalChannel | null
  /** Boutons retirés au toucher sur TikTok, Instagram et Facebook. */
  socialPicks?: Partial<Record<'tiktok' | 'instagram' | 'facebook', SocialPick[]>>
  /** Sites et liens vidéo ajoutés par l'utilisateur. */
  sites?: MySite[]
  /** Masquer les vidéos générées par IA. */
  hideAI?: boolean
  /** Doublage automatique (IA) de YouTube quand il n'existe pas de version humaine dans ma langue. */
  autoDubAI?: boolean
  /** Vérification « je ne suis pas un robot » automatique (jeton YouTube). */
  antiBot?: boolean
  /** SponsorBlock : sauter les passages sponsorisés (et autres catégories choisies). */
  sponsorBlock?: boolean
  sbCategories?: import('./extras').SbCategory[]
  /** Afficher le nombre de « Je n'aime pas » (Return YouTube Dislike). */
  showDislikes?: boolean
  /** Mini-lecteur vidéo quand on quitte la page d'une vidéo. */
  miniPlayer?: boolean
  /** Sauvegarde automatique dans le dossier de stockage. */
  autoBackup: 'off' | 'daily' | 'weekly'
  /** Shorts : double toucher sur les bords = ±5 s (sinon un toucher met juste en pause). */
  shortsDoubleTap?: boolean
  /** Plein écran : bouton pour tourner l'écran quand on tourne le téléphone (ou rotation automatique). */
  rotateMode: 'button' | 'auto' | 'off'
  rotateSeconds: number
  rotatePos: 'tl' | 'tr' | 'bl' | 'br'
  lastBackup: number
  /** Masquer les titres putaclic. */
  hideClickbait?: boolean
  /** Masquer les vidéos qui humilient, insultent, discriminent. */
  hideHate?: boolean
  /** Masquer la politique, la propagande et le complotisme. */
  hidePolitics?: boolean
  /** Réseau hors de la barre, et l'endroit qui l'ouvre. */
  discreet?: { net: string; at: 'all' | 'title' | 'tab' }
  /** Garder mes recherches récentes (oui si absent). */
  saveSearches?: boolean
  /** Masquer les vidéos pour enfants (histoires Minecraft pour petits, brainrot, jouets, comptines…). */
  hideKids?: boolean
  /** Accueil et Shorts : seulement des animés et des mangas, sans toucher aux goûts choisis. */
  animeOnly?: boolean
  /** Personnalisation : ordre et éléments masqués de chaque zone (voir layout.ts). */
  layout?: Record<string, { order?: string[]; hidden?: string[] }>
  accent: string
  density: 'comfort' | 'compact'
  sections: { continue: boolean; shorts: boolean; subs: boolean; popular: boolean }
  autoNext: boolean
  /** Séries et animés : l'épisode suivant se lance tout seul (oui si absent). */
  autoEpisode?: boolean
  /** Prévenir des nouveaux épisodes des séries de « Ma liste » (oui si absent). */
  notifyShows?: boolean
  textScale: number
  animations: boolean
  radius: 'round' | 'square'
  homeOrder: string[]
  startTab: string
  tabLabels: boolean
  showStats: boolean
  audioQuality: 'high' | 'low'
  tabs: string[]
  notifyChannels: string[]
  captions: boolean
  dataSaver: boolean
  /** Musiques hors ligne copiées aussi dans Musique/Youfree. */
  musicFiles: boolean
  folderUri: string
  folderLabel: string
  notificationsOn: boolean
  shortsBackground: boolean
  autoUpdate: boolean
  strictLang: boolean
  shareApps: string[]
  translateTitles: boolean
  shortsButtons: { like: boolean; details: boolean; download: boolean; more: boolean }
  shortsSide: 'right' | 'left'
  background: 'halo' | 'plain' | 'gradient' | 'aurora' | 'sunset'
  player: 'direct' | 'nocookie' | 'invidious'
  invidiousInstance: string
}

export interface SocialPick {
  sel: string
  name: string
}
export interface StoredVideo {
  id: string
  title: string
  channelId: string
  channelTitle: string
  thumbnail: string
  durationSec: number
}

export interface HistoryEntry extends StoredVideo {
  watchedAt: number
  position: number
}

export interface LocalChannel {
  id: string
  title: string
  thumbnail: string
}

const DEFAULT_SETTINGS: Settings = {
  region: 'FR',
  showShorts: true,
  speed: 1,
  quality: 720,
  fit: 'contain',
  googleClientId: '',
  lang: 'fr',
  interests: [],
  onboarded: false,
  theme: 'dark',
  accent: '#ffb77a',
  density: 'comfort',
  sections: { continue: true, shorts: true, subs: true, popular: true },
  autoNext: false,
  textScale: 100,
  animations: true,
  radius: 'round',
  homeOrder: ['continue', 'shorts', 'subs', 'popular'],
  startTab: '/',
  tabLabels: true,
  showStats: false,
  audioQuality: 'high',
  tabs: ['/', '/shorts', '/music', '/subscriptions', '/library'],
  notifyChannels: [],
  captions: false,
  dataSaver: false,
  musicFiles: true,
  folderUri: '',
  folderLabel: '',
  notificationsOn: true,
  shortsBackground: false,
  autoUpdate: true,
  strictLang: true,
  shareApps: [],
  translateTitles: true,
  shortsButtons: { like: true, details: true, download: true, more: true },
  shortsSide: 'right',
  background: 'plain',
  player: 'direct',
  invidiousInstance: 'https://yewtu.be',
  autoBackup: 'off',
  rotateMode: 'button',
  rotateSeconds: 3,
  rotatePos: 'br',
  lastBackup: 0,
}

const listeners = new Set<() => void>()
const cache = new Map<string, unknown>()

function read<T>(key: string, fallback: T): T {
  if (cache.has(key)) return cache.get(key) as T
  let value = fallback
  try {
    const raw = localStorage.getItem('youfree:' + key)
    if (raw) {
      const v = JSON.parse(raw) as T
      // Valeur abîmée (null, mauvais type) : la valeur par défaut, sinon l'appli ne démarrait plus.
      if (v && typeof v === typeof fallback && Array.isArray(v) === Array.isArray(fallback)) value = v
    }
  } catch {
    /* stockage indisponible : on garde la valeur par défaut */
  }
  cache.set(key, value)
  return value
}

function write<T>(key: string, value: T) {
  cache.set(key, value)
  const raw = JSON.stringify(value)
  try {
    localStorage.setItem('youfree:' + key, raw)
  } catch {
    // Stockage plein : on libère le cache des pages, puis on réessaie (réglages et historique passent avant).
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('youfree:cache:') || k === 'youfree:homeLast' || k === 'youfree:homeLast2' || k === 'youfree:trc')
        .forEach((k) => localStorage.removeItem(k))
      localStorage.setItem('youfree:' + key, raw)
    } catch {
      /* stockage indisponible */
    }
  }
  listeners.forEach((l) => l())
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

window.addEventListener('storage', (e) => {
  if (e.key === null) {
    cache.clear()
    listeners.forEach((l) => l())
  } else if (e.key.startsWith('youfree:')) {
    cache.delete(e.key.slice(8))
    listeners.forEach((l) => l())
  }
})

// ---- Réglages
// Passage au style macOS (une seule fois) : ancienne couleur et fond par défaut remplacés.
try {
  if (!localStorage.getItem('youfree:macos')) {
    localStorage.setItem('youfree:macos', '1')
    const raw = localStorage.getItem('youfree:settings')
    if (raw) {
      const st = JSON.parse(raw)
      if (!st.accent) st.accent = DEFAULT_SETTINGS.accent
      if (!st.background || st.background === 'halo') st.background = 'plain'
      localStorage.setItem('youfree:settings', JSON.stringify(st))
    }
  }
} catch {
  /* ignore */
}
export const getSettings = (): Settings => {
  const s = { ...DEFAULT_SETTINGS, ...safeSettings(read<Record<string, unknown>>('settings', {})) }
  // Anciennes versions : l'écran d'accueil enregistrait 0.9 / 1 / 1.15 au lieu d'un pourcentage (texte illisible).
  if (!(s.textScale >= 50)) s.textScale = s.textScale > 0 && s.textScale < 5 ? Math.round(s.textScale * 100) : 100
  if (s.textScale < 50 || s.textScale > 200) s.textScale = DEFAULT_SETTINGS.textScale
  if (s.speed < 0.25 || s.speed > 4) s.speed = DEFAULT_SETTINGS.speed
  return s
}
export const saveSettings = (patch: Partial<Settings>) => write('settings', { ...getSettings(), ...patch })
export const useSettings = () => useSyncExternalStore(subscribe, () => settingsSnapshot)

// ---- Historique
const HISTORY_MAX = 300
export const getHistory = () => read<HistoryEntry[]>('history', [])
export const useHistory = () => useSyncExternalStore(subscribe, getHistory)
export function recordWatch(v: StoredVideo, position = 0) {
  const prev = getHistory().find((h) => h.id === v.id)
  const entry: HistoryEntry = { ...v, watchedAt: Date.now(), position: position || prev?.position || 0 }
  write('history', [entry, ...getHistory().filter((h) => h.id !== v.id)].slice(0, HISTORY_MAX))
}
export function updatePosition(id: string, position: number) {
  const list = getHistory()
  const i = list.findIndex((h) => h.id === id)
  if (i < 0) return
  const next = list.slice()
  next[i] = { ...next[i], position }
  write('history', next)
}
export const removeFromHistory = (id: string) => write('history', getHistory().filter((h) => h.id !== id))
export const clearHistory = () => (write('history', []), write('series', []))

// ---- Séries suivies : où j'en suis, et les épisodes vus jusqu'au bout
export type WorkKind = 'anime_yt' | 'film_yt' | 'serie_yt' | 'cartoon_yt'
export interface SeriesProgress {
  /** « genre:nom », voir showId. */
  id: string
  kind: WorkKind
  name: string
  /** Dernier épisode ouvert, et celui d'après s'il est connu. */
  last: StoredVideo
  next?: StoredVideo
  done: string[]
  at: number
}
export const getSeries = () => read<SeriesProgress[]>('series', [])
export const useSeries = () => useSyncExternalStore(subscribe, getSeries)
export const saveSeries = (s: SeriesProgress) => write('series', [{ ...s, done: s.done.slice(-500) }, ...getSeries().filter((x) => x.id !== s.id)].slice(0, 100))
export const removeSeries = (id: string) => write('series', getSeries().filter((x) => x.id !== id))

// ---- Ma liste : films, séries, animés à garder
export interface ListItem {
  /** Série : showId. Film : identifiant de la vidéo. */
  id: string
  kind: WorkKind
  name: string
  /** Le film, ou un épisode (pour l'image). */
  video: StoredVideo
  /** Série : chaînes qui la publient (nouveaux épisodes). */
  channels: string[]
  /** Nouvel épisode pas encore ouvert. */
  fresh?: string
  at: number
}
export const getMyList = () => read<ListItem[]>('mylist', [])
export const useMyList = () => useSyncExternalStore(subscribe, getMyList)
export const toggleMyList = (x: ListItem) => write('mylist', getMyList().some((y) => y.id === x.id) ? getMyList().filter((y) => y.id !== x.id) : [x, ...getMyList()].slice(0, 500))
export const editMyList = (id: string, patch: Partial<ListItem>) => write('mylist', getMyList().map((x) => (x.id === id ? { ...x, ...patch, id } : x)))

// ---- À regarder plus tard
export const getWatchLater = () => read<StoredVideo[]>('watchLater', [])
export const useWatchLater = () => useSyncExternalStore(subscribe, getWatchLater)
export function toggleWatchLater(v: StoredVideo) {
  const list = getWatchLater()
  write('watchLater', list.some((x) => x.id === v.id) ? list.filter((x) => x.id !== v.id) : [v, ...list])
}

// ---- Abonnements locaux (fonctionnent sans compte)
export const getLocalSubs = () => read<LocalChannel[]>('subs', [])
export const useLocalSubs = () => useSyncExternalStore(subscribe, getLocalSubs)
export function toggleLocalSub(c: LocalChannel) {
  if (!c.id) return
  const list = getLocalSubs()
  const was = list.some((x) => x.id === c.id)
  write('subs', was ? list.filter((x) => x.id !== c.id) : [...list, c])
  if (was && getSettings().notifyChannels.includes(c.id)) saveSettings({ notifyChannels: getSettings().notifyChannels.filter((x) => x !== c.id) })
  // Connecté par le navigateur : l'abonnement est aussi fait sur ta chaîne YouTube.
  import('./google').then((g) => g.subscribe(c.id, !was).catch((e) => window.dispatchEvent(new CustomEvent('youfree:toast', { detail: `Abonnement non envoyé à YouTube : ${e.message}` }))))
}
export function importLocalSubs(channels: LocalChannel[]) {
  const map = new Map(getLocalSubs().map((c) => [c.id, c]))
  channels.forEach((c) => map.set(c.id, c))
  write('subs', [...map.values()])
}

// ---- J'aime (local, synchronisé avec la sauvegarde Google)
export const getLiked = () => read<StoredVideo[]>('liked', [])
export const useLiked = () => useSyncExternalStore(subscribe, getLiked)
export function toggleLike(v: StoredVideo) {
  if (!v.id) return
  const was = getLiked().some((x) => x.id === v.id)
  setLikedLocal(v, !was)
  // Compte Google connecté : le « J'aime » est aussi envoyé à YouTube.
  import('./likes').then((m) => m.sendLike(v.id, !was))
}
/** Liste du téléphone seulement (rien n'est envoyé). */
export function setLikedLocal(v: StoredVideo, on: boolean) {
  const l = getLiked().filter((x) => x.id !== v.id)
  write('liked', on ? [v, ...l] : l)
}

/** Remplace une liste entière (synchronisation, « Tout supprimer »). Rien n'est envoyé. */
export const replaceList = (key: 'subs' | 'liked' | 'watchLater' | 'playlists', list: LocalChannel[] | StoredVideo[] | LocalPlaylist[]) => write(key, list)

// ---- Playlists musique
export interface PlaylistTrack {
  id: string
  title: string
  artist: string
  thumbnail: string
  artistId?: string
  duration?: string
}
export interface LocalPlaylist {
  id: string
  name: string
  tracks: PlaylistTrack[]
  /** D'où elle vient (« yt:… », « sp:… ») : un nouvel import la complète au lieu de la dupliquer. */
  src?: string
  folder?: string
  pin?: boolean
  /** Titres de l'import introuvables sur YouTube Music. */
  missing?: string[]
}
export const getPlaylists = () => read<LocalPlaylist[]>('playlists', [])
export const usePlaylists = () => useSyncExternalStore(subscribe, getPlaylists)
export const createPlaylist = (name: string) => {
  const p = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, tracks: [] }
  write('playlists', [...getPlaylists(), p])
  return p
}
export const renamePlaylist = (id: string, name: string) => write('playlists', getPlaylists().map((p) => (p.id === id ? { ...p, name } : p)))
export const setPlaylistTracks = (id: string, tracks: PlaylistTrack[]) => write('playlists', getPlaylists().map((p) => (p.id === id ? { ...p, tracks } : p)))
export const importPlaylist = (name: string, tracks: PlaylistTrack[]) => {
  const p = createPlaylist(name)
  setPlaylistTracks(p.id, tracks)
  return p
}
export const updatePlaylist = (id: string, patch: Partial<LocalPlaylist>) => write('playlists', getPlaylists().map((p) => (p.id === id ? { ...p, ...patch, id } : p)))
/** Ordre des playlists choisi à la main. */
export const orderPlaylists = (ids: string[]) => {
  const at = new Map(ids.map((id, i) => [id, i]))
  write('playlists', [...getPlaylists()].sort((a, b) => (at.get(a.id) ?? 1e9) - (at.get(b.id) ?? 1e9)))
}
/** Playlist importée : créée, ou complétée si elle vient déjà de la même source (nom et ordre choisis gardés). */
export function upsertPlaylist(src: string, name: string, tracks: PlaylistTrack[]) {
  const old = getPlaylists().find((p) => p.src === src)
  const p = old ?? createPlaylist(name)
  const seen = new Set<string>()
  updatePlaylist(p.id, { src, tracks: [...(old?.tracks ?? []), ...tracks].filter((t) => !seen.has(t.id) && seen.add(t.id)) })
  return p
}
/** Copie ou déplace des titres vers une autre playlist. */
export function sendTracks(from: string, to: string, ids: Set<string>, move: boolean) {
  const all = getPlaylists()
  const picked = all.find((p) => p.id === from)?.tracks.filter((t) => ids.has(t.id)) ?? []
  write('playlists', all.map((p) => (p.id === to ? { ...p, tracks: [...p.tracks, ...picked.filter((t) => !p.tracks.some((x) => x.id === t.id))] } : p.id === from && move ? { ...p, tracks: p.tracks.filter((t) => !ids.has(t.id)) } : p)))
}
export const deletePlaylist = (id: string) => write('playlists', getPlaylists().filter((p) => p.id !== id))
export function toggleInPlaylist(pid: string, t: PlaylistTrack) {
  write(
    'playlists',
    getPlaylists().map((p) => (p.id !== pid ? p : { ...p, tracks: p.tracks.some((x) => x.id === t.id) ? p.tracks.filter((x) => x.id !== t.id) : [...p.tracks, t] })),
  )
}

// ---- Historique des Shorts
export interface ShortSeen {
  id: string
  title: string
  channelId: string
  channelTitle: string
  thumbnail: string
  views: number
  at: number
}
export const getShortsHistory = () => read<ShortSeen[]>('shortsHistory', [])
export const useShortsHistory = () => useSyncExternalStore(subscribe, getShortsHistory)
export function recordShort(v: Omit<ShortSeen, 'at'>) {
  if (!v.id || !v.title) return
  write('shortsHistory', [{ ...v, at: Date.now() }, ...getShortsHistory().filter((x) => x.id !== v.id)].slice(0, 500))
}
export const clearShortsHistory = () => write('shortsHistory', [])
export const removeShortFromHistory = (id: string) => write('shortsHistory', getShortsHistory().filter((x) => x.id !== id))

// ---- Chaînes masquées
export const getBlocked = () => read<LocalChannel[]>('blocked', [])
export const useBlocked = () => useSyncExternalStore(subscribe, getBlocked)
// Sujets (id « topic:… ») : comparés par identifiant seulement ; chaînes : par identifiant ou nom.
const sameBlock = (c: LocalChannel) => (x: LocalChannel) => (!!c.id && x.id === c.id) || (!c.id.startsWith('topic:') && !x.id.startsWith('topic:') && !!c.title && x.title === c.title)
/** « Ne plus voir » : masque, sans jamais réafficher une chaîne déjà masquée. */
export const blockChannel = (c: LocalChannel) => void (getBlocked().some(sameBlock(c)) || toggleBlock(c))
export function toggleBlock(c: LocalChannel) {
  if (!c.id && !c.title) return
  const l = getBlocked()
  const same = sameBlock(c)
  write('blocked', l.some(same) ? l.filter((x) => !same(x)) : [...l, c])
}

// ---- Export / import complet
export function exportAll() {
  return JSON.stringify(
    { version: 1, settings: getSettings(), history: getHistory(), watchLater: getWatchLater(), subs: getLocalSubs(), liked: getLiked(), blocked: getBlocked(), playlists: getPlaylists(), shortsHistory: getShortsHistory(), series: getSeries(), mylist: getMyList() },
    null,
    2,
  )
}
/** Réunit deux listes sans doublon ; en cas de conflit, `first` l'emporte. */
function union<T>(first: T[], second: T[], keyOf: (x: T) => string) {
  const m = new Map<string, T>()
  for (const x of [...first, ...second]) if (!m.has(keyOf(x))) m.set(keyOf(x), x)
  return [...m.values()]
}
const listOf = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as T[]) : [])

// Un fichier de sauvegarde peut venir de n'importe qui : chaque valeur est vérifiée avant d'être gardée.
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '')
const ID = /^[\w-]{1,64}$/
const httpsUrl = (v: unknown) => {
  const u = str(v, 2000).replace(/^\/\//, 'https://')
  return /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : ''
}
const videosOf = <T extends StoredVideo>(v: unknown): T[] =>
  listOf<T>(v)
    .filter((x) => ID.test(str(x.id)))
    .map((x) => ({ ...x, title: str(x.title), channelId: str(x.channelId), channelTitle: str(x.channelTitle), thumbnail: httpsUrl(x.thumbnail), durationSec: Number(x.durationSec) || 0 }))
const channelsOf = (v: unknown): LocalChannel[] => listOf<LocalChannel>(v).map((c) => ({ id: str(c.id), title: str(c.title), thumbnail: httpsUrl(c.thumbnail) }))
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')
/** Même forme que la valeur par défaut (un réglage du mauvais type empêchait l'appli de démarrer). */
const sameShape = (v: unknown, d: unknown): boolean =>
  Array.isArray(d)
    ? strings(v)
    : d && typeof d === 'object'
      ? !!v && typeof v === 'object' && Object.entries(d).every(([k, x]) => sameShape((v as Record<string, unknown>)[k], x))
      : typeof v === typeof d && (typeof v !== 'number' || Number.isFinite(v))
export interface MySite {
  id: string
  name: string
  url: string
}
export const MAX_SITES = 20
/** Adresse sécurisée, sans identifiants, d'un vrai nom de site ; vide sinon. */
export function siteUrl(v: unknown) {
  try {
    const u = new URL(str(v, 2000))
    return u.protocol === 'https:' && !u.username && !u.password && /^[^.].*\.[a-z0-9-]{2,}$/i.test(u.hostname) ? u.href : ''
  } catch {
    return ''
  }
}
const sitesOf = (v: unknown): MySite[] =>
  listOf<MySite>(v)
    .map((s) => ({ id: str(s.id, 12), name: str(s.name, 30), url: siteUrl(s.url) }))
    .filter((s, i, l) => /^[a-z0-9]{1,12}$/.test(s.id) && s.name && s.url && l.findIndex((x) => x.id === s.id) === i)
    .slice(0, MAX_SITES)
/** Boutons retirés au toucher : un simple repère de bouton, jamais du style ou du code. */
export const picksOf = (v: unknown): SocialPick[] =>
  listOf<SocialPick>(v)
    .map((p) => ({ sel: str(p.sel, 400), name: str(p.name, 40) }))
    .filter((p) => p.sel && !/[{}<;@]/.test(p.sel))
    .slice(0, 100)
function safeSettings(raw: Record<string, unknown>): Partial<Settings> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, k)) {
      if (sameShape(v, DEFAULT_SETTINGS[k as keyof Settings])) out[k] = v
    } else if (k === 'sbCategories') {
      if (strings(v)) out[k] = v
    } else if (k === 'myChannel') {
      const c = channelsOf([v])[0]
      if (c?.id) out[k] = c
    } else if (k === 'socialPicks') {
      if (v && typeof v === 'object') out[k] = Object.fromEntries(['tiktok', 'instagram', 'facebook'].map((n) => [n, picksOf((v as Record<string, unknown>)[n])]))
    } else if (k === 'sites') {
      out[k] = sitesOf(v)
    } else if (k === 'discreet') {
      const d = v as Settings['discreet']
      if (d && ['all', 'title', 'tab'].includes(d.at) && /^[a-z]{1,20}$/.test(str(d.net))) out[k] = { net: d.net, at: d.at }
    } else if (k === 'layout') {
      if (v && typeof v === 'object' && Object.values(v).every((z) => z && typeof z === 'object' && [z.order, z.hidden].every((l) => l === undefined || strings(l)))) out[k] = v
    } else if (typeof v === 'boolean') out[k] = v
  }
  if (!/^#[0-9a-f]{6}$/i.test(str(out.accent))) delete out.accent
  if (!httpsUrl(out.invidiousInstance)) delete out.invidiousInstance
  return out as Partial<Settings>
}

/** Restaure une sauvegarde : réglages repris du fichier, listes réunies avec celles du téléphone (rien n'est perdu). */
export function importAll(json: string) {
  const d = JSON.parse(json)
  if (!d || typeof d !== 'object' || !['settings', 'history', 'watchLater', 'subs', 'liked', 'blocked', 'playlists', 'shortsHistory'].some((k) => k in d)) throw new Error('Ce fichier n’est pas une sauvegarde')
  const byId = (x: { id: string }) => x.id
  const hist = [...videosOf<HistoryEntry>(d.history).map((x) => ({ ...x, watchedAt: Number(x.watchedAt) || 0, position: Number(x.position) || 0 })), ...getHistory()].sort((a, b) => b.watchedAt - a.watchedAt)
  write('history', union(hist, [], byId).slice(0, HISTORY_MAX))
  const shorts = [...listOf<ShortSeen>(d.shortsHistory).filter((x) => ID.test(str(x.id))).map((x) => ({ ...x, title: str(x.title), channelId: str(x.channelId), channelTitle: str(x.channelTitle), thumbnail: httpsUrl(x.thumbnail), views: Number(x.views) || 0, at: Number(x.at) || 0 })), ...getShortsHistory()].sort((a, b) => b.at - a.at)
  write('shortsHistory', union(shorts, [], byId).slice(0, 500))
  write('watchLater', union(getWatchLater(), videosOf(d.watchLater), byId))
  write('subs', union(getLocalSubs(), channelsOf(d.subs).filter((c) => ID.test(c.id)), byId))
  write('liked', union(getLiked(), videosOf(d.liked), byId))
  write('blocked', union(getBlocked(), channelsOf(d.blocked), (c) => c.id || c.title))
  write('playlists', union(getPlaylists(), listOf<LocalPlaylist>(d.playlists).filter((p) => ID.test(str(p.id))).map((p) => ({ id: p.id, name: str(p.name) || 'Playlist', ...(str(p.src) && { src: str(p.src) }), ...(str(p.folder) && { folder: str(p.folder) }), ...(p.pin === true && { pin: true }), tracks: union(listOf<PlaylistTrack>(p.tracks).filter((t) => ID.test(str(t.id))).map((t) => ({ id: t.id, title: str(t.title), artist: str(t.artist), thumbnail: httpsUrl(t.thumbnail), ...(/^UC[\w-]{22}$/.test(str(t.artistId)) && { artistId: str(t.artistId) }), ...(/^[\d:]{3,9}$/.test(str(t.duration)) && { duration: str(t.duration) }) })), [], byId) })), byId))
  const works = <T extends { id: string; kind: WorkKind; name: string; at: number }>(v: unknown) =>
    listOf<T>(v)
      .filter((x) => /^(anime|film|serie|cartoon)_yt$/.test(str(x.kind)) && str(x.name) && str(x.id).length < 200)
      .map((x) => ({ ...x, id: str(x.id), name: str(x.name), at: Number(x.at) || 0 }))
  write('mylist', union(getMyList(), works<ListItem>(d.mylist).flatMap((x) => videosOf([x.video]).map((video) => ({ id: x.id, kind: x.kind, name: x.name, at: x.at, video, channels: strings(x.channels) ? x.channels.filter((c) => ID.test(c)) : [] }))), byId))
  const past = works<SeriesProgress>(d.series).flatMap((x) => videosOf([x.last]).map((last) => ({ id: x.id, kind: x.kind, name: x.name, at: x.at, last, next: videosOf([x.next])[0], done: strings(x.done) ? x.done.filter((i) => ID.test(i)) : [] })))
  write('series', union([...past, ...getSeries()].sort((a, b) => b.at - a.at), [], byId))
  if (d.settings && typeof d.settings === 'object') {
    // Dossier et date de sauvegarde : propres à chaque téléphone.
    const { folderUri: _u, folderLabel: _l, lastBackup: _b, ...rest } = d.settings
    void [_u, _l, _b]
    saveSettings({ ...safeSettings(rest), onboarded: true })
  }
}

// Initialiser après les validateurs utilisés par getSettings.
let settingsSnapshot = getSettings()
subscribe(() => (settingsSnapshot = getSettings()))
export const onStorageChange = subscribe
