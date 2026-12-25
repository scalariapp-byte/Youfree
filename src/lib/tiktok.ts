// Compte TikTok (facultatif). TikTok ne donne pas d'accès direct aux petites applis : on se connecte sur le vrai site,
// dans une fenêtre de l'appli, qui lit ensuite le profil affiché. Aucun mot de passe ni jeton n'est lu.
import { useSyncExternalStore } from 'react'
import { registerPlugin } from '@capacitor/core'
import { isNative, localFetch } from './nativeFetch'

export interface TikVideo {
  id: string
  title: string
  cover: string
  /** Tel qu'affiché par TikTok : « 12.3K ». */
  views: string
  photo: boolean
}
export interface TikTok {
  /** Vide : connecté, mais le profil n'a pas pu être lu. */
  id: string
  name: string
  avatar: string
  bio: string
  followers: string
  following: string
  likes: string
  videos: TikVideo[]
  at: number
}
interface SitePlugin {
  site(o: { url: string; title: string; before?: string; read?: boolean }): Promise<{ json: string; tiktok: boolean }>
  logoutTiktok(): Promise<void>
}
export const Site = registerPlugin<SitePlugin>('WebLogin')
const KEY = 'youfree:tiktok'
const HOME = 'https://www.tiktok.com/'

/** Ce qui vient de la page est vérifié champ par champ. Null : rien d'exploitable. */
export function parseTikTok(json: unknown, now = Date.now()): TikTok | null {
  const o = json as Record<string, unknown>
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null
  const s = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const id = /^[\w.]{1,40}$/.test(s(o.id)) ? s(o.id) : ''
  const avatar = typeof o.avatar === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(o.avatar) && o.avatar.length < 420_000 ? o.avatar : ''
  const seen = new Set<string>()
  const videos = (Array.isArray(o.videos) ? o.videos : []).flatMap((v): TikVideo[] => {
    const i = s(v?.id)
    if (!/^\d{8,25}$/.test(i) || seen.has(i)) return []
    seen.add(i)
    return [{ id: i, title: s(v.title, 300), cover: /^https:\/\/[^\s"'<>]+$/.test(s(v.cover, 2000)) ? s(v.cover, 2000) : '', views: s(v.views, 12), photo: v.photo === true }]
  })
  return { id, name: s(o.name, 60) || (id ? '@' + id : 'Mon TikTok'), avatar, bio: s(o.bio, 500), followers: s(o.followers, 20), following: s(o.following, 20), likes: s(o.likes, 20), videos: videos.slice(0, 200), at: Number(o.at) || now }
}
let account: TikTok | null = (() => {
  try {
    return parseTikTok(JSON.parse(localStorage.getItem(KEY) || 'null'))
  } catch {
    return null
  }
})()
const subs = new Set<() => void>()
async function set(a: TikTok | null) {
  if (a) localStorage.setItem(KEY, JSON.stringify(a))
  else localStorage.removeItem(KEY)
  account = a
  subs.forEach((f) => f())
  const p = await import('./profiles')
  p.editProfile(p.currentProfile().id, { tk: a ? { name: a.id ? '@' + a.id : a.name, avatar: a.avatar } : undefined })
}
export const useTikTok = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => account,
  )

/** Connexion, ou actualisation si on est déjà connecté : la fenêtre lit le profil puis se referme. */
export async function connectTikTok() {
  if (!isNative()) throw new Error('Connexion possible seulement dans l’appli Android')
  const r = await Site.site({ url: account ? HOME + 'foryou' : HOME + 'login', title: account ? 'Mise à jour de ton TikTok…' : 'Connecte-toi à TikTok', read: true })
  let got: TikTok | null = null
  try {
    got = r.json ? parseTikTok(JSON.parse(r.json)) : null
  } catch {
    /* fenêtre fermée avant la fin */
  }
  if (!r.tiktok) {
    if (account) return void (await set(null))
    throw new Error('Connexion annulée')
  }
  // Lecture incomplète : on garde ce qu'on savait déjà du même compte.
  if (account?.id && (!got?.id || (got.id === account.id && !got.videos.length))) {
    await set({ ...account, ...(got?.id ? { ...got, avatar: got.avatar || account.avatar, videos: account.videos } : {}) })
    return
  }
  await set(got ?? parseTikTok({})!)
}
export async function disconnectTikTok() {
  if (isNative()) await Site.logoutTiktok()
  await set(null)
}
/** Une page du vrai site, déjà connectée. */
export async function openTikTok(page: string, title: string) {
  if (!isNative()) throw new Error('Possible seulement dans l’appli Android')
  const r = await Site.site({ url: HOME + page, title })
  // Déconnecté depuis le site lui-même.
  if (!r.tiktok && account) await set(null)
}
/** Lecteur officiel de TikTok, à placer dans une page. */
export const tikPlayer = (id: string) => `${HOME}player/v1/${id}?autoplay=1&rel=0&description=1&music_info=1`
/** L'adresse d'une vignette expire au bout de quelques jours : le service public de TikTok en donne une neuve. */
export async function freshCover(user: string, id: string) {
  const r = await localFetch(`${HOME}oembed?url=${encodeURIComponent(`${HOME}@${user}/video/${id}`)}`)
  const u = r.ok ? (await r.json())?.thumbnail_url : ''
  return typeof u === 'string' && /^https:\/\//.test(u) ? u : ''
}
