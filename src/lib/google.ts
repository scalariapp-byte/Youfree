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
  if (token) await Native.clearToken({ token }).catch(() => {})
  token = ''
  set(null)
}

/** J'aime / plus j'aime sur YouTube. */
export async function rate(videoId: string, like: boolean) {
  await api(`videos/rate?id=${videoId}&rating=${like ? 'like' : 'none'}`, { method: 'POST' })
}

/** Publie un commentaire. */
export async function postComment(videoId: string, text: string) {
  const r = await api('commentThreads?part=snippet', {
    method: 'POST',
    body: JSON.stringify({ snippet: { videoId, topLevelComment: { snippet: { textOriginal: text } } } }),
  })
  return r.json()
}

/** Répond à un commentaire. */
export async function replyComment(parentId: string, text: string) {
  await api('comments?part=snippet', { method: 'POST', body: JSON.stringify({ snippet: { parentId, textOriginal: text } }) })
}
