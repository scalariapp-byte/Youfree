// Compte Google (facultatif) : aimer des vidéos et commenter sur YouTube avec son propre compte.
// Connexion par l'écran natif du téléphone ; jeton d'accès gardé en mémoire (1 h), renouvelé sans écran.
// Les appels passent par l'API officielle YouTube Data v3.
import { registerPlugin } from '@capacitor/core'
import { useSyncExternalStore } from 'react'
import { isNative } from './nativeFetch'

interface GooglePlugin {
  authorize(o: { interactive: boolean }): Promise<{ accessToken: string }>
  clearToken(o: { token: string }): Promise<void>
}
const Native = registerPlugin<GooglePlugin>('GoogleAccount')

export interface Account {
  name: string
  avatar: string
  channelId: string
  /** 'web' : connecté par le navigateur intégré (cookies YouTube) ; sinon écran Google natif (API officielle). */
  mode?: 'web' | 'oauth'
  handle?: string
}

// ---- Connexion par le navigateur intégré : la session YouTube elle-même (comme sur m.youtube.com).
interface WebLoginPlugin {
  login(): Promise<{ cookie: string }>
  logout(): Promise<void>
  cookies(): Promise<{ cookie: string }>
}
const WebLogin = registerPlugin<WebLoginPlugin>('WebLogin')
const COOKIE = 'youfree:ytcookie'
let webClient: Promise<import('youtubei.js/web').Innertube> | null = null
/** Client YouTube connecté au compte (cookies), créé à la demande. */
/** Noms des cookies de connexion présents (jamais leurs valeurs), pour le Diagnostic. */
export const cookieNames = (c: string) =>
  ['SID', 'SAPISID', '__Secure-1PAPISID', '__Secure-3PAPISID', 'LOGIN_INFO'].filter((n) => new RegExp(`(^|;\\s*)${n}=`).test(c)).join(', ') || 'aucun'
function authed() {
  const saved = localStorage.getItem(COOKIE)
  if (!saved) throw new Error('Non connecté')
  if (!webClient)
    webClient = Promise.all([
      import('youtubei.js/web'),
      import('./nativeFetch'),
      // Cookies relus dans le navigateur intégré : toujours les plus récents.
      WebLogin.cookies().then((r) => r.cookie, () => ''),
    ]).then(([{ Innertube }, { localFetch }, fresh]) => {
      const cookie = /(^|;\s*)(SAPISID|__Secure-3PAPISID)=/.test(fresh) ? fresh : saved
      if (cookie !== saved) localStorage.setItem(COOKIE, cookie)
      import('./log').then((l) => l.log('compte', `Cookies YouTube : ${cookieNames(cookie)}`))
      return Innertube.create({ cookie, fetch: localFetch, retrieve_player: false, lang: 'fr', location: 'FR' })
    })
  webClient.catch(() => (webClient = null))
  return webClient
}
/* eslint-disable @typescript-eslint/no-explicit-any */
function findAccount(json: any) {
  let found: any = null
  const walk = (o: any, d = 0) => {
    if (!o || typeof o !== 'object' || found || d > 40) return
    if (o.accountName) return void (found = o)
    for (const v of Object.values(o)) walk(v, d + 1)
  }
  walk(json)
  if (!found) return null
  const t = (x: any) => x?.simpleText ?? x?.runs?.map((r: any) => r.text).join('') ?? ''
  let channelId = ''
  JSON.stringify(found).replace(/"(UC[\w-]{22})"/, (_m, id) => ((channelId = id), ''))
  const thumbs = found.accountPhoto?.thumbnails ?? []
  return { name: t(found.accountName) || 'Mon compte', handle: t(found.channelHandle), avatar: thumbs[thumbs.length - 1]?.url ?? '', channelId }
}

/** Ouvre le navigateur intégré ; une fois connecté, on lit le nom, la photo et la chaîne du compte. */
export async function connectWeb() {
  if (!isNative()) throw new Error('Connexion possible seulement dans l’appli Android')
  const { cookie } = await WebLogin.login()
  localStorage.setItem(COOKIE, cookie)
  webClient = null
  const y = await authed()
  let info: ReturnType<typeof findAccount> = null
  try {
    const r: any = await y.actions.execute('/account/accounts_list', { parse: false })
    info = findAccount(r.data ?? r)
  } catch {
    /* compte connecté mais infos indisponibles */
  }
  const acc: Account = { name: info?.name ?? 'Compte YouTube', avatar: info?.avatar ?? '', channelId: info?.channelId ?? '', handle: info?.handle, mode: 'web' }
  set(acc)
  // Ta chaîne devient « Ma chaîne » dans la Bibliothèque.
  if (acc.channelId) {
    const { saveSettings, getSettings } = await import('./storage')
    if (!getSettings().myChannel) saveSettings({ myChannel: { id: acc.channelId, title: acc.name, thumbnail: acc.avatar } })
  }
  return acc
}
/** Action avec son compte : en cas de refus, le vrai message de YouTube plutôt que « code 400 ». */
async function web<T>(f: (y: import('youtubei.js/web').Innertube) => Promise<T>): Promise<T> {
  const y = await authed()
  const n = await import('./nativeFetch')
  n.clearHttpError()
  try {
    return await f(y)
  } catch (e) {
    const why = n.lastHttpError
    // Session refusée : on dit quels cookies sont là, et qu'il faut se reconnecter.
    const hint = /^401/.test(why) ? ` — cookies : ${cookieNames(localStorage.getItem(COOKIE) ?? '')}. Reconnecte-toi dans Réglages › Compte Google.` : ''
    throw new Error(why ? `YouTube a refusé (${why})${hint}` : (e as Error).message)
  }
}
const isWeb = () => account?.mode === 'web' && !!localStorage.getItem(COOKIE)
/** Client YouTube connecté (navigateur intégré), sinon null : les commentaires lus avec lui peuvent recevoir des réponses. */
export const authedClientOrNull = () => (isWeb() ? authed().catch(() => null) : Promise.resolve(null))

/** S'abonner / se désabonner sur YouTube (connexion par navigateur). */
export async function subscribe(channelId: string, on: boolean) {
  if (!isWeb()) return
  await web((y) => (on ? y.interact.subscribe(channelId) : y.interact.unsubscribe(channelId)))
}
const KEY = 'youfree:google'
let account: Account | null = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null')
  } catch {
    return null
  }
})()
let token = ''
let tokenAt = 0
const subs = new Set<() => void>()
const set = (a: Account | null) => {
  account = a
  if (a) localStorage.setItem(KEY, JSON.stringify(a))
  else localStorage.removeItem(KEY)
  subs.forEach((f) => f())
}
export const useAccount = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => account,
  )
export const isConnected = () => !!account

/** Erreur de configuration : identifiant OAuth Android pas encore créé dans Google Cloud. */
export const isConfigError = (e: unknown) => /CONFIG:|code 10/.test((e as Error)?.message ?? '')

async function getToken(interactive: boolean) {
  if (token && Date.now() - tokenAt < 50 * 60_000) return token
  if (!isNative()) throw new Error('Connexion Google possible seulement dans l’appli Android')
  const r = await Native.authorize({ interactive })
  token = r.accessToken
  tokenAt = Date.now()
  return token
}

async function api(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const t = await getToken(true)
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  })
  if (r.status === 401 && retry) {
    // Jeton expiré ou révoqué : on l'oublie et on en redemande un.
    await Native.clearToken({ token: t }).catch(() => {})
    token = ''
    return api(path, init, false)
  }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}))
    const reason: string = j?.error?.errors?.[0]?.reason ?? ''
    if (reason === 'quotaExceeded') throw new Error('Quota YouTube du jour atteint, réessaie demain')
    if (reason === 'commentsDisabled') throw new Error('Commentaires désactivés sur cette vidéo')
    if (reason === 'accessNotConfigured') throw new Error('Active « YouTube Data API v3 » dans ton projet Google Cloud')
    throw new Error(j?.error?.message || `YouTube : erreur ${r.status}`)
  }
  return r
}

/** Connexion : écran de choix du compte Google, puis lecture du nom de la chaîne YouTube. */
export async function connect() {
  token = ''
  await getToken(true)
  const j = await (await api('channels?part=snippet&mine=true')).json()
  const c = j.items?.[0]
  set({ name: c?.snippet?.title ?? 'Compte Google', avatar: c?.snippet?.thumbnails?.default?.url ?? '', channelId: c?.id ?? '' })
}

export async function disconnect() {
  if (isWeb()) await WebLogin.logout().catch(() => {})
  localStorage.removeItem(COOKIE)
  webClient = null
  if (token) await Native.clearToken({ token }).catch(() => {})
  token = ''
  set(null)
}

/** J'aime / plus j'aime sur YouTube. */
export async function rate(videoId: string, like: boolean) {
  if (isWeb()) {
    // youtubei.js envoie « target: "id" » alors que YouTube attend « target: { videoId } » (erreur 400).
    await web((y) => y.actions.execute(like ? '/like/like' : '/like/removelike', { target: { videoId }, parse: false }))
    return
  }
  await api(`videos/rate?id=${videoId}&rating=${like ? 'like' : 'none'}`, { method: 'POST' })
}

/** Publie un commentaire. */
export async function postComment(videoId: string, text: string) {
  if (isWeb()) {
    await web((y) => y.interact.comment(videoId, text))
    return {}
  }
  const r = await api('commentThreads?part=snippet', {
    method: 'POST',
    body: JSON.stringify({ snippet: { videoId, topLevelComment: { snippet: { textOriginal: text } } } }),
  })
  return r.json()
}

/** Répond à un commentaire. */
export async function replyComment(parentId: string, text: string) {
  if (isWeb()) return (await import('./innertube')).replyTo(parentId, text)
  await api('comments?part=snippet', { method: 'POST', body: JSON.stringify({ snippet: { parentId, textOriginal: text } }) })
}

// ---- Playlists de ma chaîne YouTube (connexion par navigateur)
export interface YtPlaylist {
  id: string
  title: string
  thumbnail: string
  count: string
}
export const canUseYtPlaylists = () => isWeb()
/** Mes playlists YouTube (« À regarder plus tard » en premier). */
export async function ytPlaylists(): Promise<YtPlaylist[]> {
  const y = await authed()
  const r: any = await y.actions.execute('/browse', { browseId: 'FEplaylist_aggregation', parse: false })
  const out: YtPlaylist[] = [{ id: 'WL', title: 'À regarder plus tard', thumbnail: '', count: '' }]
  const t = (x: any) => x?.content ?? x?.simpleText ?? x?.runs?.map((r: any) => r.text).join('') ?? ''
  const walk = (o: any, d = 0) => {
    if (!o || typeof o !== 'object' || d > 60) return
    // Nouvelle présentation (lockupViewModel) ou ancienne (gridPlaylistRenderer).
    if (o.lockupViewModel?.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST') {
      const l = o.lockupViewModel
      const id = String(l.contentId ?? '').replace(/^VL/, '')
      const thumbs = JSON.stringify(l.contentImage ?? {}).match(/"url":"([^"]+)"/)
      const count = JSON.stringify(l.contentImage ?? {}).match(/"text":"(\d[^"]*)"/)
      if (id && !out.some((p) => p.id === id)) out.push({ id, title: t(l.metadata?.lockupMetadataViewModel?.title), thumbnail: thumbs?.[1] ?? '', count: count?.[1] ?? '' })
      return
    }
    if (o.gridPlaylistRenderer || o.playlistRenderer) {
      const g = o.gridPlaylistRenderer ?? o.playlistRenderer
      if (g.playlistId && !out.some((p) => p.id === g.playlistId))
        out.push({ id: g.playlistId, title: t(g.title), thumbnail: g.thumbnail?.thumbnails?.[0]?.url ?? '', count: t(g.videoCountShortText) || t(g.videoCountText) })
      return
    }
    for (const v of Object.values(o)) walk(v, d + 1)
  }
  walk(r.data ?? r)
  // Les playlists automatiques (J'aime) ne peuvent pas recevoir de vidéos à la main.
  return out.filter((p) => p.id !== 'LL' && p.title)
}
export async function addToYtPlaylist(playlistId: string, videoId: string) {
  await web((y) => y.playlist.addVideos(playlistId, [videoId]))
}
export async function createYtPlaylist(title: string, videoId: string, privacy: 'PRIVATE' | 'UNLISTED' | 'PUBLIC' = 'PRIVATE') {
  await web((y) => y.playlist.create(title, [videoId], privacy))
}
