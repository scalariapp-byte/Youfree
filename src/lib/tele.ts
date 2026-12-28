// Son sur la télé (Mac) : la télé lit la piste du lecteur en cours, quel qu'il soit, et le lecteur du Mac, muet, la suit.
import { useSyncExternalStore } from 'react'
import { registerPlugin } from '@capacitor/core'
import { origins } from './blobAudio'
import { isMac } from './nativeFetch'
import { log } from './log'
import { toast } from './toast'

export interface Tv {
  id: string
  name: string
  model: string
}
interface TvState {
  connected: boolean
  why?: string
  key?: string
  state?: 'PLAYING' | 'PAUSED' | 'BUFFERING' | 'IDLE' | 'LOADING'
  idle?: string
  time?: number
  volume?: number
  error?: string
}
interface TelePlugin {
  devices(): Promise<{ devices: Tv[] }>
  connect(o: { id: string }): Promise<{ name: string }>
  load(o: { key: string; url?: string; bytes?: Uint8Array; mime: string; title: string; artist: string; art: string; time: number; playing: boolean; rate: number }): Promise<void>
  local(): Promise<void>
  play(): Promise<void>
  pause(): Promise<void>
  seek(o: { time: number }): Promise<void>
  rate(o: { rate: number }): Promise<void>
  volume(o: { level: number }): Promise<void>
  stop(): Promise<void>
  addListener(e: 'state', f: (s: TvState) => void): Promise<unknown>
}
const Tele = registerPlugin<TelePlugin>('Tele')

let state = { id: '', name: '', busy: '', volume: 1, note: '' }
const subs = new Set<() => void>()
const set = (p: Partial<typeof state>) => ((state = { ...state, ...p }), subs.forEach((f) => f()))
export const useTele = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state)
export const openTele = () => void window.dispatchEvent(new Event('youfree:tv'))
export const searchTvs = () => Tele.devices().then((r) => r.devices)

// ---------- Ce qui joue sur le Mac
interface Now {
  key: string
  /** Lecteur que l'utilisateur commande (l'image, s'il y en a une). */
  master: HTMLMediaElement
  ours: boolean
  at: number
}
let now: Now | null = null
let tv = { state: '', time: 0, at: 0 }
let commandAt = 0
let fixedAt = 0
let expected = -1
let timer: number | undefined
let loads = 0

const srcOf = (el: HTMLMediaElement) => el.currentSrc || el.src
const isVideo = (el: HTMLMediaElement) => el instanceof HTMLVideoElement
const tvTime = () => tv.time + (tv.state === 'PLAYING' ? ((Date.now() - tv.at) / 1000) * (now?.master.playbackRate ?? 1) : 0)

function playing(): { master: HTMLMediaElement; sound: HTMLMediaElement } | null {
  const on = [...document.querySelectorAll<HTMLMediaElement>('audio,video')].filter((e) => srcOf(e) && !e.paused && !e.ended)
  const master = on.find(isVideo) ?? on[0]
  if (!master) return null
  if (!isVideo(master)) return { master, sound: master }
  const own = master.closest('.player')?.querySelector('audio')
  if (own && srcOf(own)) return { master, sound: own }
  // Image seule : son qui n'est pas encore prêt.
  return master.dataset.sound === 'separate' ? null : { master, sound: master }
}
/** De quoi donner la piste à la télé : son adresse chez YouTube, ou le fichier gardé en mémoire. */
async function sourceOf(src: string): Promise<{ url?: string; bytes?: Uint8Array; mime: string } | null> {
  const o = origins.get(src)
  if (o) return { url: o.url, mime: o.mime.split(';')[0] }
  if (src.startsWith('blob:')) {
    const b = await fetch(src).then((r) => r.blob()).catch(() => null)
    return b ? { bytes: new Uint8Array(await b.arrayBuffer()), mime: b.type.split(';')[0] || 'audio/mp4' } : null
  }
  const u = new URL(src)
  const mime = u.searchParams.get('mime')
  return u.hostname.endsWith('.googlevideo.com') && mime ? { url: src, mime } : null
}
const quiet = (p: Promise<unknown>) => void p.catch(() => {})
const local = (note: string) => (quiet(Tele.local()), set({ note }))

async function load(src: string, master: HTMLMediaElement) {
  const key = `${++loads}`
  const mine: Now = { key: src, master, ours: true, at: Date.now() }
  now = mine
  tv = { state: 'BUFFERING', time: master.currentTime, at: Date.now() }
  const s = await sourceOf(src)
  if (now !== mine || !state.id) return
  if (!s) {
    mine.ours = false
    return local('Ce format ne passe pas sur la télé : le son reste sur le Mac.')
  }
  // Le titre d'une vidéo arrive parfois juste après son image.
  const named = () => ![undefined, '', 'Youfree', 'Short'].includes(navigator.mediaSession?.metadata?.title)
  for (let i = 0; i < 5 && !named(); i++) await new Promise((r) => setTimeout(r, 200))
  if (now !== mine || !state.id) return
  current = key
  commandAt = Date.now()
  set({ note: '' })
  const m = navigator.mediaSession?.metadata
  try {
    await Tele.load({ key, ...s, title: m?.title || 'Youfree', artist: m?.artist ?? '', art: m?.artwork[0]?.src ?? '', time: master.currentTime, playing: !master.paused, rate: master.playbackRate })
  } catch (e) {
    refuse((e as Error).message)
  }
}
let current = ''
function refuse(why: string) {
  log('télé', why)
  if (now) now.ours = false
  local(`${why} : le son reste sur le Mac.`)
  toast(why)
}

function tick() {
  if (!state.id) return
  const p = playing()
  if (p && (!now || now.key !== srcOf(p.sound) || now.master !== p.master)) return void load(srcOf(p.sound), p.master)
  if (!now?.ours) return
  const { master } = now
  // Lecteur fermé (page quittée) : la télé se tait aussi.
  if (!master.isConnected) {
    now = null
    return local('')
  }
  if (master.paused || master.seeking || tv.state !== 'PLAYING' || Date.now() - Math.max(commandAt, fixedAt) < 4000) return
  // La télé démarre toujours un peu après : c'est l'image du Mac qui se cale sur elle.
  const gap = master.currentTime - tvTime()
  if (Math.abs(gap) <= (isVideo(master) ? 0.35 : 1.5)) return
  fixedAt = Date.now()
  master.currentTime = expected = Math.max(0, tvTime() + (isVideo(master) ? 0.2 : 0))
}

const command = (f: () => Promise<unknown>) => ((commandAt = Date.now()), quiet(f()))
const mine = (e: Event) => !!state.id && !!now?.ours && e.target === now.master
const listeners: [string, (e: Event) => void][] = [
  ['play', (e) => (mine(e) && now!.key === srcOf(playing()?.sound ?? now!.master) && tv.state !== 'IDLE' ? command(() => Tele.play()) : tick())],
  ['playing', () => tick()],
  // À la fin d'un titre, la télé finit seule sa dernière demi-seconde.
  ['pause', (e) => mine(e) && !now!.master.ended && command(() => Tele.pause())],
  [
    'seeking',
    (e) => {
      if (!mine(e)) return
      const t = now!.master.currentTime
      if (expected >= 0 && Math.abs(t - expected) < 0.5) return void (expected = -1)
      // Piste déjà finie sur la télé (lecture en boucle) : elle est rechargée.
      if (tv.state === 'IDLE') return void (now = null)
      tv = { ...tv, state: 'BUFFERING', time: t, at: Date.now() }
      command(() => Tele.seek({ time: t }))
    },
  ],
  ['ratechange', (e) => mine(e) && command(() => Tele.rate({ rate: now!.master.playbackRate }))],
]

function heard(s: TvState) {
  if (!s.connected) {
    if (!state.id) return
    const m = now?.ours ? now.master : null
    end()
    // Diffusion coupée par la télé : pause, plutôt que le son qui repart d'un coup sur le Mac.
    if (s.why) (m?.pause(), toast(s.why))
    return
  }
  if (s.volume !== undefined && s.volume !== state.volume) set({ volume: s.volume })
  if (!s.state || s.key !== current || !now?.ours) return
  if (s.error) return refuse(s.error)
  const was = tv.state
  tv = { state: s.state, time: s.time ?? 0, at: Date.now() }
  const { master } = now
  const alone = Date.now() - commandAt > 2500
  // Télécommande de la télé : le Mac suit.
  if (alone && was === 'PLAYING' && s.state === 'PAUSED' && !master.paused) master.pause()
  else if (alone && was === 'PAUSED' && s.state === 'PLAYING' && master.paused && !master.ended) master.play().catch(() => {})
  else if (s.state === 'IDLE' && s.idle === 'FINISHED' && !master.paused && master.duration - master.currentTime > 3 && Date.now() - now.at > 10000) now = null
}

function end() {
  clearInterval(timer)
  listeners.forEach(([e, f]) => document.removeEventListener(e, f, true))
  now = null
  current = ''
  tv = { state: '', time: 0, at: 0 }
  set({ id: '', name: '', busy: '', note: '' })
}
let listening = false
export async function startTele(t: Tv) {
  if (state.busy) return
  if (state.id) await stopTele()
  set({ busy: t.id })
  if (!listening) {
    listening = true
    await Tele.addListener('state', heard)
  }
  try {
    const { name } = await Tele.connect({ id: t.id })
    set({ id: t.id, name, busy: '' })
    listeners.forEach(([e, f]) => document.addEventListener(e, f, true))
    timer = window.setInterval(tick, 500)
    tick()
  } catch (e) {
    set({ busy: '' })
    toast((e as Error).message)
  }
}
/** Arrêt demandé ici : la lecture continue sur le Mac. */
export async function stopTele() {
  end()
  await Tele.stop().catch(() => {})
}
let volumeTimer: number | undefined
export function setTvVolume(level: number) {
  set({ volume: level })
  clearTimeout(volumeTimer)
  volumeTimer = window.setTimeout(() => quiet(Tele.volume({ level })), 80)
}
/** Menu du Mac › Lecture › « Son sur la télé… ». */
export const canTele = isMac
