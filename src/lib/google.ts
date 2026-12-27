// Compte Google (facultatif) : aimer des vidéos et commenter sur YouTube avec son propre compte.
// Connexion par l'écran natif du téléphone ; jeton d'accès gardé en mémoire (1 h), renouvelé sans écran.
// Les appels passent par l'API officielle YouTube Data v3.
import { registerPlugin } from '@capacitor/core'
import { useSyncExternalStore } from 'react'
import { isMac, isNative } from './nativeFetch'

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
  /** Chaîne secondaire (compte de marque) : à préciser à YouTube, sinon l'action part sur la chaîne principale. */
  pageId?: string
  /** Rang du compte Google dans le navigateur (0 presque toujours). */
  index?: string
  /** Toutes les chaînes du compte (choix dans les réglages). */
  channels?: YtIdentity[]
  /** Session refusée par YouTube : il faut se reconnecter. */
  expired?: boolean
}
export interface YtIdentity {
  name: string
  handle: string
  avatar: string
  channelId: string
  pageId: string
  selected: boolean
  hasChannel: boolean
}
/** Refus de YouTube, avec son code (0 : réseau). */
export class YtError extends Error {
  status: number
  constructor(message: string, status = 0) {
    super(message)
    this.status = status
  }
}

// ---- Connexion par le navigateur intégré : la session YouTube elle-même (comme sur m.youtube.com).
interface WebLoginPlugin {
  login(): Promise<void>
  logout(): Promise<void>
  cookies(): Promise<{ cookie: string }>
  /** Demande faite par le navigateur où le compte est connecté. */
  request(o: { url: string; headers: Record<string, string>; body: string }): Promise<{ status: number; body: string }>
  /** Ouvre une page de YouTube sans l'afficher : connecté ou non, et son contenu. */
  page(o: { path: '' | 'signin' | 'profile' | 'feed/history' | 'feed/subscriptions'; data?: boolean }): Promise<{ loggedIn: boolean; index: string; data?: string }>
}
const WebLogin = registerPlugin<WebLoginPlugin>('WebLogin')
const COOKIE = 'youfree:ytcookie'
let webClient: Promise<import('youtubei.js/web').Innertube> | null = null
/** Client YouTube connecté au compte (cookies), créé à la demande. */
/** Noms des cookies de connexion présents (jamais leurs valeurs), pour le Diagnostic. */
export const cookieNames = (c: string) =>
  ['SID', 'SAPISID', '__Secure-1PAPISID', '__Secure-3PAPISID', 'LOGIN_INFO'].filter((n) => new RegExp(`(^|;\\s*)${n}=`).test(c)).join(', ') || 'aucun'
const hasLogin = (c: string) => /(^|;\s*)(SAPISID|__Secure-3PAPISID)=/.test(c)
/** Cookies relus dans le navigateur intégré à chaque requête : YouTube les renouvelle, une copie ancienne finit refusée. */
async function freshCookie() {
  const saved = localStorage.getItem(COOKIE) ?? ''
  const fresh = await WebLogin.cookies().then((r) => r.cookie, () => '')
  if (!hasLogin(fresh)) return saved
  // Une seule copie de la session, dans le navigateur intégré (exclue de la sauvegarde Google du téléphone).
  if (saved) localStorage.removeItem(COOKIE)
  return fresh
}
// Même navigateur annoncé dans l'en-tête et dans la requête (avant : « Dalvik » d'un côté, un navigateur au hasard de l'autre).
const UA = isMac ? navigator.userAgent : `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${navigator.userAgent.match(/Chrome\/(\d+)/)?.[1] ?? '140'}.0.0.0 Safari/537.36`
/** YouTube ne refuse pas une session inconnue : il répond « 200 », page vide, avec ce repère à 0. */
export const seenAsStranger = (body: string) => /"key":\s*"logged_in",\s*"value":\s*"0"/.test(body)
const authedFetch: typeof fetch = async (input, init) => {
  const { localFetch, noteHttpError, sidAuth } = await import('./nativeFetch')
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  headers.set('User-Agent', UA)
  const url = input instanceof Request ? input.url : String(input)
  if (!/^https:\/\/www\.youtube\.com\/youtubei\//.test(url)) return localFetch(input, { ...init, headers })
  const cookie = await freshCookie()
  headers.set('X-Goog-Authuser', account?.index ?? '0')
  if (account?.pageId) headers.set('X-Goog-PageId', account.pageId)
  else headers.delete('X-Goog-PageId')
  let res: Response
  try {
    if (typeof init?.body !== 'string') throw new Error('contenu non pris en charge')
    const h: Record<string, string> = {}
    headers.forEach((v, k) => /^(content-type|accept|x-goog-|x-youtube-)/.test(k) && (h[k] = v))
    h['authorization'] = await sidAuth(cookie)
    h['x-origin'] = 'https://www.youtube.com'
    const r = await WebLogin.request({ url, headers: h, body: init.body })
    if (r.status >= 400) noteHttpError(r.status, url, r.body)
    res = new Response(r.status === 204 ? null : r.body, { status: r.status >= 200 && r.status <= 599 ? r.status : 500, headers: { 'content-type': 'application/json' } })
  } catch (e) {
    // Réponse perdue : un commentaire ou une playlist sont peut-être déjà créés, les renvoyer les doublerait.
    if ((e as Error).message === 'Pas de réponse' && /\/(comment|playlist|browse\/edit_playlist)/.test(new URL(url).pathname)) throw new YtError('YouTube n’a pas répondu. Vérifie si c’est passé avant de recommencer.', 0)
    // Navigateur intégré muet : ancien chemin, avec une copie des cookies.
    headers.set('Cookie', cookie)
    res = await localFetch(input, { ...init, headers })
  }
  if (res.ok && seenAsStranger(await res.clone().text())) throw new YtError(STRANGER, 401)
  return res
}
const STRANGER = 'YouTube n’a pas reconnu ton compte. Réessaie dans un instant, ou reconnecte-toi.'
/** Demande à YouTube si le compte est connecté, et rouvre sa session si Google le permet. Null : on ne sait pas (réseau). */
let checking: Promise<boolean | null> | null = null
const checkSession = () => (checking ??= lookSession().finally(() => (checking = null)))
async function lookSession(): Promise<boolean | null> {
  let r = await WebLogin.page({ path: '' }).catch(() => null)
  if (r && !r.loggedIn) r = await WebLogin.page({ path: 'signin' }).catch(() => null)
  import('./log').then((l) => l.log('compte', `Session YouTube : ${r ? (r.loggedIn ? 'connectée, rang ' + r.index : 'fermée') : 'injoignable'}`))
  if (!r) return null
  if (r.loggedIn && account && /^\d{1,2}$/.test(r.index) && r.index !== (account.index ?? '0')) set({ ...account, index: r.index })
  return r.loggedIn
}
/** Contenu d'une page de YouTube telle que le compte connecté la voit. */
async function seePage(path: 'profile' | '' | 'feed/history' | 'feed/subscriptions') {
  const r = await WebLogin.page({ path, data: true })
  if (!r.loggedIn || !r.data) throw new YtError(STRANGER, 401)
  return JSON.parse(r.data)
}
const LOST = 'Session YouTube expirée : reconnecte-toi dans Réglages › Compte Google.'
async function authed() {
  const cookie = await freshCookie()
  if (!hasLogin(cookie)) {
    if (account?.mode === 'web' && !account.expired) set({ ...account, expired: true })
    throw new YtError(LOST, 401)
  }
  if (!webClient) {
    import('./log').then((l) => l.log('compte', `Cookies YouTube : ${cookieNames(cookie)}`))
    const p = import('youtubei.js/web').then(({ Innertube }) =>
      Innertube.create({ cookie, fetch: authedFetch, retrieve_player: false, lang: 'fr', location: 'FR', user_agent: UA, on_behalf_of_user: account?.pageId || undefined }),
    )
    webClient = p
    p.catch(() => webClient === p && (webClient = null))
  }
  return webClient
}
/* eslint-disable @typescript-eslint/no-explicit-any */
/** Toutes les chaînes du compte connecté, lues dans la réponse de YouTube. */
export function readIdentities(json: any): YtIdentity[] {
  const out: YtIdentity[] = []
  const t = (x: any) => x?.simpleText ?? x?.runs?.map((r: any) => r.text).join('') ?? ''
  const walk = (o: any, d = 0) => {
    if (!o || typeof o !== 'object' || d > 40) return
    if (o.accountName) {
      const raw = JSON.stringify(o)
      const thumbs = o.accountPhoto?.thumbnails ?? []
      out.push({
        name: t(o.accountName) || 'Mon compte',
        handle: t(o.channelHandle),
        avatar: thumbs[thumbs.length - 1]?.url ?? '',
        channelId: raw.match(/"(UC[\w-]{22})"/)?.[1] ?? '',
        pageId: raw.match(/"pageId":"(\d+)"/)?.[1] ?? '',
        selected: !!o.isSelected,
        hasChannel: o.hasChannel !== false,
      })
      return
    }
    for (const v of Object.values(o)) walk(v, d + 1)
  }
  walk(json)
  return out
}
/** Ma chaîne, lue sur sa propre page (youtube.com/profile). */
export function readOwnPage(json: any): YtIdentity[] {
  const c = json?.metadata?.channelMetadataRenderer
  if (!/^UC[\w-]{22}$/.test(c?.externalId ?? '')) return []
  const handle = String(c.vanityChannelUrl ?? '').match(/@[^/?]+$/)?.[0] ?? ''
  return [{ name: String(c.title || 'Ma chaîne'), handle, avatar: String(c.avatar?.thumbnails?.[0]?.url ?? ''), channelId: c.externalId, pageId: '', selected: true, hasChannel: true }]
}
const asAccount = (c: YtIdentity | undefined, channels: YtIdentity[]): Account => ({
  name: c?.name ?? 'Compte YouTube',
  avatar: c?.avatar ?? '',
  channelId: c?.channelId ?? '',
  handle: c?.handle,
  pageId: c?.pageId || undefined,
  mode: 'web',
  channels,
})
/** Agir avec une autre chaîne du même compte Google. */
export async function switchChannel(c: YtIdentity) {
  webClient = null
  set({ ...asAccount(c, account?.channels ?? [c]), index: account?.index })
  await linkChannel().catch(() => {})
  ;(await import('./likes')).forgetLikes()
  void import('./sync').then((m) => m.syncIfDue())
}

/** Lit les chaînes du compte et choisit : celle d'avant (reconnexion), sinon l'active, sinon la première qui existe. */
async function loadIdentities(before: Account | null) {
  let all: YtIdentity[] = []
  const ask = (args: object) => web((y) => y.actions.execute('/account/accounts_list', { ...args, parse: false })).then((r: any) => readIdentities(r.data ?? r))
  try {
    // La demande du menu « Changer de compte » du site ; sans ces précisions, la liste peut être vide.
    all = await ask({ requestType: 'ACCOUNTS_LIST_REQUEST_TYPE_CHANNEL_SWITCHER', callCircumstance: 'SWITCHING_USERS_FULL' })
    if (!all.length) all = await ask({})
  } catch {
    /* compte connecté mais infos indisponibles */
  }
  if (!all.length && !account?.expired) all = await seePage('profile').then(readOwnPage, () => [])
  const usable = all.filter((c) => c.hasChannel)
  const same = (c: YtIdentity) => !!before && (before.channelId ? c.channelId === before.channelId : !!before.handle && c.handle === before.handle)
  const pick = usable.find(same) ?? usable.find((c) => c.selected) ?? usable[0] ?? all[0]
  const acc = { ...asAccount(pick, usable), index: account?.index, expired: account?.expired }
  webClient = null
  set(acc)
  return acc
}
/** Ta chaîne et ton logo partout dans l'appli : bouton du haut, liste des comptes, « Ma chaîne ». */
export async function linkChannel() {
  const acc = account
  if (acc?.mode !== 'web' || acc.expired) return
  let { channelId, avatar } = acc
  // La liste des comptes de YouTube ne donne pas toujours l'identifiant de la chaîne : on le retrouve par son @pseudo.
  if (!channelId && acc.handle) {
    const r: any = await web((y) => y.actions.execute('/navigation/resolve_url', { url: `https://www.youtube.com/${acc.handle!.startsWith('@') ? '' : '@'}${acc.handle}`, parse: false }))
    channelId = JSON.stringify(r.data ?? r).match(/"browseId":"(UC[\w-]{22})"/)?.[1] ?? ''
  }
  avatar = bigFace(avatar)
  if (channelId && !avatar) avatar = await (await import('./youtube')).getChannel(channelId).then((c) => bigFace(c?.thumbnail ?? ''), () => '')
  // Autre chaîne choisie pendant la recherche : ce résultat ne la concerne plus.
  if (account !== acc) return
  if (channelId !== acc.channelId || avatar !== acc.avatar) set({ ...acc, channelId, avatar, channels: acc.channels?.map((c) => ((c.pageId || '') === (acc.pageId || '') ? { ...c, channelId, avatar } : c)) })
  const [p, st] = await Promise.all([import('./profiles'), import('./storage')])
  if (channelId) st.saveSettings({ myChannel: { id: channelId, title: acc.name, thumbnail: avatar } })
  // En dernier : c'est ce qui note que tout est relié (sinon, nouvel essai au prochain lancement).
  p.editProfile(p.currentProfile().id, { yt: { name: acc.name, avatar, id: channelId || undefined } })
}
/** Photo nette (YouTube donne une adresse sans « https: » et une image de 48 à 88 points). */
export const bigFace = (u: string) => u.replace(/^\/\//, 'https://').replace(/=s\d+-/, '=s240-')
/** Compte relié avant cette version : la chaîne et le logo sont raccrochés au lancement. */
async function linkOld() {
  const p = await import('./profiles')
  const yt = p.currentProfile().yt
  if (account?.mode === 'web' && (!yt || (!yt.id && (account.channelId || account.handle)))) await linkChannel()
}

/** YouTube Studio (site officiel) sur sa chaîne : modifier, publier, statistiques. */
export async function openStudio(page = '', title = 'YouTube Studio') {
  if (!isNative()) throw new Error('Possible seulement dans l’appli Android')
  const a = account
  if (a?.mode !== 'web') throw new Error('Connecte d’abord ton compte YouTube')
  if (a.expired) throw new Error(LOST)
  const url = 'https://studio.youtube.com/' + (page.startsWith('video/') ? page : `${a.channelId ? `channel/${a.channelId}` : ''}${page}`)
  // Plusieurs chaînes : on dit d'abord à YouTube laquelle, comme son propre menu « Changer de compte ».
  const before = (a.channels?.length ?? 0) > 1 ? `https://www.youtube.com/signin?action_handle_signin=true&authuser=0&skip_identity_prompt=true&next=%2F${a.pageId ? `&pageid=${a.pageId}` : ''}` : ''
  await (await import('./tiktok')).Site.site({ url, before, title })
}

/** Compte connecté avant cette version : ses chaînes n'ont jamais été lues. */
export async function upgradeAccount() {
  if (account?.mode !== 'web' || account.expired) return
  if (account.channels?.length && (account.channelId || account.handle)) return linkOld().catch(() => {})
  const before = account
  const r = await loadIdentities(before)
  if (!r.channels?.length) set({ ...before, expired: account?.expired, index: account?.index })
  await linkOld().catch(() => {})
}

/** Ouvre le navigateur intégré ; une fois connecté, on lit le nom, la photo et la chaîne du compte. */
export async function connectWeb() {
  if (!isNative()) throw new Error('Connexion possible seulement dans l’appli Android')
  await WebLogin.login()
  localStorage.removeItem(COOKIE)
  webClient = null
  const before = account
  // Sans chaîne précisée pendant la lecture de la liste.
  set({ name: 'Compte YouTube', avatar: '', channelId: '', mode: 'web' })
  const acc = await loadIdentities(before)
  if (acc.expired) throw new Error('Google t’a connecté, mais YouTube n’a pas gardé la session. Réessaie' + (isMac ? '.' : ' ; si ça recommence, mets à jour « Android System WebView » dans le Play Store.'))
  // Autre compte que le précédent : ses J'aime en attente ne partent pas sur celui-ci.
  if (before && before.channelId !== acc.channelId) (await import('./likes')).forgetLikes()
  // Le compte de l'appli porte le logo et la chaîne reliée, et récupère ses abonnements.
  const p = await import('./profiles')
  p.editProfile(p.currentProfile().id, { yt: { name: acc.name, avatar: bigFace(acc.avatar) } })
  await linkChannel().catch(() => {})
  void import('./sync').then((m) => m.syncIfDue())
  return account ?? acc
}
/** Action avec son compte : en cas de refus, le vrai message de YouTube plutôt que « code 400 ». */
async function web<T>(f: (y: import('youtubei.js/web').Innertube) => Promise<T>): Promise<T> {
  const n = await import('./nativeFetch')
  for (let again = false; ; again = true) {
    const y = await authed()
    n.clearHttpError()
    try {
      const r = await f(y)
      if (account?.expired) set({ ...account, expired: false })
      return r
    } catch (e) {
      const why = n.lastHttpError
      const status = e instanceof YtError && e.status ? e.status : Number(why.match(/^\d+/)?.[0] ?? (e as Error).message.match(/status code (\d+)/)?.[1] ?? 0)
      if (status === 401) {
        // Rien n'a été fait : YouTube dit lui-même si le compte est connecté, puis un seul nouvel essai.
        webClient = null
        const inside = again ? true : await checkSession()
        if (inside === null) throw new YtError('YouTube injoignable, réessaie dans un instant', 0)
        if (inside && !again) continue
        // Connecté pour le site, inconnu pour l'interface : la connexion n'est pas en cause, inutile de la refaire.
        if (inside) throw new YtError(STRANGER, 409)
        if (account) set({ ...account, expired: true })
        import('./log').then((l) => l.log('compte', `Session refusée`))
        throw new YtError(LOST, 401)
      }
      throw new YtError(why ? `YouTube a refusé (${why})` : (e as Error).message, status)
    }
  }
}
/** Lecture qui n'existe qu'avec le compte. */
export const withAccount = web
// Connecté par le navigateur : toujours ce chemin (avant, cookie perdu = bascule sur l'autre connexion, jamais configurée).
const isWeb = () => account?.mode === 'web'
/** Prêt à agir ? Connexion native : jeton demandé sans ouvrir d'écran sauf si l'utilisateur vient d'appuyer. */
export const accountReady = async (interactive: boolean) => {
  if (isWeb()) return interactive || !account?.expired
  return getToken(interactive).then(() => true, (e) => {
    if (interactive) throw e
    return false
  })
}
/** Client YouTube connecté (navigateur intégré), sinon null : les commentaires lus avec lui peuvent recevoir des réponses. */
export const authedClientOrNull = () => (isWeb() && !account?.expired ? authed().catch(() => null) : Promise.resolve(null))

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
export const accountNow = () => account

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
    if (reason === 'quotaExceeded') throw new YtError('Quota YouTube du jour atteint, réessaie demain', 429)
    if (reason === 'commentsDisabled') throw new YtError('Commentaires désactivés sur cette vidéo', 403)
    if (reason === 'accessNotConfigured') throw new YtError('Active « YouTube Data API v3 » dans ton projet Google Cloud', 403)
    throw new YtError(j?.error?.message || `YouTube : erreur ${r.status}`, r.status)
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
  ;(await import('./likes')).forgetLikes()
  if (token) await Native.clearToken({ token }).catch(() => {})
  token = ''
  const [p, st] = await Promise.all([import('./profiles'), import('./storage')])
  // La chaîne part avec son compte ; une chaîne choisie à la main reste.
  if (account?.channelId && st.getSettings().myChannel?.id === account.channelId) st.saveSettings({ myChannel: null })
  p.editProfile(p.currentProfile().id, { yt: undefined })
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
    const token = o.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token
    if (token) next = token
    for (const v of Object.values(o)) walk(v, d + 1)
  }
  let next = ''
  for (let page = 0; page < 10; page++) {
    const r: any = await web((y) => y.actions.execute('/browse', { ...(next ? { continuation: next } : { browseId: 'FEplaylist_aggregation' }), parse: false }))
    const before = out.length
    const was = next
    next = ''
    walk(r.data ?? r)
    if (!next || next === was || out.length === before) break
  }
  // Les playlists automatiques (J'aime) ne peuvent pas recevoir de vidéos à la main.
  return out.filter((p) => p.id !== 'LL' && p.title)
}
export async function addToYtPlaylist(playlistId: string, videoId: string) {
  await web((y) => y.playlist.addVideos(playlistId, [videoId]))
}
export async function createYtPlaylist(title: string, videoId: string, privacy: 'PRIVATE' | 'UNLISTED' | 'PUBLIC' = 'PRIVATE') {
  await web((y) => y.playlist.create(title, [videoId], privacy))
}

// ---- Contenu du compte
/** Chaînes trouvées dans une réponse de YouTube, et jeton de la page suivante. */
export function readChannels(json: any) {
  const found = new Map<string, { id: string; title: string; thumbnail: string }>()
  let next = ''
  const t = (x: any) => x?.simpleText ?? x?.content ?? x?.runs?.map((r: any) => r.text).join('') ?? ''
  const walk = (o: any, d = 0) => {
    if (!o || typeof o !== 'object' || d > 60) return
    const c = o.channelRenderer ?? o.gridChannelRenderer
    if (c?.channelId) {
      const th = c.thumbnail?.thumbnails ?? []
      const url = String(th[th.length - 1]?.url ?? '')
      if (!found.has(c.channelId)) found.set(c.channelId, { id: c.channelId, title: t(c.title), thumbnail: url.startsWith('//') ? 'https:' + url : url })
      return
    }
    const token = o.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token
    if (token) next = token
    for (const v of Object.values(o)) walk(v, d + 1)
  }
  walk(json)
  return { list: [...found.values()].filter((c) => c.title), next }
}
/** Tous les abonnements de la chaîne connectée. `complete` : la liste a été lue jusqu'au bout. */
export async function readSubs() {
  const all = new Map<string, { id: string; title: string; thumbnail: string }>()
  let next = ''
  for (let page = 0; page < 60; page++) {
    const r: any = await web((y) => y.actions.execute('/browse', { ...(next ? { continuation: next } : { browseId: 'FEchannels' }), parse: false }))
    const c = readChannels(r.data ?? r)
    c.list.forEach((x) => all.set(x.id, x))
    // Une suite vide est une lecture coupée, jamais la fin de la liste.
    if (!c.next) return { list: [...all.values()], complete: !next || !!c.list.length }
    if (c.next === next || !c.list.length) break
    next = c.next
  }
  return { list: [...all.values()], complete: false }
}
/** Une page du compte : recommandations, historique, abonnements récents. */
export async function accountPage(kind: 'home' | 'history' | 'subs'): Promise<any> {
  try {
    return await web(async (y) => (kind === 'home' ? y.getHomeFeed() : kind === 'history' ? y.getHistory() : y.getSubscriptionsFeed()) as Promise<any>)
  } catch (e) {
    if (!(e instanceof YtError) || e.status !== 409) throw e
    // Dernier recours : la page elle-même, telle que le compte la voit.
    const data = await seePage(kind === 'home' ? '' : kind === 'history' ? 'feed/history' : 'feed/subscriptions')
    const { YT } = await import('youtubei.js/web')
    return new YT.HomeFeed((await authed()).actions, { success: true, status_code: 200, data } as any)
  }
}
/** Bouton « Vérifier la connexion » : relit la session et la chaîne. */
export async function recheck() {
  if (account?.mode !== 'web') return false
  webClient = null
  const inside = await checkSession()
  if (inside === null) throw new Error('YouTube injoignable, vérifie ta connexion internet')
  if (account) set({ ...account, expired: !inside })
  if (!inside) return false
  const before = account!
  const r = await loadIdentities(before)
  if (!r.channels?.length) set({ ...before, expired: account?.expired })
  await linkChannel().catch(() => {})
  return true
}
