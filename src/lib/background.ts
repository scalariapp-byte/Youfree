// Lecture en arrière-plan : bandeau Android (pochette, un seul bouton lecture/pause) et contrôles système (MediaSession).
import { registerPlugin } from '@capacitor/core'
import { isNative } from './nativeFetch'

interface BgPlugin {
  update(o: { title: string; text: string; art: string; playing: boolean; queue: boolean; time: number; duration: number }): Promise<void>
  stop(): Promise<void>
  takeOver(): Promise<{ state: string }>
  battery(): Promise<{ free: boolean }>
  askBattery(): Promise<void>
  addListener(e: 'action', f: (d: { action: string; time?: number }) => void): Promise<unknown>
}
const Bg = registerPlugin<BgPlugin>('BackgroundPlayback')

export interface Handlers {
  toggle: () => void
  next?: () => void
  prev?: () => void
  seek?: (t: number) => void
  /** Bouton « Fermer » du bandeau. */
  close?: () => void
}
export interface NowPlaying {
  title: string
  artist: string
  artwork?: string
  time?: number
  duration?: number
}
let handlers: Handlers | null = null
let owner: unknown = null
/** Dernier état annoncé : un « pause » reçu alors que c'est déjà en pause relançait la lecture. */
let on = false
if (isNative()) Bg.addListener('action', ({ action, time }) => (action === 'seek' ? handlers?.seek?.(time ?? 0) : handlers?.[action as 'toggle']?.()))

const num = (n?: number) => (n && Number.isFinite(n) ? n : 0)

/** Annonce le média en cours (bandeau + écran verrouillé). */
export function setNowPlaying(meta: NowPlaying, playing: boolean, h: Handlers, who: unknown = null) {
  handlers = h
  owner = who
  on = playing
  // Pochette carrée et nette (YouTube Music donne une miniature de 60 à 120 points).
  const art = (meta.artwork ?? '').replace(/=w\d+-h\d+/, '=w480-h480').replace(/^\/\//, 'https://')
  if (isNative()) Bg.update({ title: meta.title, text: meta.artist, art, playing, queue: !!h.next, time: num(meta.time), duration: num(meta.duration) }).catch(() => {})
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: meta.title, artist: meta.artist, artwork: art ? [{ src: art }] : [] })
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'
    navigator.mediaSession.setActionHandler('play', () => !on && h.toggle())
    navigator.mediaSession.setActionHandler('pause', () => on && h.toggle())
    navigator.mediaSession.setActionHandler('nexttrack', h.next ?? null)
    navigator.mediaSession.setActionHandler('previoustrack', h.prev ?? null)
  }
}

export const nowPlayingOwner = () => owner

/** N'arrête le service que si c'est ce lecteur qui l'a lancé en dernier. */
export function clearNowPlaying(who: unknown = null) {
  if (who !== null && who !== owner) return
  owner = null
  handlers = null
  on = false
  if (isNative()) Bg.stop().catch(() => {})
}

/** Batterie : `true` si le téléphone n'a pas le droit de couper l'appli en arrière-plan. */
export const batteryFree = () => (isNative() ? Bg.battery().then((r) => r.free, () => true) : Promise.resolve(true))
export const askBattery = () => Bg.askBattery().catch(() => {})

/** Ce qui jouait quand la fenêtre a été fermée. */
export interface Resume {
  music?: { queue: import('./innertube').Track[]; index: number; time: number; paused?: boolean }
  video?: { id: string; hash: string; time: number }
}

/**
 * Fenêtre fermée : la page continue de jouer sans elle. À la réouverture, la nouvelle page demande où en était
 * l'ancienne (`__vidzikState`), qui s'arrête, puis elle reprend au même endroit.
 */
export async function resumeFromClosed() {
  const { openedByLink } = await import('./device')
  const { getMusicState, resumeMusic } = await import('./music')
  const w = window as unknown as { __vidzikState?: () => Resume | null; __vidzikVideo?: () => { id: string; time: number } | null }
  w.__vidzikState = () => {
    const music = getMusicState()
    if (music) return { music }
    const v = on ? w.__vidzikVideo?.() : null
    return v ? { video: { ...v, hash: location.hash } } : null
  }
  if (!isNative()) return
  const { state } = await Bg.takeOver().catch(() => ({ state: '' }))
  let r: Resume | null = null
  try {
    r = state ? JSON.parse(state) : null
  } catch {
    /* état illisible : ouverture normale */
  }
  // Ouverte par un lien reçu : c'est lui qu'on veut voir, pas la lecture d'avant.
  if (!openedByLink()) applyResume(r, resumeMusic)
}

export function applyResume(r: Resume | null, resumeMusic: (m: NonNullable<Resume['music']>) => void) {
  if (r?.music?.queue?.length) resumeMusic(r.music)
  else if (r?.video?.id) {
    const { id, hash, time } = r.video
    // Page de la vidéo (avec sa playlist) si c'est elle qui jouait, sinon la vidéo seule.
    const q = new URLSearchParams(hash.includes(`/watch/${id}`) ? hash.split('?')[1] ?? '' : '')
    q.set('t', String(Math.floor(time)))
    location.hash = `#/watch/${id}?${q}`
  }
}
