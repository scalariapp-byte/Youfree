// « Je ne suis pas un robot » : YouTube vérifie en silence le navigateur (BotGuard) et délivre
// un jeton (PO token). Sans lui, les pistes audio/vidéo directes renvoient HTTP 403.
// L'appli tourne dans un vrai navigateur (WebView) : elle passe la vérification elle-même,
// comme le ferait youtube.com, puis joint le jeton à ses demandes.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { BotGuardClient, getChallenge } from 'bgutils-js/botguard'
import { WebPoMinter } from 'bgutils-js/webpo'
import { buildURL, getHeaders } from 'bgutils-js/utils'
import type { WebPoSignalOutput } from 'bgutils-js/shared-types'
import { Innertube, Platform } from 'youtubei.js/web'
import { isNative, localFetch } from './nativeFetch'
import { getSettings } from './storage'

const REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo'

// Déchiffrement des adresses vidéo (signature, paramètre n) : exécuté par le navigateur.
Platform.shim.eval = (data: any, env: Record<string, any>) => {
  const props: string[] = []
  if (env.n) props.push(`n: exportedVars.nFunction(${JSON.stringify(env.n)})`)
  if (env.sig) props.push(`sig: exportedVars.sigFunction(${JSON.stringify(env.sig)})`)
  return new Function(`${data.output}\nreturn { ${props.join(', ')} }`)()
}

export type BotState = { status: 'idle' | 'checking' | 'ok' | 'error'; message: string; at: number }
let state: BotState = { status: 'idle', message: '', at: 0 }
const subs = new Set<() => void>()
const set = (s: Partial<BotState>) => ((state = { ...state, ...s, at: Date.now() }), subs.forEach((f) => f()))
export const botState = () => state
export const onBotState = (f: () => void) => (subs.add(f), () => void subs.delete(f))

let minter: Promise<{ minter: WebPoMinter; expires: number }> | null = null
let session: Promise<{ yt: Innertube; visitor: string; expires: number }> | null = null
let failedAt = 0
let validated = false
/** Le flux obtenu avec le jeton n'a pas pu être lu : on s'en passe pendant 10 min. */
export const markPotBad = (why: string) => ((failedAt = Date.now()), (validated = false), set({ status: 'error', message: `Jeton refusé à la lecture (${why}) : nouvel essai dans 10 min` }))

async function makeMinter() {
  const challenge = await getChallenge({ requestKey: REQUEST_KEY, fetchFunction: localFetch })
  const js = challenge.interpreterJavascript?.privateDoNotAccessOrElseSafeScriptWrappedValue
  if (!js) throw new Error('script de vérification absent')
  new Function(js)()
  const bg = await BotGuardClient.create({ program: challenge.program, globalName: challenge.globalName, globalObject: globalThis })
  const webPoSignalOutput: WebPoSignalOutput = []
  const snapshot = await bg.snapshot({ webPoSignalOutput })
  const r = await localFetch(buildURL('GenerateIT'), { method: 'POST', headers: getHeaders(), body: JSON.stringify([REQUEST_KEY, snapshot]) })
  if (!r.ok) throw new Error(`jeton refusé (HTTP ${r.status})`)
  const j = await r.json()
  if (typeof j?.[0] !== 'string') throw new Error('jeton d’intégrité absent')
  const m = await WebPoMinter.create({ integrityToken: j[0], estimatedTtlSecs: j[1], mintRefreshThreshold: j[2], websafeFallbackToken: j[3] }, webPoSignalOutput)
  return { minter: m, expires: Date.now() + Math.max(600, (j[1] ?? 3600) - 300) * 1000 }
}

async function getMinter() {
  const cur = minter && (await minter.catch(() => null))
  if (!cur || cur.expires < Date.now()) {
    minter = makeMinter()
    minter.catch(() => (minter = null))
  }
  return (await minter!).minter
}

/** Session YouTube munie du jeton (et du déchiffreur d'adresses). */
async function getSession() {
  const cur = session && (await session.catch(() => null))
  if (cur && cur.expires > Date.now()) return cur
  session = (async () => {
    const lang = getSettings().lang === 'fr' ? 'fr' : 'en'
    const base = await Innertube.create({ lang, location: getSettings().region, retrieve_player: false, generate_session_locally: true, fetch: localFetch })
    const visitor = base.session.context.client.visitorData ?? ''
    if (!visitor) throw new Error('identifiant de visite absent')
    const m = await getMinter()
    const po = await m.mintAsWebsafeString(visitor)
    const yt = await Innertube.create({ lang, location: getSettings().region, retrieve_player: true, visitor_data: visitor, po_token: po, generate_session_locally: true, fetch: localFetch })
    return { yt, visitor, expires: Date.now() + 6 * 3600_000 }
  })()
  session.catch(() => (session = null))
  return session
}

/** Lance (ou relance) la vérification. Renvoie true si l'appli est reconnue comme humaine. */
export async function verifyHuman(force = false): Promise<boolean> {
  if (force) ((minter = null), (session = null), (failedAt = 0))
  set({ status: 'checking', message: 'Vérification en cours…' })
  try {
    await getSession()
    ;(await import('./stream')).clearStreamCache()
    set({ status: 'ok', message: 'Vérifié : tu n’es pas un robot ✓' })
    return true
  } catch (e) {
    failedAt = Date.now()
    set({ status: 'error', message: `Vérification impossible : ${(e as Error).message}` })
    return false
  }
}

/**
 * Flux d'une vidéo par un client « navigateur », avec jeton anti-robot.
 * Renvoie null si la vérification a échoué récemment (on n'attend pas pour rien).
 */
export async function potStreams(id: string): Promise<{ formats: any[]; hls?: string; client: string; captions: any[] } | null> {
  if (getSettings().antiBot === false) return null
  if (failedAt && Date.now() - failedAt < 10 * 60_000) return null
  let s
  try {
    s = await getSession()
    if (state.status !== 'ok') set({ status: 'ok', message: 'Vérifié : tu n’es pas un robot ✓' })
  } catch (e) {
    failedAt = Date.now()
    set({ status: 'error', message: `Vérification impossible : ${(e as Error).message}` })
    return null
  }
  const content = await (await getMinter()).mintAsWebsafeString(id).catch(() => undefined)
  let last: Error | null = null
  for (const client of ['MWEB', 'WEB'] as const) {
    try {
      const info: any = await s.yt.getBasicInfo(id, { client, po_token: content })
      const sd = info.streaming_data
      if (!sd) throw new Error(info.playability_status?.reason || 'pas de flux')
      const raw = [...(sd.formats ?? []), ...(sd.adaptive_formats ?? [])].filter((f: any) => !f.is_descriptive)
      const formats: any[] = []
      for (const f of raw) {
        try {
          const url = await f.decipher(s.yt.session.player)
          if (url) formats.push({ ...f, url, language: f.language, audio_track: f.audio_track, is_auto_dubbed: f.is_auto_dubbed, is_original: f.is_original, is_dubbed: f.is_dubbed, has_audio: f.has_audio, has_video: f.has_video, mime_type: f.mime_type, bitrate: f.bitrate, width: f.width, height: f.height })
        } catch {
          /* format non déchiffrable */
        }
      }
      if (!formats.length) throw new Error('aucune adresse déchiffrée')
      // Première fois : on vérifie que YouTube accepte vraiment le jeton (1 Mo de son, au-delà du seuil de refus).
      // Sur ordinateur, le navigateur interdit cette lecture (CORS) même quand le jeton est bon : c'est le lecteur qui tranche.
      if (!validated && isNative()) {
        const aud = formats.find((f) => f.has_audio && !f.has_video) ?? formats[0]
        const { range } = await import('./blobAudio')
        try {
          await range(aud.url, 0, (1 << 20) - 1)
          validated = true
        } catch (e) {
          markPotBad((e as Error).message)
          return null
        }
      }
      const captions = (info.captions?.caption_tracks ?? []).map((c: any) => ({ url: c.base_url, lang: c.language_code ?? '', name: c.name?.text ?? c.name?.toString?.() ?? c.language_code ?? '', auto: c.kind === 'asr' }))
      return { formats, hls: sd.hls_manifest_url, client: `${client}+jeton`, captions }
    } catch (e) {
      last = e as Error
    }
  }
  throw last ?? new Error('aucun client')
}
