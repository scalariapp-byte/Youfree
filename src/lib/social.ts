// TikTok, Instagram et Facebook dans l'appli : le vrai site, avec le compte de l'utilisateur, affiché sous la barre d'Écrin.
// J'aime, abonnements, commentaires… se font sur le site lui-même : l'appli ne lit ni mot de passe, ni message.
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { arrange } from './layout'
import { getSettings, picksOf, saveSettings, type SocialPick } from './storage'
import { isNative } from './nativeFetch'

export type Net = 'tiktok' | 'instagram' | 'facebook'
export const NETS: Record<Net, { name: string; home: string; login: string; color: string; path: string }> = {
  tiktok: { name: 'TikTok', home: 'https://www.tiktok.com/foryou', login: 'https://www.tiktok.com/foryou', color: '#fe2c55', path: 'M14 3v11.2a3.8 3.8 0 1 1-3.8-3.8M14 3c.3 2.8 2.2 4.8 5 5' },
  instagram: { name: 'Instagram', home: 'https://www.instagram.com/', login: 'https://www.instagram.com/accounts/login/', color: '#e1306c', path: 'M8 3.5h8A4.5 4.5 0 0 1 20.5 8v8a4.5 4.5 0 0 1-4.5 4.500H8A4.5 4.5 0 0 1 3.5 16V8A4.5 4.5 0 0 1 8 3.500zM12 15.700a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.400zM16.9 7.1h.01' },
  facebook: { name: 'Facebook', home: 'https://m.facebook.com/', login: 'https://m.facebook.com/login/', color: '#1877f2', path: 'M13.5 21v-8h2.800l.5-3.200h-3.300V7.700c0-1 .5-1.7 1.800-1.700H17V3.200A17 17 0 0 0 14.600 3C12 3 10.300 4.600 10.300 7.300v2.500H7.500V13h2.800v8' },
}
export const isNet = (v: unknown): v is Net => typeof v === 'string' && v in NETS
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
  show(o: Rect & { net: Net; url: string; open: boolean; dark: boolean; conf: Conf }): Promise<void>
  bounds(o: Rect): Promise<void>
  config(o: { net: Net; conf: Conf }): Promise<void>
  hide(): Promise<void>
  go(o: { net: Net; what: string; url: string }): Promise<void>
  back(o: { net: Net }): Promise<{ done: boolean }>
  pick(o: { net: Net; on: boolean }): Promise<{ json: string }>
  state(o: { net: Net }): Promise<{ logged: boolean }>
  logout(o: { net: Net }): Promise<void>
  addListener(e: 'fail', f: (o: { net: Net }) => void): Promise<PluginListenerHandle>
}
export const Social = registerPlugin<SocialPlugin>('Social')

export const confOf = (net: Net): Conf => {
  const s = getSettings()
  return { off: arrange(net, s.layout?.[net]).hidden, picks: picksOf(s.socialPicks?.[net]).map((p) => p.sel) }
}
export function savePicks(net: Net, picks: SocialPick[]) {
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
