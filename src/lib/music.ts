// Lecteur musique : file d'attente globale, audio seul (économe en données et en batterie).
import { filterTracks } from './topics'
import { useSyncExternalStore } from 'react'
import type { Track } from './innertube'
import { getStreams, getStreamsOther, type Streams } from './stream'
import { audioBlobUrl } from './blobAudio'
import { log } from './log'
import { isSlow } from './net'
import { getSettings } from './storage'
import { clearNowPlaying, setNowPlaying } from './background'

const audio = new Audio()
audio.preload = 'auto'
document.body.appendChild(audio)
/* eslint-disable @typescript-eslint/no-explicit-any */
// Secours : lecteur YouTube intégré invisible (fonctionne quand les flux directs sont refusés).
let yt: any = null
let ytReady: Promise<void> | null = null
let ytTimer: number | undefined
/** Numéro du chargement en cours : un ancien chargement qui se termine en retard est ignoré. */
let gen = 0
/** Chargement interrompu (une vidéo a démarré) : « lecture » relance le titre. */
let interrupted = false
let mode: 'audio' | 'embed' = 'audio'
export let lastMusicError = ''
let queue: Track[] = []
let index = -1
/** Position de reprise (fenêtre rouverte pendant la lecture). */
let resumeAt = 0
let state = { track: null as Track | null, playing: false, loading: false, time: 0, duration: 0, error: '' }
const subs = new Set<() => void>()
const emit = (p: Partial<typeof state>) => ((state = { ...state, ...p }), subs.forEach((f) => f()))

// Titre en préparation : annoncé « en lecture », sinon Android laissait le téléphone s'endormir entre deux titres.
const announce = () =>
  state.track && setNowPlaying({ title: state.track.title, artist: state.track.artist, artwork: state.track.thumbnail, time: state.time, duration: state.duration }, state.playing || state.loading, { toggle, next, prev, seek, close: stopMusic })
audio.addEventListener('playing', () => (emit({ playing: true }), announce()))
audio.addEventListener('pause', () => (emit({ playing: false }), announce()))
audio.addEventListener('timeupdate', () => emit({ time: audio.currentTime, duration: audio.duration || 0 }))
audio.addEventListener('durationchange', () => (emit({ duration: audio.duration || 0 }), announce()))
audio.addEventListener('seeked', () => (emit({ time: audio.currentTime }), announce()))
audio.addEventListener('ended', () => mode === 'audio' && next())

/** Lit les flux directs. Renvoie '' si le son démarre (ou si le chargement est dépassé), sinon la raison du refus. */
async function playDirect(id: string, s: Streams, stale: () => boolean): Promise<string> {
  // Plusieurs pistes audio candidates : si l'une est refusée, on passe à la suivante.
  const low = getSettings().audioQuality === 'low' || isSlow()
  // Musique : jamais de doublage automatique, version originale d'abord.
  const cands = s.formats
    .filter((f) => f.audio && !f.video && !f.aiDub)
    .sort((x, y) => Number(!!y.original) - Number(!!x.original))
    .sort((x, y) => (/mp4/.test(y.mime) ? 1 : 0) - (/mp4/.test(x.mime) ? 1 : 0) || (low ? x.bitrate - y.bitrate : y.bitrate - x.bitrate))
    .map((f) => f.url)
  cands.push(...s.formats.filter((f) => f.audio && f.video).map((f) => f.url))
  let ok = false
  // HLS (sans jeton anti-robot) : piste audio seule, lue directement par le téléphone.
  const viaHls = async () => {
    if (ok || !s.hls) return
    try {
      const { hlsAudioUri } = await import('./hls')
      const u = await hlsAudioUri(s.hls, getSettings().lang, false)
      if (!stale() && (await tryPlay(u)) && !stale()) {
        ok = true
        localStorage.setItem('youfree:musicHls', '1')
      }
    } catch (e) {
      log('musique', `${id} HLS KO : ${(e as Error).message}`)
    }
  }
  if (localStorage.getItem('youfree:musicHls') === '1') await viaHls()
  const blob = localStorage.getItem('youfree:audioBlob') === '1'
  const viaUrl = async () => {
    for (const url of cands.slice(0, 2)) {
      if (ok || stale()) return
      ok = await tryPlay(url)
    }
  }
  if (!blob) await viaUrl()
  if (stale()) return ''
  await viaHls()
  if (stale()) return ''
  // Le téléphone refuse les URL audio directes : téléchargement natif puis lecture en mémoire.
  if (!ok) {
    const f = s.formats.filter((x) => x.audio && !x.video && !x.aiDub).sort((x, y) => (/mp4/.test(y.mime) ? 1 : 0) - (/mp4/.test(x.mime) ? 1 : 0) || Math.abs(x.bitrate - 130000) - Math.abs(y.bitrate - 130000))[0]
    if (f) {
      const u = await audioBlobUrl(f.url, f.mime).catch(() => '')
      if (u && !stale() && (await tryPlay(u)) && !stale()) {
        ok = true
        localStorage.setItem('youfree:audioBlob', '1')
      }
    }
    if (stale()) return ''
    // Téléchargement refusé alors qu'il marchait avant : l'adresse directe est réessayée, et le réglage gardé seulement s'il sert.
    if (!ok && blob) {
      await viaUrl()
      if (ok && !stale()) localStorage.removeItem('youfree:audioBlob')
    }
  }
  return ok ? '' : cands.length ? `${cands.length} pistes audio refusées (${audio.error?.message || 'code ' + (audio.error?.code ?? '?')})` : 'aucune piste audio'
}

async function load(i: number, at = 0) {
  if (i < 0 || i >= queue.length) return
  index = i
  const g = ++gen
  const stale = () => g !== gen
  interrupted = false
  const t = queue[i]
  emit({ track: t, loading: true, time: 0, error: '' })
  // Une seule source de son : la vidéo ouverte et l'ancien lecteur intégré se taisent.
  window.dispatchEvent(new Event('youfree:music'))
  if (mode === 'embed') yt?.pauseVideo?.()
  mode = 'audio'
  embed = null
  // L'ancien titre se tait : il continuait pendant le chargement, et sa fin sautait un morceau.
  audio.pause()
  announce()
  resumeAt = at
  try {
    // Titre enregistré sur le téléphone : lecture locale, sans connexion.
    const { offlineUrl } = await import('./offline')
    const local = await offlineUrl(t.id)
    if (stale()) return
    if (local && (await tryPlay(local))) return
    if (stale()) return
    const s = await getStreams(t.id)
    if (stale()) return
    let why = await playDirect(t.id, s, stale)
    if (stale()) return
    if (why) {
      // Flux refusés : un autre client YouTube donne souvent des adresses acceptées.
      log('musique', `${t.id} ${s.client} KO : ${why} → autre client`)
      const o = await getStreamsOther(t.id, s.client).catch((e) => ((why += ` · ${(e as Error).message}`), null))
      if (stale()) return
      if (o) why = await playDirect(t.id, o, stale)
      if (stale()) return
    }
    if (why) throw new Error(why)
    emit({ loading: false })
    // Complète la file avec les titres suggérés par YouTube Music.
    if (i >= queue.length - 2) {
      const more = await (await import('./innertube')).musicUpNext(t.id).catch(() => [])
      if (stale()) return
      const seen = new Set(queue.map((x) => x.id))
      queue = [...queue, ...filterTracks(more).filter((x) => !seen.has(x.id))]
    }
  } catch (e) {
    if (stale()) return
    lastMusicError = (e as Error).message
    log('musique', `${t.id} direct KO : ${lastMusicError} → lecteur intégré`)
    // Bascule sur le lecteur intégré invisible plutôt que de rester muet.
    try {
      await playEmbed(t, stale)
    } catch (e2) {
      if (!stale()) (emit({ error: `Lecture impossible : ${lastMusicError} / ${(e2 as Error).message}`, playing: false, loading: false }), announce())
    }
  } finally {
    if (!stale() && !searching()) emit({ loading: false })
  }
}

// Codes du lecteur intégré : vidéo supprimée ou privée (100), lecture hors de YouTube interdite par l'ayant droit (101 et 150).
const REFUSED = [100, 101, 150]
/** Titre confié au lecteur intégré : autres versions à essayer si YouTube refuse celle-ci. */
let embed: { track: Track; at: number; stale: () => boolean; others?: string[]; busy?: boolean } | null = null
const searching = () => !!embed?.busy

/** Autres mises en ligne du même titre (même artiste, même version), les plus ressemblantes d'abord. */
async function otherVersions(t: Track): Promise<string[]> {
  const [{ musicSearch, search }, { score, seconds }] = await Promise.all([import('./innertube'), import('./importer')])
  const main = t.artist.split(/[,&;]/)[0].trim()
  const q = `${main} ${t.title}`.trim()
  const want: [string, string, number] = [t.title, t.artist, seconds(t.duration)]
  const songs = filterTracks(await musicSearch(q).catch(() => []))
  // Vidéos classiques : « Artiste - Titre (Lyrics) », l'habillage du nom est retiré avant de comparer.
  const bare = (s: string) => {
    const i = s.toLowerCase().indexOf(main.toLowerCase())
    return (main && i >= 0 ? s.slice(0, i) + s.slice(i + main.length) : s)
      .replace(/[([][^)\]]*\b(?:lyrics?|paroles|audio|video|vidéo|clip|visualizer)\b[^)\]]*[)\]]|\b(?:lyrics?|paroles)\b/gi, ' ')
      .replace(/^[\s\-–—:|]+|[\s\-–—:|]+$/g, '')
  }
  const { videos } = await search(q).catch(() => ({ videos: [] }))
  const clips = filterTracks(
    videos
      .filter((v) => !v.live && !v.isShort)
      .map((v) => ({ id: v.id, title: bare(v.title), artist: v.title.toLowerCase().includes(main.toLowerCase()) ? t.artist : v.channelTitle, thumbnail: v.thumbnail, duration: v.durationSec ? `${Math.floor(v.durationSec / 60)}:${String(v.durationSec % 60).padStart(2, '0')}` : undefined })),
  )
  const ranked = [...songs, ...clips].map((x) => ({ id: x.id, s: score(want, x) })).filter((x) => x.id !== t.id && x.s >= 0.6)
  return [...new Set(ranked.sort((a, b) => b.s - a.s).map((x) => x.id))].slice(0, 4)
}

async function embedError(code: number) {
  const e = embed
  if (mode !== 'embed' || !e || e.stale() || e.busy) return
  if (REFUSED.includes(code)) {
    e.busy = true
    emit({ loading: true })
    e.others ??= await otherVersions(e.track).catch(() => [])
    if (e.stale()) return
    e.busy = false
    const id = e.others.shift()
    if (id) {
      log('musique', `${e.track.id} refusé par le lecteur intégré (code ${code}) → autre version ${id}`)
      return void yt.loadVideoById(id, e.at || undefined)
    }
  }
  log('musique', `${e.track.id} lecteur intégré KO : code ${code} ; flux direct : ${lastMusicError}`)
  emit({ error: `Lecture impossible : ${REFUSED.includes(code) ? 'YouTube bloque ce titre hors de son site' : 'lecteur intégré en erreur'} (code ${code}). Flux direct : ${lastMusicError}`, playing: false, loading: false })
  announce()
}

async function playEmbed(t: Track, stale: () => boolean) {
  const id = t.id
  audio.pause()
  mode = 'embed'
  const { loadYT } = await import('../components/Player')
  const YT = await loadYT()
  if (stale()) return
  embed = { track: t, at: resumeAt, stale }
  if (!ytReady) {
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;width:1px;height:1px;left:-10px;bottom:0;opacity:0;pointer-events:none'
    const div = document.createElement('div')
    host.appendChild(div)
    document.body.appendChild(host)
    ytReady = new Promise<void>((res) => {
      yt = new YT.Player(div, {
        host: 'https://www.youtube-nocookie.com',
        width: 1,
        height: 1,
        videoId: id,
        playerVars: { autoplay: 1, controls: 0, playsinline: 1, origin: location.origin },
        events: {
          onReady: () => res(),
          onStateChange: (e: any) => {
            if (mode !== 'embed') return void (e.data === YT.PlayerState.PLAYING && yt.pauseVideo())
            if (e.data === YT.PlayerState.ENDED) next()
            if (e.data === YT.PlayerState.PLAYING) (emit({ playing: true, loading: false, error: '' }), announce())
            if (e.data === YT.PlayerState.PAUSED) (emit({ playing: false }), announce())
          },
          onError: (e: any) => void embedError(Number(e.data)),
        },
      })
    })
  }
  await ytReady
  if (stale()) return
  yt.loadVideoById(id, resumeAt || undefined)
  resumeAt = 0
  yt.playVideo()
  clearInterval(ytTimer)
  ytTimer = window.setInterval(() => mode === 'embed' && yt?.getCurrentTime && emit({ time: yt.getCurrentTime(), duration: yt.getDuration() || 0 }), 500)
}

function tryPlay(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (v: boolean) => (audio.removeEventListener('playing', yes), audio.removeEventListener('error', no), clearTimeout(t), resolve(v))
    const yes = () => {
      if (resumeAt > 1) audio.currentTime = resumeAt
      resumeAt = 0
      done(true)
    }
    const no = () => done(false)
    const t = setTimeout(() => done(!audio.paused && audio.currentTime > 0), 10000)
    audio.addEventListener('playing', yes)
    audio.addEventListener('error', no)
    audio.src = url
    audio.play().catch(() => {})
  })
}

export const playTracks = (list: Track[], start = 0) => ((queue = list.slice()), load(start))
export const next = () => load(index + 1)
export const prev = () => (state.time > 3 || index <= 0 ? seek(0) : load(index - 1))
export const musicPlaying = () => state.playing
export const getQueue = () => ({ queue, index })
export const playAt = (i: number) => load(i)
const embedPlaying = () => yt?.getPlayerState?.() === 1
export function pauseMusic() {
  // Titre encore en préparation : on l'annule, sinon il démarrerait par-dessus la vidéo.
  if (state.loading) {
    gen++
    interrupted = true
    emit({ loading: false, playing: false })
    announce()
  }
  if (mode === 'embed') yt?.pauseVideo?.()
  else audio.pause()
}
export function toggle() {
  if (interrupted) return void load(index, state.time)
  // Pause pendant la préparation : on annule, sinon le titre démarrait quand même.
  if (state.loading) return pauseMusic()
  if (mode === 'embed') return void (embedPlaying() ? yt?.pauseVideo?.() : (window.dispatchEvent(new Event('youfree:music')), yt?.playVideo?.()))
  if (!audio.paused) return audio.pause()
  window.dispatchEvent(new Event('youfree:music'))
  audio.play().catch(() => load(index))
}
export const seek = (t: number) => void (mode === 'embed' ? (yt?.seekTo?.(t, true), emit({ time: t }), announce()) : (audio.currentTime = t))
/** Ce qui joue, pour reprendre dans une fenêtre rouverte. */
export const getMusicState = () => (state.track ? { queue: queue.slice(Math.max(0, index - 20), index + 200), index: Math.min(index, 20), time: state.time, paused: !state.playing && !state.loading } : null)
export function resumeMusic(m: { queue: Track[]; index: number; time: number; paused?: boolean }) {
  queue = m.queue
  if (!m.paused) return void load(m.index, m.time)
  // Mise en pause depuis le bandeau : le titre est là, « lecture » reprend au même endroit.
  index = m.index
  interrupted = true
  emit({ track: queue[index] ?? null, time: m.time, playing: false, loading: false })
  announce()
}
/** Titre en cours : ne réveille pas les longues listes à chaque seconde de lecture. */
export const usePlayingId = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state.track?.id)
export function stopMusic() {
  gen++
  interrupted = false
  mode = 'audio'
  clearInterval(ytTimer)
  audio.pause()
  audio.removeAttribute('src')
  yt?.stopVideo?.()
  queue = []
  index = -1
  emit({ track: null, playing: false, loading: false, error: '' })
  clearNowPlaying()
}
export const useMusic = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  )
