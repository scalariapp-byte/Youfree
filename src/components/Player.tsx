// Lecteur : embed youtube-nocookie (via l'API IFrame, pour reprendre la lecture)
// ou une instance Invidious (aucune publicité, mais dépend d'un serveur tiers).
import { useCallback, useEffect, useRef, useState } from 'react'
import { getSettings, useSettings, updatePosition, saveSettings } from '../lib/storage'
import { Icon } from './Icon'
import { clearNowPlaying, nowPlayingOwner, setNowPlaying } from '../lib/background'
import { musicPlaying, pauseMusic } from '../lib/music'
import { DEVICE, canUseLocal } from '../lib/nativeFetch'
import { audioChoices, getVideoStreams, getStreamsOther, type Streams } from '../lib/stream'
import { audioBlobUrl, streamAudioUrl } from '../lib/blobAudio'
import { log } from '../lib/log'
import { netCap } from '../lib/net'
import { localFetch } from '../lib/nativeFetch'
import { SB_CATEGORIES, emitTime, skipCats, sponsorSegments, type Segment } from '../lib/extras'
import { tlog } from '../lib/tapdiag'
import { LANGS } from '../lib/i18n'
import { useGestures } from './PlayerGestures'

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    YT?: any
    onYouTubeIframeAPIReady?: () => void
  }
}

let ytApi: Promise<any> | null = null
export function loadYT() {
  if (!ytApi) {
    ytApi = new Promise((resolve, reject) => {
      if (window.YT?.Player) return resolve(window.YT)
      window.onYouTubeIframeAPIReady = () => resolve(window.YT)
      const s = document.createElement('script')
      s.src = 'https://www.youtube.com/iframe_api'
      // Hors connexion ou bloqué : on le dit, et on pourra réessayer (sinon l'attente était sans fin).
      s.onerror = () => {
        s.remove()
        ytApi = null
        reject(new Error('lecteur YouTube injoignable'))
      }
      document.head.appendChild(s)
    })
  }
  return ytApi
}

// Anti-écho : tous les éléments son/image créés par les lecteurs, même retirés de la page
// (un <audio> détaché continue de jouer). Quand un lecteur démarre, tous les autres se taisent.
const allMedia = new Set<HTMLMediaElement>()
function silenceOthers(owner: HTMLElement | null) {
  allMedia.forEach((el) => {
    if (el.isConnected && owner && owner.contains(el)) return
    el.pause()
    if (!el.isConnected) allMedia.delete(el)
  })
}

/** Minuterie de veille : gardée d'une vidéo à l'autre (elle s'annulait à chaque vidéo suivante). */
let sleepTimer = { min: 0, at: 0 }

/** Lecteur natif sans pub : vidéo et audio séparés, synchronisés. */
function DirectPlayer({ id, start, onEnded, onFail: giveUp, loop, bare, mini, paused, title = '', artist = '' }: { id: string; start: number; onEnded?: () => void; onFail: (why: string) => void; loop?: boolean; bare?: boolean; mini?: boolean; paused?: boolean; title?: string; artist?: string }) {
  const settings = useSettings()
  const [s, setS] = useState<Streams | null>(null)
  const rescue = useRef(0)
  const hlsPinned = useRef(false)
  const lastDrop = useRef(0)
  // Shorts carrés ou horizontaux : affichés en entier (bandes noires), comme sur YouTube, au lieu d'être zoomés.
  const [wide, setWide] = useState(false)
  /** Avant d'abandonner : 1) format image+son tout-en-un, 2) autre client YouTube, 3) repli. */
  const onFail = (why: string) => {
    const cur = s
    // Variante HLS choisie refusée : on rend la main au lecteur sur la liste HLS complète.
    if (cur?.hls && hlsPinned.current && src !== cur.hls) {
      hlsPinned.current = false
      log(bare ? 'short' : 'vidéo', `${id} ${why} → HLS automatique`)
      setAudioSrc('')
      setS({ ...cur, audio: undefined, qualities: [], video: cur.hls })
      setSrc(cur.hls)
      return
    }
    if (cur && rescue.current === 0 && !(cur.hls && src === cur.hls)) {
      rescue.current = 1
      const prog = cur.formats.filter((f) => f.audio && f.video).sort((a, b) => b.height - a.height)[0]
      if (prog) {
        log(bare ? 'short' : 'vidéo', `${id} ${why} → format tout-en-un ${prog.height}p`)
        setAudioSrc('')
        setS({ ...cur, audio: undefined, qualities: [{ height: prog.height, url: prog.url }], video: prog.url })
        setSrc(prog.url)
        return
      }
    }
    if (cur && rescue.current <= 1) {
      rescue.current = 2
      if (cur.client.includes('jeton')) import('../lib/potoken').then((m) => m.markPotBad(why))
      log(bare ? 'short' : 'vidéo', `${id} ${why} → essai d'un autre client que ${cur.client}`)
      getStreamsOther(id, cur.client).then(
        (r) => {
          triedA.current = []
          triedQ.current = []
          readyFor.current = ''
          // Client à faible qualité directe (IOS) : HLS, qui marche sans jeton.
          if (r.hls && (!r.qualities.length || r.qualities[0].height < 480)) {
            setAudioSrc('')
            setS({ ...r, audio: undefined, qualities: [], video: r.hls })
            setSrc(r.hls)
            return
          }
          setS(r)
          setSrc((r.qualities.find((q) => q.height <= 1080) ?? r.qualities[r.qualities.length - 1])?.url ?? r.video)
          const fmt = r.formats.find((f) => f.url === r.audio)
          if (fmt) audioBlobUrl(fmt.url, fmt.mime).then(setAudioSrc, () => setAudioSrc(r.audio!))
          else setAudioSrc('')
        },
        () => giveUp(why),
      )
      return
    }
    giveUp(why)
  }
  const [src, setSrc] = useState('')
  const [panel, setPanel] = useState(false)
  // Sous-titres (fichier VTT en mémoire) et passages SponsorBlock.
  const [cc, setCc] = useState<{ key: string; src: string; lang: string } | null>(null)
  const [segs, setSegs] = useState<Segment[]>([])
  const skipped = useRef(new Set<number>())
  const [audioSrc, setAudioSrc] = useState('')
  const [hlsTracks, setHlsTracks] = useState<{ url: string; label: string; original: boolean; ai: boolean; lang: string; mime: string }[]>([])
  const readyFor = useRef('')
  const triedQ = useRef<string[]>([])
  const triedA = useRef<string[]>([])
  const pos = useRef(0)
  const [stats, setStats] = useState(settings.showStats)
  const mountAt = useRef(performance.now())
  const [marks, setMarks] = useState<Record<string, number>>({})
  const mark = (k: string) => setMarks((m) => (m[k] ? m : { ...m, [k]: Math.round(performance.now() - mountAt.current) }))
  const [looping, setLooping] = useState(false)
  const [sleep, setSleepState] = useState(() => (!bare && sleepTimer.at > Date.now() ? sleepTimer.min : 0))
  const setSleep = (m: number) => ((sleepTimer = { min: m, at: m ? Date.now() + m * 60_000 : 0 }), setSleepState(m), m && setSleepKey((k) => k + 1))
  const [sleepKey, setSleepKey] = useState(0)
  useEffect(() => {
    if (!v.current) return
    if (paused) v.current.pause()
    else v.current.play().catch(() => {})
  }, [paused, s])
  // Minuterie de veille : met en pause après N minutes.
  useEffect(() => {
    if (!sleep) return
    // Le son séparé aussi : écran éteint, il continuait après la fin de la minuterie.
    const t = setTimeout(() => (v.current?.pause(), a.current?.pause(), setSleep(0)), Math.max(0, sleepTimer.at - Date.now()))
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sleep, sleepKey])
  const v = useRef<HTMLVideoElement>(null)
  // Effet « verre dépoli » coupé tant qu'une vidéo est à l'écran : sur les écrans très denses,
  // le moteur d'Android dessine le flou au mauvais endroit et agrandi (grosses taches sombres).
  useEffect(() => {
    const el = document.documentElement
    el.dataset.videos = String(Number(el.dataset.videos || 0) + 1)
    return () => void (el.dataset.videos = String(Math.max(0, Number(el.dataset.videos || 1) - 1)))
  }, [])
  const a = useRef<HTMLAudioElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  // Titre, artiste et position de départ : lus au bon moment, sans relancer le lecteur quand ils arrivent.
  const metaRef = useRef({ title, artist })
  metaRef.current = { title, artist }
  const startRef = useRef(start)
  /** Mis en pause écran allumé, donc par l'utilisateur (écran éteint, c'est le téléphone qui suspend l'image). */
  const byUser = useRef(false)
  const announceRef = useRef<(() => void) | null>(null)
  const media = useRef<HTMLVideoElement | null>(null)
  // Un <audio> retiré (changement de piste, format tout-en-un) est arrêté : sinon il double le son.
  const audioRef = useCallback((el: HTMLAudioElement | null) => {
    if (!el) a.current?.pause()
    else allMedia.add(el)
    ;(a as { current: HTMLAudioElement | null }).current = el
  }, [])
  const videoRef = useCallback((el: HTMLVideoElement | null) => {
    if (!el) v.current?.pause()
    else allMedia.add(el)
    ;(v as { current: HTMLVideoElement | null }).current = el
  }, [])
  /** Branche une piste audio (URL directe, ou téléchargée par le téléphone si les URL directes sont refusées). */
  const attachTrack = (r: Streams, url: string, alive: () => boolean) => {
    const fmt = r.formats.find((f) => f.url === url)
    if (localStorage.getItem('youfree:audioBlob') === '1' && fmt) {
      // Son progressif : démarre dès le premier morceau ; sinon piste entière en mémoire.
      const live = streamAudioUrl(fmt.url, fmt.mime, () => alive() && audioBlobUrl(fmt.url, fmt.mime).then(setAudioSrc, () => setAudioSrc(url)))
      if (live) setAudioSrc(live)
      else audioBlobUrl(fmt.url, fmt.mime).then((u) => alive() && setAudioSrc(u), () => alive() && setAudioSrc(url))
    } else setAudioSrc(url)
  }
  const pickTrack = (url: string) => {
    if (!s || url === s.audio) return
    pos.current = v.current?.currentTime ?? pos.current
    triedA.current = []
    readyFor.current = ''
    const next = { ...s, audio: url }
    setS(next)
    attachTrack(next, url, () => true)
  }
  // Image qui porte déjà son propre son (HLS, format tout-en-un) + piste séparée choisie : on coupe le son de l'image.
  const ownSound = !!s && !s.qualities.some((q) => q.url === src)
  const muteVideo = !!(s?.audio && audioSrc && ownSound)
  const muteRef = useRef(muteVideo)
  muteRef.current = muteVideo
  /** Passage « couper le son » de SponsorBlock en cours (à ne pas confondre avec le son coupé par l'utilisateur). */
  const sbMuted = useRef(false)
  useEffect(() => {
    // Seulement quand la piste séparée arrive ou part : le choix « muet » de l'utilisateur est respecté.
    if (!muteVideo) return
    const el = v.current
    if (el) el.muted = true
    return () => void (el && (el.muted = false))
  }, [muteVideo])
  useEffect(() => {
    let ok = true
    getVideoStreams(id).then(
      (r) => {
        if (!ok) return
        // HLS si les flux directs plafonnent sous 480p (cas du client IOS), Shorts compris : sinon ils restent en 240p.
        const low = !r.qualities.length || r.qualities[0].height < 480
        if (r.hls && low) {
          // Le lecteur ne lit que la piste par défaut du HLS : si une version dans ta langue existe,
          // on la joue à part (piste audio HLS seule, sans jeton anti-robot).
          r = { ...r, audio: undefined, qualities: [], video: r.hls }
          const base = r
          import('../lib/hls').then(async ({ hlsMaster, bestAudios, pickHlsAudio }) => {
            const m = await hlsMaster(base.hls!)
            if (!ok) return
            // Image : on choisit nous-mêmes la meilleure variante. Laissé seul, le lecteur d'Android
            // reste souvent bloqué en 360p, même en Wi-Fi.
            const cap = Math.min(bare ? 1080 : settings.quality, netCap())
            const byH = new Map<number, (typeof m.variants)[number]>()
            for (const x of m.variants) if (x.height && (!byH.get(x.height) || x.bandwidth > byH.get(x.height)!.bandwidth)) byH.set(x.height, x)
            const vars = [...byH.values()].sort((x, y) => y.height - x.height)
            const best = vars.find((x) => x.height <= cap) ?? vars[vars.length - 1]
            const sep = !!best?.audioGroup && m.audios.length > 0
            const snd = sep ? pickHlsAudio(m, getSettings().lang, !!getSettings().autoDubAI) : undefined
            if (best && (!sep || snd)) {
              log(bare ? 'short' : 'vidéo', `${id} HLS ${best.height}p choisi${snd ? `, son « ${snd.name || snd.lang} »` : ''}`)
              hlsPinned.current = true
              setS((cur) => (cur ? { ...cur, qualities: vars.map((x) => ({ height: x.height, url: x.uri })), audio: snd?.uri } : cur))
              setSrc(best.uri)
              setAudioSrc(snd?.uri ?? '')
            }
            const list = bestAudios(m)
            setHlsTracks(
              list
                .map((a) => ({ url: a.uri, label: `${a.name.replace(/\s*\(?(original|dubbed|auto[^)]*)\)?/gi, '').trim() || a.lang || 'Piste'}${a.original ? ' (original)' : ''}${a.aiDub ? ' · IA' : ''}`, original: a.original || (list.length === 1 && a.isDefault), ai: a.aiDub, lang: a.lang, mime: '' }))
                .sort((x, y) => Number(y.original) - Number(x.original) || Number(x.ai) - Number(y.ai) || x.label.localeCompare(y.label)),
            )
            const pick = list.length > 1 ? pickHlsAudio(m, getSettings().lang, !!getSettings().autoDubAI) : undefined
            if (!hlsPinned.current && pick && !pick.original && pick.lang === getSettings().lang) {
              log('vidéo', `${id} piste « ${pick.name} » choisie`)
              setS((cur) => (cur ? { ...cur, audio: pick.uri } : cur))
              setAudioSrc(pick.uri)
            }
          }, (e) => log('vidéo', `${id} pistes HLS KO : ${(e as Error).message}`))
        }
        mark('flux')
        log(bare ? 'short' : 'vidéo', `${id} flux ok client=${r.client} qualités=${r.qualities.map((q) => q.height).join(',') || 'hls'} audio=${r.audio ? 'séparé' : 'aucun'} mode=${localStorage.getItem('youfree:audioBlob') === '1' ? 'blob' : 'direct'}`)
        setS(r)
        if (r.audio) attachTrack(r, r.audio, () => ok)
        // Shorts : 1080p (écran de téléphone) ; vidéos : qualité préférée.
        // Qualité de départ limitée par la connexion (mauvais réseau : 144p-480p).
        const cap = Math.min(bare ? 1080 : settings.quality, netCap())
        setSrc((r.qualities.find((q) => q.height <= cap) ?? r.qualities[r.qualities.length - 1])?.url ?? r.video)
      },
      (e) => (log('vidéo', `${id} flux KO : ${(e as Error).message}`), ok && onFail((e as Error).message)),
    )
    return () => {
      ok = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])
  // Shorts : pause quand on quitte l'appli (la musique, elle, continue), reprise au retour.
  // Boucle : on repart au début juste avant la fin (sinon l'image reste figée quelques secondes
  // sur la dernière image pendant que le flux HLS « attend » une suite qui n'existe pas).
  useEffect(() => {
    const video = v.current
    if (!video || !s) return
    let wasPlaying = false
    const onVis = () => {
      if (!bare || getSettings().shortsBackground) return
      if (document.hidden) {
        wasPlaying = !video.paused
        video.pause()
        a.current?.pause()
      } else if (wasPlaying && !pausedRef.current && !musicPlaying()) video.play().catch(() => {})
    }
    document.addEventListener('visibilitychange', onVis)
    let lastT = -1
    let still = 0
    const watch = setInterval(() => {
      if (!(loop || looping) || video.paused || !video.duration || !isFinite(video.duration)) return
      const left = video.duration - video.currentTime
      still = Math.abs(video.currentTime - lastT) < 0.01 ? still + 1 : 0
      lastT = video.currentTime
      if (left < 0.3 || (left < 1.5 && still >= 3)) {
        log(bare ? 'short' : 'vidéo', `${id} boucle relancée (fin ${left.toFixed(2)} s, bloquée ${still})`)
        video.currentTime = 0
        if (a.current) a.current.currentTime = 0
        video.play().catch(() => {})
        still = 0
      }
    }, 250)
    return () => (document.removeEventListener('visibilitychange', onVis), clearInterval(watch))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, bare, loop, looping])
  useEffect(() => {
    const video = v.current
    const audio = a.current
    if (!video || !s) return
    // Changement de qualité : on reprend là où on en était.
    const t0 = pos.current || video.currentTime || startRef.current
    if (Math.abs(video.currentTime - t0) > 1) video.currentTime = t0
    media.current = video
    // `audio` est absent quand le flux contient déjà son et image (HLS, tout-en-un) : le reste s'applique quand même.
    const sync = () => {
      if (document.hidden || !audio) return
      // Recalage seulement si l'écart est net et qu'aucun recalage n'est en cours.
      if (!audio.seeking && Math.abs(audio.currentTime - video.currentTime) > 0.4) audio.currentTime = video.currentTime
      // L'image joue mais pas le son (piste arrivée en retard, fin de boucle…) : on relance le son.
      if (!video.paused && audio.paused && audio.readyState >= 2) audio.play().catch(() => {})
      // Image en pause (Short hors écran…) : le son aussi, toujours.
      if (video.paused && !audio.paused && !document.hidden) audio.pause()
    }
    // En arrière-plan, le téléphone suspend l'image : on laisse le son continuer,
    // puis on recale l'image sur le son au retour.
    const onVis = () => {
      if (!audio) return
      // Shorts : pause quand on quitte l'appli (sauf si la lecture en arrière-plan est activée).
      if (document.hidden && bare && !getSettings().shortsBackground) {
        video.pause()
        audio.pause()
        return
      }
      if (!document.hidden && bare && !getSettings().shortsBackground && !pausedRef.current) {
        video.play().catch(() => {})
        return
      }
      if (!document.hidden && !audio.paused) {
        video.currentTime = audio.currentTime
        video.play().catch(() => {})
      }
    }
    document.addEventListener('visibilitychange', onVis)
    // Notification et contrôles système (sauf Shorts) ; la musique se met en pause.
    const playing = () => (document.hidden && audio ? audio : video)
    const announce = () =>
      (!bare || getSettings().shortsBackground) &&
      setNowPlaying({ title: metaRef.current.title || (bare ? 'Short' : 'Youfree'), artist: metaRef.current.artist, artwork: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, time: playing().currentTime, duration: video.duration }, !playing().paused, { toggle: () => (playing().paused ? void playing().play().catch(() => {}) : playing().pause()), seek: (t) => ((video.currentTime = t), audio && (audio.currentTime = t), announce()), close: () => (playing().pause(), video.pause(), clearNowPlaying(video)) }, video)
    ;(window as unknown as { __vidzikVideo?: () => unknown }).__vidzikVideo = () => (nowPlayingOwner() === video ? { id, time: playing().currentTime } : null)
    announceRef.current = () => nowPlayingOwner() === video && announce()
    // Réabonnement en pleine lecture (piste ou qualité changée) : la notification suit.
    announceRef.current()
    const onPlay = () => ((byUser.current = false), silenceOthers(box.current), pauseMusic(), announce())
    video.addEventListener('play', onPlay)
    // Une pause ne met à jour la notification que si ce lecteur en est le propriétaire.
    const onPause = () => {
      if (!document.hidden) byUser.current = true
      if (nowPlayingOwner() === video) announce()
    }
    video.addEventListener('pause', onPause)
    // Écran éteint, seul le son joue : c'est lui qui tient la notification à jour.
    const onSound = () => document.hidden && nowPlayingOwner() === video && announce()
    // … et qui prend la main quand l'image n'a pas pu démarrer (vidéo suivante enchaînée écran éteint).
    const onSoundPlay = () => document.hidden && (nowPlayingOwner() === video ? announce() : onPlay())
    audio?.addEventListener('play', onSoundPlay)
    audio?.addEventListener('pause', onSound)
    const on: [string, () => void][] = [
      ['play', () => (sync(), audio?.play().catch(() => {}))],
      ['pause', () => !document.hidden && audio?.pause()],
      ['waiting', () => !document.hidden && audio?.pause()],
      ['playing', () => (sync(), audio?.play().catch(() => {}))],
      ['seeked', sync],
      ['ratechange', () => audio && (audio.playbackRate = video.playbackRate)],
      // Image muette parce que la piste séparée la remplace : cette piste garde son son.
      ['volumechange', () => audio && ((audio.volume = video.volume), muteRef.current || (audio.muted = video.muted))],
    ]
    on.forEach(([e, f]) => video.addEventListener(e, f))
    // Synchro fréquente : le son reprend en moins d'une demi-seconde s'il décroche.
    const fast = setInterval(() => (sync(), video.currentTime > 0 && (pos.current = video.currentTime)), 400)
    // Image bloquée plus de 4 s en pleine lecture : on passe à la qualité inférieure.
    // Pas pendant le démarrage (chargement normal), au plus une fois toutes les 15 s,
    // et jamais sous 480p (sauf connexion vraiment lente) : sinon l'image devient illisible.
    let stallTimer: number | undefined
    let started = false
    const floor = netCap() < 480 ? 0 : 480
    const onWaiting = () => {
      clearTimeout(stallTimer)
      if (!started || Date.now() - lastDrop.current < 15000) return
      stallTimer = window.setTimeout(() => {
        const cur = s.qualities.findIndex((q) => q.url === video.currentSrc || q.url === src)
        const lower = cur >= 0 ? s.qualities[cur + 1] : undefined
        if (lower && lower.height >= floor && video.readyState < 3) {
          lastDrop.current = Date.now()
          log(bare ? 'short' : 'vidéo', `${id} blocage, passage en ${lower.height}p`)
          setSrc(lower.url)
        }
      }, 4000)
    }
    const onFlow = () => ((started = true), clearTimeout(stallTimer))
    const onEnd = () => loop && ((video.currentTime = 0), video.play().catch(() => {}))
    video.addEventListener('waiting', onWaiting)
    video.addEventListener('playing', onFlow)
    video.addEventListener('ended', onEnd)
    let saved = 0
    // Vidéo terminée : la position reste à 0, pour repartir du début la prochaine fois.
    // Direct : pas de position à reprendre.
    const at = () => (video.ended || video.duration === Infinity ? 0 : playing().currentTime)
    const timer = setInterval(() => {
      // Position enregistrée toutes les ~15 s seulement (moins d'écritures, synchro Google possible).
      if (!bare && at() > 5 && Math.abs(at() - saved) >= 15) updatePosition(id, (saved = at()))
    }, 2000)
    return () => {
      on.forEach(([e, f]) => video.removeEventListener(e, f))
      document.removeEventListener('visibilitychange', onVis)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      audio?.removeEventListener('play', onSoundPlay)
      audio?.removeEventListener('pause', onSound)
      announceRef.current = null
      clearInterval(timer)
      clearInterval(fast)
      // Pas de pause ici : cet effet se relance aussi quand la piste audio arrive. À la sortie de la page,
      // `videoRef` et `audioRef` coupent l'image et le son.
      clearTimeout(stallTimer)
      video.removeEventListener('waiting', onWaiting)
      video.removeEventListener('playing', onFlow)
      video.removeEventListener('ended', onEnd)
      if (!bare && at() > 5) updatePosition(id, at())
    }
  }, [s, src, audioSrc, id, bare, loop])
  // Titre arrivé après le début de la lecture : la notification est mise à jour, sans toucher à la vidéo.
  useEffect(() => void announceRef.current?.(), [title, artist])
  // Lecteur retiré de la page : sa notification disparaît.
  useEffect(() => () => void (media.current && clearNowPlaying(media.current)), [])
  // Une musique démarre : la vidéo se met en pause (sinon les deux sons se mélangent).
  useEffect(() => {
    const f = () => (v.current?.pause(), a.current?.pause())
    window.addEventListener('youfree:music', f)
    return () => window.removeEventListener('youfree:music', f)
  }, [])
  // SponsorBlock : récupéré dès le montage (n'attend pas les flux).
  useEffect(() => {
    let ok = true
    skipped.current = new Set()
    sponsorSegments(id).then((l) => ok && setSegs(l), () => {})
    return () => void (ok = false)
  }, [id])
  // Saut demandé par la page (chapitre, horodatage).
  useEffect(() => {
    const f = (e: Event) => {
      const t = (e as CustomEvent<number>).detail
      if (v.current) (v.current.currentTime = t), v.current.play().catch(() => {})
    }
    window.addEventListener('youfree:seek', f)
    return () => window.removeEventListener('youfree:seek', f)
  }, [])
  /** Charge une piste de sous-titres (éventuellement traduite par YouTube) en fichier VTT local. */
  const loadCaption = async (key: string, url: string, lang: string, tlang?: string, silent = false) => {
    if (!key) return setCc(null)
    try {
      const u = new URL(url)
      u.searchParams.set('fmt', 'vtt')
      if (tlang) u.searchParams.set('tlang', tlang)
      const r = await localFetch(u.toString())
      const text = await r.text()
      if (!r.ok || !text.startsWith('WEBVTT')) throw new Error(`HTTP ${r.status}`)
      setCc({ key, src: URL.createObjectURL(new Blob([text], { type: 'text/vtt' })), lang: tlang ?? lang })
    } catch (e) {
      log('vidéo', `${id} sous-titres KO : ${(e as Error).message}`)
      if (!silent) window.dispatchEvent(new CustomEvent('youfree:toast', { detail: 'Sous-titres indisponibles pour cette vidéo' }))
    }
  }
  // Sous-titres activés : ta langue (créateur, puis automatiques), sinon traduction automatique.
  useEffect(() => {
    if (!s?.captions?.length || cc || !getSettings().captions || bare || mini) return
    const lang = getSettings().lang
    const list = s.captions
    const mine = list.find((c) => c.lang.startsWith(lang) && !c.auto) ?? list.find((c) => c.lang.startsWith(lang))
    if (mine) loadCaption(mine.url, mine.url, mine.lang, undefined, true)
    else loadCaption(`tr-${lang}`, (list.find((c) => !c.auto) ?? list[0]).url, list[0].lang, lang, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s?.captions])
  useEffect(() => () => void (cc && URL.revokeObjectURL(cc.src)), [cc])
  /** Fin de la vidéo : signalée une seule fois, par l'image ou (écran éteint) par le son. */
  const finished = useRef(false)
  const finish = () => {
    if (finished.current) return
    finished.current = true
    updatePosition(id, 0)
    onEnded?.()
  }
  const onTime = (el: HTMLMediaElement) => {
    if (finished.current && el.currentTime < (el.duration || 0) - 1) finished.current = false
    const t = el.currentTime
    emitTime(id, t, el.duration || 0)
    const cats = skipCats()
    segs.forEach((g, i) => {
      if (!cats.includes(g.category) || t < g.start || t >= g.end - 0.3) return
      if (g.action === 'mute') return
      if (skipped.current.has(i)) return
      skipped.current.add(i)
      el.currentTime = g.end
      // Écran éteint, image et son avancent chacun de leur côté : les deux sautent.
      if (document.hidden) for (const x of [v.current, a.current]) if (x && x !== el) x.currentTime = g.end
      const label = SB_CATEGORIES.find((c) => c[0] === g.category)?.[1] ?? 'Passage'
      window.dispatchEvent(new CustomEvent('youfree:toast', { detail: `${label} sauté (${Math.round(g.end - g.start)} s)` }))
    })
    // Passage « couper le son » : coupé au début, remis à la fin. Un son coupé par l'utilisateur le reste.
    const inMute = segs.some((g) => g.action === 'mute' && cats.includes(g.category) && t >= g.start && t < g.end)
    if (el !== v.current) return
    const out = muteVideo ? a.current : el
    if (out && inMute !== sbMuted.current && (!inMute || !out.muted)) {
      sbMuted.current = inMute
      out.muted = inMute
    }
  }
  const gest = useGestures(v, box, bare || mini, !!s)
  const tracks = !s ? [] : src === s.hls && s.hls ? hlsTracks : audioChoices(s.formats)
  if (!s) return <div className="player loading-player" />
  return (
    <div className="player" ref={box} data-id={id}>
      <video
        ref={videoRef}
        src={src}
        // Lu par la diffusion sur la télé : le son de cette image est une piste à part.
        data-sound={s.audio && !ownSound ? 'separate' : undefined}
        poster={`https://i.ytimg.com/vi/${id}/${bare ? 'oar2' : 'hqdefault'}.jpg`}
        data-source={src && (src === s.hls || /m3u8|hls_playlist|hls_variant/.test(src)) ? 'HLS' : s.client}
        autoPlay={!paused}
        preload="auto"
        playsInline
        controls={!bare && !mini}
        loop={loop || looping}
        style={{ objectFit: bare ? (wide ? 'contain' : 'cover') : settings.fit }}
        onLoadedMetadata={(e) => (bare && setWide(e.currentTarget.videoWidth / (e.currentTarget.videoHeight || 1) > 0.7), (e.currentTarget.playbackRate = settings.speed), localStorage.setItem('youfree:speedNow', String(settings.speed)), mark('métadonnées'))}
        onTimeUpdate={(e) => onTime(e.currentTarget)}
        onPlaying={() => (mark('première image'), log(bare ? 'short' : 'vidéo', `${id} image ok, son ${a.current ? (a.current.paused ? 'EN PAUSE' : 'joue') : 'absent'}`))}
        onEnded={finish}
        onError={() => {
          // Qualité refusée par le serveur : on tente les autres avant de se replier.
          const curH = s.qualities.find((q) => q.url === src)?.height ?? Infinity
          const untried = s.qualities.filter((q) => q.url !== src && !triedQ.current.includes(q.url))
          // D'abord la qualité juste en dessous, puis les autres.
          const rest = [...untried.filter((q) => q.height < curH), ...untried.filter((q) => q.height >= curH).reverse()]
          if (rest.length && triedQ.current.length < 3) {
            triedQ.current.push(src)
            log(bare ? 'short' : 'vidéo', `${id} qualité refusée, essai ${rest[0].height}p`)
            setSrc(rest[0].url)
          } else onFail('lecture refusée par le serveur vidéo')
        }}
      >
        {cc && <track key={cc.key} kind="subtitles" src={cc.src} srcLang={cc.lang} label="Sous-titres" default />}
      </video>
      {gest}
      {bare && !mini && (
        <ShortControls
          inactive={!!paused}
          api={{
            el: () => v.current,
            paused: () => !!v.current?.paused,
            time: () => v.current?.currentTime ?? 0,
            dur: () => v.current?.duration || 0,
            toggle: () => v.current && (v.current.paused ? v.current.play().catch(() => {}) : v.current.pause()),
            seek: (t) => void (v.current && (v.current.currentTime = t)),
          }}
        />
      )}
      {s.audio && audioSrc && (
        <audio
          ref={audioRef}
          src={audioSrc}
          preload="auto"
          loop={loop}
          // Écran éteint : le téléphone suspend l'image, donc sa fin et ses sauts ne sont plus signalés.
          onEnded={(e) => {
            if (!document.hidden) return
            if (looping) return ((e.currentTarget.currentTime = 0), void e.currentTarget.play().catch(() => {}))
            finish()
          }}
          onTimeUpdate={(e) => document.hidden && v.current?.paused !== false && onTime(e.currentTarget)}
          onCanPlay={(e) => {
            // Une seule fois par piste : recaler le son relance « canplay » (boucle infinie sinon).
            if (readyFor.current === audioSrc) return
            readyFor.current = audioSrc
            mark('son')
            log(bare ? 'short' : 'vidéo', `${id} son prêt (${audioSrc.startsWith('blob:') ? 'mémoire' : 'direct'}) en ${Math.round(performance.now() - mountAt.current)} ms`)
            const vid = v.current
            if (vid && !vid.paused) {
              if (Math.abs(e.currentTarget.currentTime - vid.currentTime) > 0.5) e.currentTarget.currentTime = vid.currentTime
              e.currentTarget.play().catch(() => {})
            } else if (vid && document.hidden && !paused && !bare && !byUser.current) {
              // Écran éteint avant que le son soit prêt : il démarre seul.
              const from = vid.currentTime || startRef.current
              if (from > 1) e.currentTarget.currentTime = from
              e.currentTarget.play().catch(() => {})
            }
          }}
          onError={() => {
            // URL directe refusée : on télécharge la piste par la couche native.
            const fmt = s.formats.find((f) => f.url === s.audio)
            log(bare ? 'short' : 'vidéo', `${id} son refusé (${audioSrc.startsWith('blob:') ? 'blob' : 'direct'}) code=${a.current?.error?.code} ${fmt?.mime ?? ''}`)
            if (ownSound) {
              // Doublage injouable : on revient au son d'origine de la vidéo.
              setS({ ...s, audio: undefined })
              setAudioSrc('')
              return
            }
            if (!fmt) return onFail('piste audio refusée')
            localStorage.setItem('youfree:audioBlob', '1')
            // Essaie les autres pistes audio (téléchargées par le téléphone) avant le repli.
            const others = s.formats.filter((f) => f.audio && !f.video && !f.aiDub && !triedA.current.includes(f.url)).sort((x, y) => Number(y.lang === fmt.lang) - Number(x.lang === fmt.lang) || Math.abs(x.bitrate - 130000) - Math.abs(y.bitrate - 130000))
            const next = audioSrc.startsWith('blob:') ? others.find((f) => f.url !== fmt.url) : fmt
            if (!next || triedA.current.length >= 3) return onFail('piste audio refusée')
            triedA.current.push(next.url)
            const viaBlob = () => audioBlobUrl(next.url, next.mime).then(setAudioSrc, (er) => (log('vidéo', `${id} blob KO : ${er.message}`), onFail('piste audio refusée')))
            const live = !audioSrc.startsWith('blob:') ? streamAudioUrl(next.url, next.mime, () => void viaBlob()) : null
            if (live) setAudioSrc(live)
            else viaBlob()
          }}
        />
      )}
      {!bare && !mini && (
        <button className="player-gear" onClick={() => setPanel(!panel)} aria-label="Réglages de lecture">
          <Icon name="settings" size={20} />
        </button>
      )}
      {stats && (
        <div className="stats" onClick={() => setStats(false)}>
          <strong>Statistiques de lecture</strong>
          <LiveQuality video={v} />
          <span>client : {s.client}</span>
          {s.timings.map((t) => (
            <span key={t}>{t}</span>
          ))}
          {Object.entries(marks).map(([k, ms]) => (
            <span key={k}>
              {k} : {ms} ms
            </span>
          ))}
          <span>
            source : {src === s.hls ? 'HLS' : `${s.qualities.find((q) => q.url === src)?.height ?? s.height}p`} · {s.formats.find((f) => f.url === src)?.mime.split(';')[0] ?? ''}{' '}
            {s.formats.find((f) => f.url === src)?.mime.match(/codecs="([^".]+)/)?.[1] ?? ''}
          </span>
          <span>{marks['première image'] ? (marks['première image'] > 3000 ? '⚠ démarrage lent : ' + (marks['flux'] > 1500 ? 'récupération des flux (réseau / YouTube)' : 'chargement de la vidéo (débit)') : '✓ démarrage rapide') : '…'}</span>
        </div>
      )}
      {panel && (
        <div className="player-panel" onClick={(e) => e.stopPropagation()}>
          {!!s.captions?.length && (
            <label>
              Sous-titres
              <div className="opts">
                <button className={!cc ? 'on' : ''} onClick={() => (setCc(null), saveSettings({ captions: false }))}>
                  Non
                </button>
                {s.captions.map((c) => {
                  // L'adresse : deux pistes d'une même langue étaient cochées ensemble.
                  const key = c.url
                  return (
                    <button key={key} className={cc?.key === key ? 'on' : ''} onClick={() => (loadCaption(key, c.url, c.lang), saveSettings({ captions: true }))}>
                      {c.name}
                      {c.auto ? ' (auto)' : ''}
                    </button>
                  )
                })}
                {!s.captions.some((c) => c.lang.startsWith(settings.lang)) && (
                  <button className={cc?.key === `tr-${settings.lang}` ? 'on' : ''} onClick={() => (loadCaption(`tr-${settings.lang}`, s.captions![0].url, s.captions![0].lang, settings.lang), saveSettings({ captions: true }))}>
                    Traduits ({LANGS.find((l) => l.code === settings.lang)?.label ?? settings.lang})
                  </button>
                )}
              </div>
            </label>
          )}
          {segs.length > 0 && (
            <label>
              SponsorBlock
              <span className="muted small-hint">
                {segs.length} passage(s) repéré(s) : {[...new Set(segs.map((g) => SB_CATEGORIES.find((c) => c[0] === g.category)?.[1]))].join(', ')}
              </span>
            </label>
          )}
          <label>
            Vitesse
            <div className="opts">
              {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => (
                <button key={r} className={settings.speed === r ? 'on' : ''} onClick={() => (saveSettings({ speed: r }), localStorage.setItem('youfree:speedNow', String(r)), v.current && (v.current.playbackRate = r))}>
                  {r}×
                </button>
              ))}
            </div>
          </label>
          {tracks.length > 1 && (
            <label>
              Langue audio
              <div className="opts">
                {ownSound && (
                  <button className={!s.audio ? 'on' : ''} onClick={() => (setS({ ...s, audio: undefined }), setAudioSrc(''))}>
                    Son d’origine
                  </button>
                )}
                {tracks
                  .filter((t) => !(ownSound && t.original))
                  .map((t) => (
                    <button key={t.url} className={s.audio === t.url ? 'on' : ''} onClick={() => pickTrack(t.url)}>
                      {t.label}
                    </button>
                  ))}
              </div>
            </label>
          )}
          {s.qualities.length > 1 && (
            <label>
              Qualité
              <div className="opts">
                {s.qualities.map((q) => (
                  <button key={q.url} className={src === q.url ? 'on' : ''} onClick={() => (setSrc(q.url), saveSettings({ quality: q.height }))}>
                    {q.height}p
                  </button>
                ))}
              </div>
            </label>
          )}
          <label>
            Image
            <div className="opts">
              <button className={settings.fit === 'contain' ? 'on' : ''} onClick={() => saveSettings({ fit: 'contain' })}>Ajuster</button>
              <button className={settings.fit === 'cover' ? 'on' : ''} onClick={() => saveSettings({ fit: 'cover' })}>Remplir</button>
            </div>
          </label>
          <label>
            Minuterie
            <div className="opts">
              {[0, 15, 30, 60].map((m) => (
                <button key={m} className={sleep === m ? 'on' : ''} onClick={() => setSleep(m)}>
                  {m ? `${m} min` : 'Non'}
                </button>
              ))}
            </div>
          </label>
          <div className="opts">
            <button className={looping ? 'on' : ''} onClick={() => setLooping(!looping)}>
              <Icon name="refresh" size={16} /> Boucle
            </button>
            {'pictureInPictureEnabled' in document && (
              <button onClick={() => v.current?.requestPictureInPicture?.().catch(() => {})}>Mini-lecteur</button>
            )}
            <button className={stats ? 'on' : ''} onClick={() => setStats(!stats)}>
              <Icon name="chart" size={16} /> Statistiques
            </button>
            <button onClick={() => import('../lib/report').then((r) => r.sendReport())}>
              <Icon name="share" size={16} /> Rapport
            </button>
            <button onClick={() => v.current && (v.current.currentTime -= 10)}>−10 s</button>
            <button onClick={() => v.current && (v.current.currentTime += 10)}>+10 s</button>
          </div>
        </div>
      )}
    </div>
  )
}

export function Player(props: { id: string; start?: number; onEnded?: () => void; loop?: boolean; bare?: boolean; mini?: boolean; paused?: boolean; title?: string; artist?: string }) {
  const settings = useSettings()
  const [failed, setFailed] = useState<{ id: string; why: string } | null>(null)
  useEffect(() => void (failed && log('vidéo', `${failed.id} repli lecteur YouTube : ${failed.why}`)), [failed])
  if (settings.player === 'direct' && canUseLocal() && failed?.id !== props.id)
    return <DirectPlayer key={props.id} id={props.id} start={props.start ?? 0} onEnded={props.onEnded} onFail={(why) => setFailed({ id: props.id, why })} loop={props.loop} bare={props.bare} mini={props.mini} paused={props.paused} title={props.title} artist={props.artist} />
  if (props.paused) return <div className="player" />
  return (
    <>
      <EmbedPlayer {...props} bare={props.bare || props.mini} />
      {failed && !props.bare && <div className="fallback-note">Lecture sans pub impossible ({failed.why}). Lecteur YouTube utilisé.</div>}
    </>
  )
}

function EmbedPlayer({ id, start = 0, onEnded, bare, loop }: { id: string; start?: number; onEnded?: () => void; bare?: boolean; loop?: boolean }) {
  const settings = useSettings()
  const host = useRef<HTMLDivElement>(null)
  const endedRef = useRef(onEnded)
  endedRef.current = onEnded
  const yt = useRef<any>(null)

  useEffect(() => {
    if (settings.player === 'invidious' || !host.current) return
    let player: any
    let timer: number
    let cancelled = false
    const mount = document.createElement('div')
    host.current.replaceChildren(mount)

    // On crée l'iframe nous-mêmes pour fixer la politique de Referer : sans Referer,
    // YouTube refuse la lecture (erreur 153), ce qui arrive dans certaines WebViews.
    const iframe = document.createElement('iframe')
    const origin = encodeURIComponent(location.origin)
    iframe.src = `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&autoplay=1&start=${Math.floor(start)}&rel=0&playsinline=1&iv_load_policy=3${bare ? `&controls=0&fs=0&disablekb=1&modestbranding=1&showinfo=0` : ''}&cc_load_policy=${getSettings().captions ? 1 : 0}&cc_lang_pref=${getSettings().lang}&origin=${origin}`
    iframe.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media'
    iframe.allowFullscreen = true
    iframe.referrerPolicy = 'strict-origin-when-cross-origin'
    iframe.title = 'Lecteur vidéo'
    mount.replaceWith(iframe)

    loadYT().then((YT) => {
      if (cancelled) return
      player = yt.current = new YT.Player(iframe, {
        events: {
          onReady: () => !getSettings().captions && player.unloadModule?.('captions'),
          onStateChange: (e: any) => {
            // Le lecteur intégré coupe aussi la musique en cours.
            if (e.data === YT.PlayerState.PLAYING) pauseMusic()
            if (e.data === YT.PlayerState.ENDED) {
              if (loop) return void (player.seekTo?.(0), player.playVideo?.())
              updatePosition(id, 0)
              endedRef.current?.()
            }
          },
        },
      })
      timer = window.setInterval(() => {
        const t = player?.getCurrentTime?.()
        if (typeof t === 'number' && t > 5) updatePosition(id, t)
      }, 5000)
      // Temps publié chaque seconde (chapitres) + sauts SponsorBlock.
      tick = window.setInterval(() => {
        const t = player?.getCurrentTime?.()
        if (typeof t !== 'number') return
        emitTime(id, t, player?.getDuration?.() || 0)
        const cats = skipCats()
        segsE.forEach((g, i) => {
          if (g.action !== 'skip' || !cats.includes(g.category) || t < g.start || t >= g.end - 0.3 || doneE.has(i)) return
          doneE.add(i)
          player.seekTo?.(g.end, true)
          window.dispatchEvent(new CustomEvent('youfree:toast', { detail: `${SB_CATEGORIES.find((c) => c[0] === g.category)?.[1] ?? 'Passage'} sauté` }))
        })
      }, 1000)
    }, (e) => log('vidéo', `${id} ${(e as Error).message}`))
    let tick: number | undefined
    let segsE: Segment[] = []
    const doneE = new Set<number>()
    sponsorSegments(id).then((l) => (segsE = l), () => {})
    const onSeek = (e: Event) => player?.seekTo?.((e as CustomEvent<number>).detail, true)
    window.addEventListener('youfree:seek', onSeek)
    const onMusic = () => player?.pauseVideo?.()
    window.addEventListener('youfree:music', onMusic)
    // Shorts (lecteur YouTube) : pause quand on quitte l'appli, reprise au retour.
    let wasOn = false
    const onVis = () => {
      if (!bare || getSettings().shortsBackground || !player?.getPlayerState) return
      if (document.hidden) ((wasOn = player.getPlayerState() === 1), player.pauseVideo?.())
      else if (wasOn && !musicPlaying()) player.playVideo?.()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      cancelled = true
      clearInterval(timer)
      clearInterval(tick)
      window.removeEventListener('youfree:seek', onSeek)
      window.removeEventListener('youfree:music', onMusic)
      document.removeEventListener('visibilitychange', onVis)
      try {
        const t = player?.getCurrentTime?.()
        if (typeof t === 'number' && t > 5) updatePosition(id, t)
        player?.destroy?.()
      } catch {
        /* ignore */
      }
    }
    // start n'est lu qu'au montage d'une vidéo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, settings.player])

  if (settings.player === 'invidious') {
    const base = /^https:\/\//i.test(settings.invidiousInstance) ? settings.invidiousInstance.replace(/\/+$/, '') : 'https://yewtu.be'
    return (
      <div className="player">
        <iframe
          // Site tiers : enfermé, il ne peut ni changer la page de l'appli ni ouvrir de fenêtre.
          sandbox="allow-scripts allow-same-origin allow-presentation"
          src={`${base}/embed/${id}?autoplay=1&t=${Math.floor(start)}`}
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          title="Lecteur vidéo"
        />
      </div>
    )
  }
  // Shorts : interface YouTube masquée (titre, chaîne, logo, chapitres) ; un toucher met en pause.
  if (bare)
    return (
      <div className="player bare-embed">
        <div className="embed-crop" ref={host} />
        <ShortControls
          api={{
            paused: () => yt.current?.getPlayerState?.() === 2,
            pause: () => yt.current?.pauseVideo?.(),
            time: () => yt.current?.getCurrentTime?.() ?? 0,
            dur: () => yt.current?.getDuration?.() ?? 0,
            toggle: () => {
              const p = yt.current
              if (!p?.getPlayerState) return
              p.getPlayerState() === 1 ? p.pauseVideo() : p.playVideo()
            },
            seek: (t) => yt.current?.seekTo?.(t, true),
          }}
        />
      </div>
    )
  return <div className="player" ref={host} />
}

interface ShortApi {
  /** Élément vidéo (lecteur direct) : permet de bloquer une relance non demandée. */
  el?: () => HTMLMediaElement | null
  pause?: () => void
  paused(): boolean
  time(): number
  dur(): number
  toggle(): void
  seek(t: number): void
}
const mmss = (t: number) => !Number.isFinite(t) ? '' : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

/**
 * Commandes des Shorts : un toucher met en pause (grand bouton ▶ visible tant que c'est en pause),
 * double toucher à gauche / à droite : −5 s / +5 s, barre de progression à glisser pour avancer ou reculer.
 */
function ShortControls({ api, inactive }: { api: ShortApi; inactive?: boolean }) {
  const apiRef = useRef(api)
  apiRef.current = api
  const [st, setSt] = useState({ p: false, t: 0, d: 0 })
  const [drag, setDrag] = useState<number | null>(null)
  const [hud, setHud] = useState<{ text: string; side: 'l' | 'r'; key: number } | null>(null)
  // Icône affichée seulement après un toucher (jamais pendant le défilement entre deux Shorts).
  const [flash, setFlash] = useState<{ paused: boolean; key: number } | null>(null)
  const bar = useRef<HTMLDivElement>(null)
  const press = useRef<{ x: number; y: number; id: number } | null>(null)
  const tap = useRef<{ t: number; side: string; timer?: number }>({ t: 0, side: '' })
  // Pause voulue par l'utilisateur : toute relance qu'il n'a pas demandée est annulée.
  const userPaused = useRef(false)
  const inactiveRef = useRef(inactive)
  inactiveRef.current = inactive
  const down = useRef<{ x: number; y: number; t: number } | null>(null)
  useEffect(() => {
    userPaused.current = false
    setFlash(null)
  }, [inactive])
  useEffect(() => {
    const el = apiRef.current.el?.()
    if (el) {
      const onPlay = () => {
        if (!userPaused.current || inactiveRef.current) return
        tlog('relance bloquée : la vidéo a redémarré toute seule, remise en pause')
        el.pause()
      }
      el.addEventListener('play', onPlay)
      return () => el.removeEventListener('play', onPlay)
    }
    // Lecteur YouTube intégré : on vérifie l'état régulièrement.
    const i = setInterval(() => {
      const a = apiRef.current
      if (userPaused.current && !inactiveRef.current && !a.paused()) {
        tlog('relance bloquée (lecteur YouTube), remise en pause')
        if (a.pause) a.pause()
        else a.toggle()
      }
    }, 300)
    return () => clearInterval(i)
  }, [])
  const doToggle = (why: string) => {
    const a = apiRef.current
    const wasPaused = a.paused()
    userPaused.current = !wasPaused
    setFlash({ paused: !wasPaused, key: Date.now() })
    tlog(`commande : ${wasPaused ? 'lecture' : 'pause'} (${why}, lecteur ${a.el?.() ? 'direct' : 'YouTube'})`)
    a.toggle()
    window.setTimeout(() => {
      const now = a.paused()
      tlog(`état après 0,3 s : ${now ? 'en pause' : 'en lecture'}`)
      if (now === wasPaused) tlog('commande ignorée par le lecteur')
    }, 300)
  }
  useEffect(() => {
    const tick = () => {
      const a = apiRef.current
      setSt((o) => {
        const n = { p: a.paused(), t: a.time(), d: a.dur() }
        return o.p === n.p && Math.abs(o.t - n.t) < 0.2 && o.d === n.d ? o : n
      })
    }
    tick()
    const i = setInterval(tick, 250)
    return () => clearInterval(i)
  }, [])
  useEffect(() => {
    if (!hud) return
    const t = setTimeout(() => setHud(null), 650)
    return () => clearTimeout(t)
  }, [hud])
  const frac = (x: number) => {
    const r = bar.current!.getBoundingClientRect()
    return Math.min(1, Math.max(0, (x - r.left) / r.width))
  }
  const onTap = (e: { clientX: number; currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect()
    const side = e.clientX < r.left + r.width * 0.25 ? 'l' : e.clientX > r.left + r.width * 0.75 ? 'r' : 'c'
    const now = Date.now()
    const prev = tap.current
    tlog(`toucher reçu (${side === 'l' ? 'gauche' : side === 'r' ? 'droite' : 'centre'})`)
    // Un toucher = pause / lecture tout de suite. Le double toucher sur les bords (option) avance ou recule.
    if (!getSettings().shortsDoubleTap) {
      // Le même toucher reçu deux fois (certains téléphones) : ignoré.
      if (now - prev.t < 350) return tlog('doublon ignoré')
      tap.current = { t: now, side }
      doToggle('toucher')
      return
    }
    if (side !== 'c' && prev.side === side && now - prev.t < 280) {
      clearTimeout(prev.timer)
      const a = apiRef.current
      const d = a.dur() || Infinity
      a.seek(Math.max(0, Math.min(d - 0.3, a.time() + (side === 'r' ? 5 : -5))))
      setHud({ text: side === 'r' ? '+5 s ▶▶' : '◀◀ −5 s', side, key: now })
      tap.current = { t: now, side } // les touchers suivants continuent de sauter
      return
    }
    clearTimeout(prev.timer)
    // Attend un éventuel 2e toucher (côtés) avant de mettre en pause.
    tap.current = { t: now, side, timer: window.setTimeout(() => doToggle('toucher'), side === 'c' ? 0 : 240) }
  }
  const shown = drag ?? (st.d ? st.t / st.d : 0)
  return (
    <>
      <div
        className="short-tap"
        // Toucher détecté au doigt levé (pas au « clic », parfois perdu ou doublé dans la WebView).
        onPointerDown={(e) => (down.current = { x: e.clientX, y: e.clientY, t: Date.now() })}
        onPointerUp={(e) => {
          const d = down.current
          down.current = null
          if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12 || Date.now() - d.t > 700) return
          onTap(e)
        }}
        onPointerCancel={() => (down.current = null)}
        // Secours : si le doigt levé n'est pas arrivé, le clic fait le travail (doublon filtré).
        onClick={(e) => !getSettings().shortsDoubleTap && onTap(e)}
      />
      {flash && !inactive && drag === null && (flash.paused ? st.p : true) && (
        <div key={flash.key} className={`short-paused ${flash.paused ? 'is-paused' : 'is-playing'}`} aria-hidden="true" onAnimationEnd={() => !flash.paused && setFlash(null)}>
          <span className="sp-ring">
            {flash.paused ? (
              <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.9-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z" /></svg>
            ) : (
              <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4.2" height="15" rx="1.4" /><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4" /></svg>
            )}
          </span>
        </div>
      )}
      {hud && (
        <div key={hud.key} className={`gest-hud ${hud.side}`}>
          {hud.text}
        </div>
      )}
      {st.d > 0 && !inactive && (
        <div
          className={`short-seek ${drag !== null ? 'big shown' : ''}`}
          ref={bar}
          // Glisser à l'horizontale = avancer / reculer ; à la verticale = Short suivant (défilement normal).
          onPointerDown={(e) => (press.current = { x: e.clientX, y: e.clientY, id: e.pointerId })}
          onPointerMove={(e) => {
            const p0 = press.current
            if (drag !== null) return setDrag(frac(e.clientX))
            if (!p0) return
            const dx = Math.abs(e.clientX - p0.x)
            const dy = Math.abs(e.clientY - p0.y)
            if (dy > 8 && dy > dx) press.current = null
            else if (dx > 8) (e.currentTarget.setPointerCapture(e.pointerId), setDrag(frac(e.clientX)))
          }}
          onPointerUp={(e) => {
            // Barre invisible : un simple toucher dessus met en pause, seul le glisser avance / recule.
            const tapped = press.current
            press.current = null
            if (drag === null) return void (tapped && onTap(e))
            apiRef.current.seek(frac(e.clientX) * st.d)
            setSt((o) => ({ ...o, t: frac(e.clientX) * st.d }))
            setDrag(null)
          }}
          onPointerCancel={() => ((press.current = null), setDrag(null))}
        >
          {drag !== null && <span className="short-seek-time">{mmss(drag * st.d)} / {mmss(st.d)}</span>}
          <span className="short-seek-track">
            <span className="short-seek-fill" style={{ width: `${shown * 100}%` }} />
            <span className="short-seek-knob" style={{ left: `${shown * 100}%` }} />
          </span>
        </div>
      )}
    </>
  )
}

/** Qualité en direct : image réellement décodée, images perdues, réserve chargée. */
function LiveQuality({ video }: { video: { current: HTMLVideoElement | null } }) {
  const [txt, setTxt] = useState<string[]>([])
  useEffect(() => {
    const read = () => {
      const el = video.current
      if (!el) return
      const q = el.getVideoPlaybackQuality?.()
      let ahead = 0
      for (let i = 0; i < el.buffered.length; i++) if (el.buffered.start(i) <= el.currentTime && el.buffered.end(i) >= el.currentTime) ahead = el.buffered.end(i) - el.currentTime
      const h = Math.min(el.videoWidth, el.videoHeight)
      const lost = q && q.totalVideoFrames ? (q.droppedVideoFrames / q.totalVideoFrames) * 100 : 0
      setTxt([
        `image réelle : ${el.videoWidth}×${el.videoHeight} (${h}p)${h && h < 480 ? ' ⚠ basse' : ''}`,
        `affichage : ${Math.round(el.clientWidth * devicePixelRatio)}×${Math.round(el.clientHeight * devicePixelRatio)} px`,
        `réserve chargée : ${ahead.toFixed(1)} s${ahead < 2 && !el.paused ? ' ⚠ réseau juste' : ''}`,
        `images perdues : ${q?.droppedVideoFrames ?? 0}/${q?.totalVideoFrames ?? 0}${lost > 5 ? ` ⚠ ${DEVICE} à la peine` : ''}`,
      ])
    }
    read()
    const t = setInterval(read, 1000)
    return () => clearInterval(t)
  }, [video])
  return (
    <>
      {txt.map((t) => (
        <span key={t.slice(0, 8)}>{t}</span>
      ))}
    </>
  )
}
