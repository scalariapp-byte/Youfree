// Vidéo, Short ou musique sur la télé (Mac et Android) : la télé lit ce que joue le lecteur en cours, et celui d'ici, muet, la suit.
import { useSyncExternalStore } from 'react'
import { registerPlugin } from '@capacitor/core'
import { origins } from './blobAudio'
import { hlsForTv } from './hls'
import { isMac, isNative } from './nativeFetch'
import { getSettings } from './storage'
import { getStreams, getStreamsHls, getVideoStreams, pickAudio } from './stream'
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
  load(o: { key: string; url?: string; bytes?: Uint8Array; b64?: string; hls?: Source['hls']; fmp4?: boolean; live?: boolean; mime: string; title: string; artist: string; art: string; time: number; playing: boolean; rate: number }): Promise<void>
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

// ---------- Ce qui joue ici
interface Source {
  url?: string
  bytes?: Uint8Array
  hls?: { master: string; lists: string[] }
  fmp4?: boolean
  live?: boolean
  mime: string
}
interface Now {
  key: string
  /** Vidéo YouTube envoyée avec son image. */
  id?: string
  /** Lecteur que l'utilisateur commande (l'image, s'il y en a une). */
  master: HTMLMediaElement
  ours: boolean
  at: number
  /** Façons d'envoyer ce média, de la meilleure à la plus sûre : chacune sert si la télé refuse la précédente. */
  ways: { name: string; get: () => Promise<Source | null> }[]
  wait?: number
}
let now: Now | null = null
let tv = { state: '', time: 0, at: 0 }
let commandAt = 0
let fixedAt = 0
let expected = -1
let timer: number | undefined
let loads = 0
let current = ''

const HERE = isMac ? 'le Mac' : 'le téléphone'
const srcOf = (el: HTMLMediaElement) => el.currentSrc || el.src
const isVideo = (el: HTMLMediaElement) => el instanceof HTMLVideoElement
const tvTime = () => tv.time + (tv.state === 'PLAYING' ? ((Date.now() - tv.at) / 1000) * (now?.master.playbackRate ?? 1) : 0)

/** `true` : image et son ; `false` : la télé ne sert que d'enceinte. */
const PICTURE = 'youfree:tvPicture'
export const tvPicture = () => localStorage.getItem(PICTURE) !== '0'
export function setTvPicture(on: boolean) {
  localStorage.setItem(PICTURE, on ? '1' : '0')
  now = null
  set({})
  tick()
}

function playing(): { key: string; id?: string; master: HTMLMediaElement; src: string } | null {
  const on = [...document.querySelectorAll<HTMLMediaElement>('audio,video')].filter((e) => srcOf(e) && !e.paused && !e.ended)
  const master = on.find(isVideo) ?? on[0]
  if (!master) return null
  const box = master.closest<HTMLElement>('.player')
  // Écran éteint, Android suspend l'image et seul le son continue : c'est toujours la même vidéo.
  if (box?.dataset.id && tvPicture()) return { key: `v:${box.dataset.id}`, id: box.dataset.id, master, src: srcOf(master) }
  const as = (el: HTMLMediaElement) => ({ key: srcOf(el), master, src: srcOf(el) })
  if (!isVideo(master)) return as(master)
  const own = box?.querySelector('audio')
  if (own && srcOf(own)) return as(own)
  // Image seule : son qui n'est pas encore prêt.
  return master.dataset.sound === 'separate' ? null : as(master)
}
/** De quoi donner la piste à la télé : son adresse chez YouTube, ou le fichier gardé en mémoire. */
async function sourceOf(src: string): Promise<Source | null> {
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
/** Image et son : en morceaux (HD, bonne langue), puis plus léger, puis le format tout-en-un 360p, puis le son seul. */
function videoWays(id: string, live: boolean): Now['ways'] {
  const raw = async () => (await getVideoStreams(id).catch(() => null))?.hlsRaw ?? (await getStreamsHls(id)).hlsRaw
  const parts = async (max: number): Promise<Source | null> => {
    const url = await raw()
    const { lang, autoDubAI } = getSettings()
    const r = url ? await hlsForTv(url, max, lang, !!autoDubAI) : null
    return r && { ...r, live, mime: 'application/x-mpegURL' }
  }
  return [
    { name: 'HD', get: () => parts(1080) },
    { name: '720p', get: () => parts(720) },
    {
      name: '360p',
      get: async () => {
        for (const f of [getStreams, getVideoStreams]) {
          const l = (await f(id).catch(() => null))?.formats.filter((x) => x.audio && x.video && /mp4/.test(x.mime))
          const best = l?.sort((x, y) => y.height - x.height)[0]
          if (best) return { url: best.url, mime: 'video/mp4' }
        }
        return null
      },
    },
    {
      name: 'son',
      get: async () => {
        const f = pickAudio((await getVideoStreams(id)).formats, getSettings().lang)
        return f ? { url: f.url, mime: f.mime.split(';')[0] } : null
      },
    },
  ]
}
const b64 = async (b: Uint8Array) =>
  new Promise<string>((ok, ko) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result).split(',')[1])
    r.onerror = () => ko(new Error('Fichier illisible'))
    r.readAsDataURL(new Blob([b as BlobPart]))
  })
const quiet = (p: Promise<unknown>) => void p.catch(() => {})
const local = (note: string) => (quiet(Tele.local()), set({ note }))

function load(p: { key: string; id?: string; master: HTMLMediaElement; src: string }) {
  clearTimeout(now?.wait)
  now = {
    key: p.key,
    id: p.id,
    master: p.master,
    ours: true,
    at: Date.now(),
    ways: p.id ? videoWays(p.id, p.master.duration === Infinity) : [{ name: 'son', get: () => sourceOf(p.src) }],
  }
  void send(now, 'Ce format ne passe pas sur la télé')
}
/** Envoie le média de la prochaine façon possible. */
async function send(mine: Now, why: string) {
  clearTimeout(mine.wait)
  current = ''
  tv = { state: 'BUFFERING', time: mine.master.currentTime, at: Date.now() }
  while (mine.ways.length) {
    const way = mine.ways.shift()!
    try {
      const s = await way.get()
      if (now !== mine || !state.id) return
      if (!s) continue
      // Le titre d'une vidéo arrive parfois juste après son image.
      const named = () => ![undefined, '', 'Youfree', 'Short'].includes(navigator.mediaSession?.metadata?.title)
      for (let i = 0; i < 5 && !named(); i++) await new Promise((r) => setTimeout(r, 200))
      const { bytes, ...rest } = s
      const file = bytes && (isMac ? { bytes } : { b64: await b64(bytes) })
      if (now !== mine || !state.id) return
      const { master } = mine
      const m = navigator.mediaSession?.metadata
      current = `${++loads}`
      commandAt = Date.now()
      set({ note: mine.id ? (way.name === 'son' ? 'Son seulement : la télé refuse l’image de cette vidéo.' : `Image et son · ${way.name}`) : '' })
      log('télé', `${mine.id ?? 'piste'} envoi ${way.name}`)
      await Tele.load({ key: current, ...rest, ...file, title: m?.title || 'Youfree', artist: m?.artist ?? '', art: m?.artwork[0]?.src ?? '', time: master.currentTime, playing: !master.paused || document.hidden, rate: master.playbackRate })
      // Télé muette sur cet envoi (format qu'elle ne sait pas ouvrir) : façon suivante.
      const key = current
      if (mine.ways.length) mine.wait = window.setTimeout(() => now === mine && current === key && tv.state !== 'PLAYING' && tv.state !== 'PAUSED' && void send(mine, 'La télé ne démarre pas cette vidéo'), 20000)
      return
    } catch (e) {
      why = (e as Error).message
      log('télé', `${mine.id ?? 'piste'} ${way.name} KO : ${why}`)
      if (now !== mine || !state.id) return
    }
  }
  mine.ours = false
  local(`${why} : elle reste sur ${HERE}.`)
  toast(why)
}

export function tick() {
  if (!state.id) return
  const p = playing()
  if (!p) {
    // Vidéo tombée sur le lecteur intégré de YouTube : son flux n'est pas accessible.
    if (!now && !state.note && document.querySelector('.player iframe')) set({ note: `Cette vidéo passe par le lecteur YouTube : elle reste sur ${HERE}.` })
  } else if (!now || now.key !== p.key || (!p.id && now.master !== p.master)) return load(p)
  else now.master = p.master
  if (!now?.ours) return
  const { master } = now
  // Lecteur fermé (page quittée) : la télé se tait aussi.
  if (!master.isConnected) {
    clearTimeout(now.wait)
    now = null
    current = ''
    return local('')
  }
  if (master.paused || master.seeking || tv.state !== 'PLAYING' || master.duration === Infinity || Date.now() - Math.max(commandAt, fixedAt) < 4000) return
  // La télé démarre toujours un peu après : c'est le lecteur d'ici qui se cale sur elle.
  const gap = master.currentTime - tvTime()
  // Image ici et son là-bas : calage serré. Tout sur la télé : l'image d'ici n'est qu'un repère.
  const tight = isVideo(master) && !now.id
  if (Math.abs(gap) <= (tight ? 0.35 : 1.5)) return
  fixedAt = Date.now()
  master.currentTime = expected = Math.max(0, tvTime() + (tight ? 0.2 : 0))
}

const command = (f: () => Promise<unknown>) => ((commandAt = Date.now()), quiet(f()))
const mine = (e: Event) => !!state.id && !!now?.ours && e.target === now.master
const listeners: [string, (e: Event) => void][] = [
  [
    'play',
    (e) => {
      if (mine(e) && now!.key === (playing()?.key ?? now!.key)) {
        if (tv.state !== 'IDLE') return command(() => Tele.play())
        // La télé avait fini : rechargée, sauf s'il ne reste que la dernière seconde.
        const { master } = now!
        if (master.loop || !(master.duration - master.currentTime < 3)) now = null
      }
      tick()
    },
  ],
  ['playing', () => tick()],
  // À la fin d'un titre, la télé finit seule sa dernière demi-seconde.
  // Écran éteint, c'est Android qui suspend l'image, pas l'utilisateur : la télé continue.
  ['pause', (e) => mine(e) && !now!.master.ended && !(!isMac && document.hidden && isVideo(now!.master)) && command(() => Tele.pause())],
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
  if (s.error) return void send(now, s.error)
  const was = tv.state
  tv = { state: s.state, time: s.time ?? 0, at: Date.now() }
  const { master } = now
  const alone = Date.now() - commandAt > 2500
  // Vidéo finie sur la télé pendant que l'image d'ici était suspendue : au retour, on enchaîne.
  if (s.state === 'IDLE' && s.idle === 'FINISHED' && master.paused && document.hidden && isFinite(master.duration) && !master.loop) master.currentTime = expected = Math.max(0, master.duration - 0.5)
  // Télécommande de la télé : le Mac suit.
  if (alone && was === 'PLAYING' && s.state === 'PAUSED' && !master.paused) master.pause()
  else if (alone && was === 'PAUSED' && s.state === 'PLAYING' && master.paused && !master.ended) master.play().catch(() => {})
  else if (s.state === 'IDLE' && s.idle === 'FINISHED' && !master.paused && master.duration - master.currentTime > 3 && Date.now() - now.at > 10000) now = null
}

function end() {
  clearInterval(timer)
  clearTimeout(now?.wait)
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
export const canTele = isNative()
