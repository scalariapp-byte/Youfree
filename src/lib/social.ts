// TikTok, Instagram et Facebook dans l'appli : le vrai site, avec le compte de l'utilisateur, affiché sous la barre de Youfree.
// J'aime, abonnements, commentaires… se font sur le site lui-même : l'appli ne lit ni mot de passe, ni message.
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { keptIds } from './kept'
import { arrange, MORE_NETS } from './layout'
import { getSettings, picksOf, saveSettings, type SocialPick } from './storage'
import { isMac, isNative } from './nativeFetch'
import { filterSources } from './quality'
import { excludedSources } from './topics'

/** Réseaux adaptés à l'appli : boutons à retirer, diagnostic. */
export type Adapted = 'tiktok' | 'instagram' | 'facebook'
export type Net = Adapted | (typeof MORE_NETS)[number][0]
export const isAdapted = (n: string): n is Adapted => n === 'tiktok' || n === 'instagram' || n === 'facebook'
const more = (name: string, home: string, color: string, path: string) => ({ name, home, login: home, color, path })
export const NETS: Record<Net, { name: string; home: string; login: string; color: string; path: string }> = {
  tiktok: { name: 'TikTok', home: 'https://www.tiktok.com/foryou', login: 'https://www.tiktok.com/foryou', color: '#fe2c55', path: 'M14 3v11.2a3.8 3.8 0 1 1-3.8-3.8M14 3c.3 2.8 2.2 4.8 5 5' },
  instagram: { name: 'Instagram', home: 'https://www.instagram.com/', login: 'https://www.instagram.com/accounts/login/', color: '#e1306c', path: 'M8 3.5h8A4.5 4.5 0 0 1 20.5 8v8a4.5 4.5 0 0 1-4.5 4.500H8A4.5 4.5 0 0 1 3.5 16V8A4.5 4.5 0 0 1 8 3.500zM12 15.700a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.400zM16.9 7.1h.01' },
  facebook: { name: 'Facebook', home: 'https://m.facebook.com/', login: 'https://m.facebook.com/login/', color: '#1877f2', path: 'M13.5 21v-8h2.800l.5-3.200h-3.300V7.700c0-1 .5-1.7 1.800-1.700H17V3.200A17 17 0 0 0 14.600 3C12 3 10.300 4.600 10.300 7.300v2.500H7.500V13h2.800v8' },
  x: more('X', 'https://x.com/home', '#1d9bf0', 'M4.5 4h4l11 16h-4zM19 4l-6.3 7.2M11.2 13.3 5 20'),
  threads: more('Threads', 'https://www.threads.com/', '#8a3ffc', 'M16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0zm0 0v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-3.5 7.1'),
  snapchat: more('Snapchat', 'https://www.snapchat.com/web', '#d8a800', 'M12 3a5 5 0 0 0-5 5v3l-2 1 2 1.5c-.5 2-2 3-3.5 3.5 1 1.5 2.5 1 3.5 1.5 1 .8 2.500 2.500 5 2.500s4-1.700 5-2.500c1-.5 2.500 0 3.500-1.500-1.500-.5-3-1.500-3.500-3.500l2-1.500-2-1V8a5 5 0 0 0-5-5z'),
  reddit: more('Reddit', 'https://www.reddit.com/', '#ff4500', 'M12 8c5 0 9 2.500 9 6s-4 6-9 6-9-2.500-9-6 4-6 9-6zM9 13.500h.01M15 13.500h.01M9 16.500c2 1.300 4 1.300 6 0M12 8l1-4 4 1'),
  pinterest: more('Pinterest', 'https://www.pinterest.com/', '#e60023', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 20 12 10M9 13c-2-4 1-6 3.500-6s4.500 2 3.500 5-4.500 4-5.200 2'),
  linkedin: more('LinkedIn', 'https://www.linkedin.com/feed/', '#0a66c2', 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 11v5M8 8h.01M12 16v-5M12 13.500a2.200 2.200 0 0 1 4.400 0V16'),
  twitch: more('Twitch', 'https://www.twitch.tv/', '#9146ff', 'M5 4h15v10l-4 4h-4l-3 3v-3H5zM11 8v4M16 8v4'),
  discord: more('Discord', 'https://discord.com/app', '#5865f2', 'M7 7c3-1.300 7-1.300 10 0 2 3 3 6 3 9-1.500 1.200-3 1.800-4.500 2l-1-2M7 7c-2 3-3 6-3 9 1.500 1.200 3 1.800 4.500 2l1-2M8 15.500c2.700 1 5.300 1 8 0M9.500 12h.01M14.500 12h.01'),
  whatsapp: more('WhatsApp', 'https://web.whatsapp.com/', '#1fa855', 'M4 20l1.300-4A8 8 0 1 1 8.500 19zM9 9c0 3.500 2.500 6 6 6l1-1.800-2-1-1 .8c-1-.4-1.600-1-2-2l.8-1-1-2z'),
}
export const isNet = (v: unknown): v is Net => typeof v === 'string' && (isAdapted(v) || (isMac && Object.hasOwn(NETS, v)))
export interface Rect {
  x: number
  y: number
  w: number
  h: number
  vw: number
}
export interface Conf {
  [k: string]: unknown
  off: string[]
  picks: string[]
}
interface SocialPlugin {
  /** `net` : un réseau, ou `site_…` pour un site ajouté par l'utilisateur. */
  show(o: Rect & { net: Net | `site_${string}`; url: string; open: boolean; dark: boolean; conf: Conf }): Promise<void>
  preload(o: Rect & { net: Net; url: string; dark: boolean; conf: Conf }): Promise<void>
  bounds(o: Rect): Promise<void>
  config(o: { net: Net; conf: Conf }): Promise<void>
  hide(): Promise<void>
  go(o: { net: string; what: string; url: string }): Promise<void>
  back(o: { net: string }): Promise<{ done: boolean }>
  pick(o: { net: Net; on: boolean }): Promise<{ json: string }>
  scan(o: { net: Net; what?: 'comment' | 'kept' | 'at' }): Promise<{ json: string; light: number }>
  state(o: { net: Net }): Promise<{ logged: boolean }>
  logout(o: { net: string }): Promise<void>
  addListener(e: 'fail', f: (o: { net: string }) => void): Promise<PluginListenerHandle>
}
export const Social = registerPlugin<SocialPlugin>('Social')

/** Première page sans compte : les Reels d'Instagram sont publics, le reste d'Instagram et Facebook demandent une connexion. */
export const guestPage = (net: Net) => (net === 'instagram' ? 'https://www.instagram.com/reels/' : NETS[net].login)
/** Les sites suivent le thème de l'appli. */
export const darkNow = (theme: string) => (theme === 'light' ? false : theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : true)
const LAST = 'youfree:lastNet'
export const noteNet = (net: Net) => {
  try {
    localStorage.setItem(LAST, JSON.stringify({ net, at: Date.now() }))
  } catch {
    /* stockage plein */
  }
}
/** Le réseau ouvert dernièrement est préparé en arrière-plan : au toucher, il est déjà là. En 4G/5G aussi (environ 7 Mo) s'il a servi depuis moins de 3 jours. */
export async function preloadNet() {
  if (!isNative()) return
  let last: { net?: unknown; at?: number } | null = null
  try {
    last = JSON.parse(localStorage.getItem(LAST) || 'null')
  } catch {
    /* illisible */
  }
  const c = (navigator as { connection?: { type?: string; saveData?: boolean } }).connection
  if (!last || !isNet(last.net) || c?.saveData || getSettings().dataSaver) return
  const free = !c?.type || c.type === 'wifi' || c.type === 'ethernet'
  if (Date.now() - (last.at ?? 0) > (free ? 7 : 3) * 86400_000) return
  if (location.hash.startsWith('#/social')) return
  const { logged } = await Social.state({ net: last.net })
  noteGuest(last.net, !logged)
  // Sans compte, seuls TikTok et les Reels ont quelque chose à montrer.
  if (!logged && last.net !== 'tiktok' && last.net !== 'instagram') return
  await Social.preload({ net: last.net, url: logged ? NETS[last.net].home : guestPage(last.net), dark: darkNow(getSettings().theme), conf: confOf(last.net), x: 0, y: 48, w: innerWidth, h: innerHeight - 110, vw: innerWidth })
}
/** Réseaux ouverts sans compte : la page retire ce qui n'y sert à rien. */
const guests = new Set<Net>()
export const noteGuest = (net: Net, on: boolean) => void (on ? guests.add(net) : guests.delete(net))
const slug = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
/** Page publique d'Instagram sur un sujet. */
export const topicPath = (t: string) => `popular/${encodeURIComponent(slug(t))}/`
/** Page de recherche du site. Sans compte, Instagram n'ouvre que ses pages de sujets. */
export function searchPath(net: Net, q: string, logged: boolean) {
  const e = encodeURIComponent(q)
  if (net === 'instagram') return logged ? `explore/search/keyword/?q=${e}` : topicPath(q)
  const at: Partial<Record<Net, string>> = { tiktok: 'search?q=', facebook: 'search/top/?q=', x: 'search?q=', threads: 'search?q=', reddit: 'search/?q=', pinterest: 'search/pins/?q=', linkedin: 'search/results/all/?keywords=', twitch: 'search?term=' }
  return at[net] ? at[net] + e : ''
}
export const confOf = (net: Net): Conf => {
  if (!isAdapted(net)) return { off: [], picks: [] }
  const s = getSettings()
  return { guest: guests.has(net), kept: guests.has(net) ? keptIds(net) : [], off: arrange(net, s.layout?.[net]).hidden, picks: picksOf(s.socialPicks?.[net]).map((p) => p.sel), filters: { ...filterSources(s), ...excludedSources(), lang: s.strictLang ? s.lang : '' } }
}
export function savePicks(net: Adapted, picks: SocialPick[]) {
  const seen = new Set<string>()
  saveSettings({ socialPicks: { ...getSettings().socialPicks, [net]: picksOf(picks).filter((p) => !seen.has(p.sel) && seen.add(p.sel)) } })
}
/** Adresse demandée dans l'appli (« @moi », « tiktokstudio/upload ») : toujours une page du même site. */
export function pageOf(net: Net, p: string | null) {
  if (!p) return ''
  try {
    const home = new URL(NETS[net].home)
    const u = new URL(p.replace(/^[/\\]+/, ''), home.origin + '/')
    return u.origin === home.origin ? u.href : ''
  } catch {
    return ''
  }
}
// Page rechargée (changement de compte, mise à jour) : rien ne reste par-dessus.
if (isNative()) void Social.hide().catch(() => {})
