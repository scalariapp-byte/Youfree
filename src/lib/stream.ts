// Lecture et téléchargement sans pub : le téléphone récupère lui-même les flux.
// Plusieurs clients InnerTube sont essayés : le premier qui renvoie des URL directes gagne.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { isMac } from './nativeFetch'
import { getSettings } from './storage'
export interface Fmt {
  url: string
  height: number
  mime: string
  bitrate: number
  audio: boolean
  video: boolean
  /** Piste audio : langue, doublage automatique (IA), version originale, doublage du créateur. */
  lang?: string
  aiDub?: boolean
  original?: boolean
  dubbed?: boolean
  /** Nom de la piste donné par YouTube (« Français », « Anglais (original) »…). */
  name?: string
}

/**
 * Choix de la piste audio : la version dans ta langue si le créateur l'a fournie (jamais un doublage
 * automatique par IA), sinon la version originale.
 */
export function pickAudio(formats: Fmt[], lang: string, allowAI = !!getSettings().autoDubAI): Fmt | undefined {
  const all = formats.filter((f) => f.audio && !f.video)
  const human = all.filter((f) => !f.aiDub)
  const pool = human.length ? human : all
  const inLang = (l: Fmt[]) => l.filter((f) => f.lang && f.lang.toLowerCase().startsWith(lang))
  const mine = inLang(pool)
  // Pas de version humaine dans ta langue : doublage automatique seulement si tu l'as autorisé.
  const ai = !mine.length && allowAI ? inLang(all.filter((f) => f.aiDub)) : []
  const orig = pool.filter((f) => f.original)
  const list = mine.length ? mine : ai.length ? ai : orig.length ? orig : pool
  return bestOf(list)
}
const bestOf = (list: Fmt[]) => [...list].sort((a, b) => (/mp4/.test(b.mime) ? 1 : 0) - (/mp4/.test(a.mime) ? 1 : 0) || b.bitrate - a.bitrate)[0]

const LANG_NAMES: Record<string, string> = {
  fr: 'Français', en: 'Anglais', es: 'Espagnol', de: 'Allemand', it: 'Italien', pt: 'Portugais', ar: 'Arabe', ru: 'Russe', ja: 'Japonais', ko: 'Coréen',
  zh: 'Chinois', hi: 'Hindi', tr: 'Turc', nl: 'Néerlandais', pl: 'Polonais', id: 'Indonésien', th: 'Thaï', vi: 'Vietnamien', uk: 'Ukrainien', bn: 'Bengali',
}

/** Langues audio disponibles pour une vidéo (une entrée par langue, doublages IA signalés). */
export function audioChoices(formats: Fmt[]) {
  const groups = new Map<string, Fmt[]>()
  for (const f of formats.filter((x) => x.audio && !x.video)) {
    const k = `${f.lang ?? '?'}|${f.aiDub ? 'ia' : ''}`
    groups.set(k, [...(groups.get(k) ?? []), f])
  }
  return [...groups.values()]
    .map((l) => {
      const f = bestOf(l)
      const code = (f.lang ?? '').split(/[-_]/)[0].toLowerCase()
      const base = f.name?.replace(/\s*\((original|doublage.*|dubbed.*|auto.*)\)\s*/gi, '').trim() || LANG_NAMES[code] || f.lang || 'Piste'
      const label = `${base}${f.original ? ' (original)' : ''}${f.aiDub ? ' · IA' : ''}`
      return { url: f.url, mime: f.mime, label, lang: code, ai: !!f.aiDub, original: !!f.original }
    })
    .sort((a, b) => Number(b.original) - Number(a.original) || Number(a.ai) - Number(b.ai) || a.label.localeCompare(b.label))
}
export interface Caption {
  url: string
  lang: string
  name: string
  auto: boolean
}
const toCaptions = (info: any): Caption[] =>
  (info?.captions?.caption_tracks ?? []).map((c: any) => ({
    url: c.base_url,
    lang: c.language_code ?? '',
    name: c.name?.text ?? c.name?.toString?.() ?? c.language_code ?? '',
    auto: c.kind === 'asr',
  }))

export interface Streams {
  video: string
  audio?: string
  height: number
  qualities: { height: number; url: string }[]
  formats: Fmt[]
  client: string
  /** Flux HLS (vidéo + son, qualité adaptative jusqu'en 1080p et plus) si le lecteur sait le lire. */
  hls?: string
  /** Adresse HLS brute (même si le lecteur ne sait pas la lire : utile pour télécharger). */
  hlsRaw?: string
  /** Sous-titres proposés par YouTube (créateur ou automatiques). */
  captions?: Caption[]
  /** Durée de chaque tentative de récupération des flux (diagnostic de lenteur). */
  timings: string[]
}

export const canHls = () => !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl')

const CLIENTS = ['ANDROID_VR', 'IOS', 'ANDROID'] as const
const cache = new Map<string, Promise<Streams>>()
/** Après la vérification anti-robot : les flux déjà récupérés (petites qualités) sont oubliés. */
export const clearStreamCache = () => (cache.clear(), videoCache.clear())
export let lastStreamError = ''

async function fetchStreams(id: string, skip?: string, only?: string): Promise<Streams> {
  const yt = await (await import('./innertube')).getClient()
  const errors: string[] = []
  const timings: string[] = []
  const t0 = performance.now()
  const lap = (label: string) => timings.push(`${label} : ${Math.round(performance.now() - t0)} ms`)
  const best = localStorage.getItem('youfree:client')
  const order: string[] = (best && best !== 'POT' ? [best, ...CLIENTS.filter((c) => c !== best)] : [...CLIENTS]).filter((c) => c !== skip)
  // Avec le jeton « je ne suis pas un robot » : flux complets (toutes qualités, pistes audio sans 403).
  if (skip !== 'POT' && !skip?.includes('jeton')) order.unshift('POT')
  if (only) order.splice(0, order.length, only)
  for (let client of order) {
    try {
      let sd: any
      let captions: Caption[] = []
      if (client === 'POT') {
        const { potStreams } = await import('./potoken')
        const r = await potStreams(id).catch((e) => (errors.push(`jeton : ${(e as Error).message}`), null))
        lap('réponse jeton')
        if (!r) continue
        sd = { formats: r.formats, adaptive_formats: [], hls_manifest_url: r.hls }
        captions = r.captions
        client = r.client
      } else {
        const info: any = await yt.getBasicInfo(id, { client: client as (typeof CLIENTS)[number] })
        lap(`réponse ${client}`)
        sd = info.streaming_data
        captions = toCaptions(info)
        if (sd && !skip && !only) localStorage.setItem('youfree:client', client)
        if (!sd) throw new Error(info.playability_status?.reason || info.playability_status?.status || 'pas de flux')
      }
      const formats: Fmt[] = [...(sd.formats ?? []), ...(sd.adaptive_formats ?? [])]
        .filter((f: any) => f.url)
        .filter((f: any) => !f.is_descriptive)
        .map((f: any) => {
          const name: string = f.audio_track?.display_name ?? ''
          return {
            url: f.url, height: f.width && f.height ? Math.min(f.width, f.height) : f.height ?? 0, mime: f.mime_type ?? '', bitrate: f.bitrate ?? 0, audio: !!f.has_audio, video: !!f.has_video,
            lang: (f.language ?? f.audio_track?.id?.split('.')[0] ?? '') || undefined,
            aiDub: !!f.is_auto_dubbed || /auto-?dub|automatique|doublage auto|ai-generated|générée? par l'ia/i.test(name),
            original: !!f.is_original || /original/i.test(name),
            dubbed: !!f.is_dubbed,
            name: name || undefined,
          }
        })
      const hlsRaw: string | undefined = sd.hls_manifest_url || undefined
      const hls: string | undefined = hlsRaw && canHls() ? hlsRaw : undefined
      if (!formats.length && !hlsRaw) throw new Error('URL chiffrées')
      const audio = pickAudio(formats, getSettings().lang)
      const byH = new Map<number, Fmt>()
      // Tous les codecs lisibles par le téléphone (H.264, VP9, AV1) ; à hauteur égale on préfère H.264 puis VP9.
      const probe = document.createElement('video')
      const rank = (f: Fmt) => (/avc1/.test(f.mime) ? 3 : /vp0?9/.test(f.mime) ? 2 : 1)
      formats
        .filter((f) => f.video && !f.audio && probe.canPlayType(f.mime.replace(/\+/g, ' ')))
        .forEach((f) => {
          const cur = byH.get(f.height)
          if (!cur || rank(f) > rank(cur) || (rank(f) === rank(cur) && f.bitrate > cur.bitrate)) byH.set(f.height, f)
        })
      const qualities = [...byH.values()].sort((a, b) => b.height - a.height).map((f) => ({ height: f.height, url: f.url }))
      if (audio && qualities.length) {
        const pick = qualities.find((q) => q.height <= 720) ?? qualities[qualities.length - 1]
        return { video: pick.url, audio: audio.url, height: pick.height, qualities, formats, client, hls, hlsRaw, captions, timings }
      }
      const prog = formats.filter((f) => f.audio && f.video).sort((a, b) => b.height - a.height)[0]
      // Demandé seulement pour télécharger : la liste HLS suffit, même si le lecteur ne la lit pas.
      if (!prog && !hls && !(only && hlsRaw)) throw new Error('aucun format lisible')
      return { video: prog?.url ?? hls ?? hlsRaw!, height: prog?.height ?? 720, qualities: prog ? [{ height: prog.height, url: prog.url }] : [], formats, client, hls, hlsRaw, captions, timings }
    } catch (e) {
      errors.push(`${client}: ${(e as Error).message}`)
      lap(`échec ${client}`)
    }
  }
  lastStreamError = errors.join(' · ')
  throw new Error(lastStreamError)
}

export function getStreams(id: string): Promise<Streams> {
  if (!cache.has(id)) {
    const p = fetchStreams(id)
    cache.set(id, p)
    p.catch(() => cache.delete(id))
    if (cache.size > 80) cache.delete(cache.keys().next().value!)
    setTimeout(() => cache.delete(id), 4 * 3600_000)
  }
  return cache.get(id)!
}

/** Le client IOS donne une liste HLS : ses morceaux se téléchargent sans jeton anti-robot. */
export const getStreamsHls = (id: string) => fetchStreams(id, 'POT', 'IOS')

/** Nouvelle récupération avec un autre client (pistes différentes), sans cache. */
export const getStreamsOther = (id: string, skip: string) => fetchStreams(id, skip)

/**
 * Flux pour regarder une vidéo. Le client à jeton (MWEB/WEB) ne reçoit souvent de YouTube
 * qu'un format 360p tout-en-un, sans HLS : dans ce cas on demande aussi le client IOS,
 * dont le flux HLS va jusqu'au 1080p (la musique garde le client à jeton, qui marche bien).
 */
const videoCache = new Map<string, Promise<Streams>>()
export function getVideoStreams(id: string): Promise<Streams> {
  if (!videoCache.has(id)) {
    const p = getStreams(id).then(async (r) => {
      const top = r.qualities[0]?.height ?? 0
      if (r.hls || top >= 480) return r
      try {
        const o = await fetchStreams(id, r.client.includes('jeton') ? r.client : 'POT')
        const oTop = o.qualities[0]?.height ?? 0
        // Mac : YouTube coupe souvent ces flux après le premier Mo. Vérifié avant de lâcher le 360p qui, lui, marche.
        if (isMac && !o.hls && oTop > top) await (await import('./blobAudio')).range(o.audio ?? o.video, 2 << 20, (2 << 20) + 65535)
        if (o.hls || oTop > top) return { ...o, captions: o.captions?.length ? o.captions : r.captions, timings: [...r.timings, `meilleure qualité via ${o.client}`, ...o.timings] }
      } catch {
        /* on garde le premier résultat */
      }
      return r
    })
    videoCache.set(id, p)
    p.catch(() => videoCache.delete(id))
    if (videoCache.size > 80) videoCache.delete(videoCache.keys().next().value!)
    setTimeout(() => videoCache.delete(id), 4 * 3600_000)
  }
  return videoCache.get(id)!
}

/** Options de téléchargement : meilleure vidéo par hauteur (jusqu'à 4K) + piste audio compatible. */
export function downloadOptions(s: Streams) {
  const best = new Map<number, Fmt>()
  for (const f of s.formats.filter((f) => f.video && !f.audio)) {
    const cur = best.get(f.height)
    // VP9 (webm) au-delà de 1080p, H.264 (mp4) sinon : compatibles avec le multiplexeur Android.
    // H.264 puis VP9 puis AV1 (AV1 assemblé en MP4 : Android 14 et plus).
    const pref = (x: Fmt) => (/avc1/.test(x.mime) ? 3 : /vp0?9/.test(x.mime) ? 2 : 1)
    if (!cur || pref(f) > pref(cur) || (pref(f) === pref(cur) && f.bitrate > cur.bitrate)) best.set(f.height, f)
  }
  const lang = getSettings().lang
  return [...best.values()]
    .sort((a, b) => b.height - a.height)
    .map((v) => {
      const webm = /webm/.test(v.mime)
      const same = s.formats.filter((f) => f.audio && !f.video && (webm ? /webm/.test(f.mime) : /mp4/.test(f.mime)))
      const audio = pickAudio(same, lang)
      return { height: v.height, video: v, audio, ext: webm ? 'webm' : 'mp4' }
    })
    .filter((o) => o.audio)
}
