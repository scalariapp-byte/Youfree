// Liens ouverts depuis une autre appli (WhatsApp, SMS…), partagés ou collés : YouTube, TikTok, Instagram et Facebook s'ouvrent ici.
// N'importe qui peut fabriquer un lien : seules ces adresses passent, et chaque morceau est vérifié.
import { CapacitorHttp } from '@capacitor/core'
import { isNative } from './nativeFetch'
import { isAdapted, isNet, NETS, type Net } from './social'
import { toast } from './toast'

const ID = /^[\w-]{11}$/
/** À demander au site avant d'ouvrir : lien court, nom de chaîne, playlist. */
export interface Ask {
  ask: 'short' | 'channel' | 'playlist'
  value: string
}
/** Mouchards ajoutés par les applis quand on partage : ils disent qui a envoyé le lien. */
const TRACK = /^(utm_\w+|igsh(id)?|fbclid|mibextid|rdid|share_url|_r|_t|_d|si|feature|sender_\w+|share_\w+|is_from_webapp|is_copy_url|tt_from|u_code|ugbiz_name|checksum|sec_user_id|social_share_type|source|__tn__|__cft__.*|ref|refsrc|sfnsn|s|wa_\w+|paipv|eav)$/i
const seconds = (t: string | null) => {
  const m = t?.match(/^(?:(\d{1,3})h)?(?:(\d{1,4})m)?(?:(\d{1,6})s?)?$/)
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0
}
export function toUrl(text: string): URL | null {
  const t = text.trim()
  if (!t || /\s/.test(t)) return null
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : /^[\w-]+(\.[\w-]+)+\//.test(t) ? `https://${t}` : '-')
    return u.username || u.password || u.port ? null : u
  } catch {
    return null
  }
}

function youtube(u: URL): string | Ask | null {
  const p = u.pathname.split('/').filter(Boolean)
  const watch = (id = '') => {
    const t = seconds(u.searchParams.get('t') ?? u.searchParams.get('start'))
    return ID.test(id) ? `/watch/${id}${t ? `?t=${t}` : ''}` : null
  }
  if (u.hostname === 'youtu.be') return watch(p[0])
  if (!p.length) return '/'
  if (p[0] === 'watch') return watch(u.searchParams.get('v') ?? p[1])
  if (p[0] === 'shorts') return p[1] ? (ID.test(p[1]) ? `/shorts?v=${p[1]}` : null) : '/shorts'
  if (p[0] === 'live' || p[0] === 'embed' || p[0] === 'v') return watch(p[1])
  if (p[0] === 'playlist') {
    const l = u.searchParams.get('list') ?? ''
    return /^[\w-]{10,60}$/.test(l) ? { ask: 'playlist', value: l } : null
  }
  if (p[0] === 'results' || p[0] === 'search') {
    const q = u.searchParams.get('search_query') ?? u.searchParams.get('q')
    return q ? `/search?q=${encodeURIComponent(q)}` : '/search'
  }
  if (p[0] === 'hashtag' && p[1]) return `/search?q=${encodeURIComponent(`#${decode(p[1])}`)}`
  if (p[0] === 'channel') return /^UC[\w-]{22}$/.test(p[1] ?? '') ? `/channel/${p[1]}` : null
  if (p[0][0] === '@') return { ask: 'channel', value: `https://www.youtube.com/${p[0]}` }
  if ((p[0] === 'c' || p[0] === 'user') && p[1]) return { ask: 'channel', value: `https://www.youtube.com/${p[0]}/${p[1]}` }
  return null
}
const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** Page du réseau, sans les mouchards. */
function social(net: Net, u: URL) {
  for (const k of [...u.searchParams.keys()]) if (TRACK.test(k)) u.searchParams.delete(k)
  const path = (u.pathname + u.search).replace(/^\/+/, '')
  return `/social/${net}${path ? `?p=${encodeURIComponent(path)}` : ''}`
}

/** Lien → page de l'appli, ou ce qu'il faut demander d'abord, ou rien (lien d'un autre site). */
export function linkRoute(text: string, unwrapped = false): string | Ask | null {
  const u = toUrl(text)
  if (!u) return null
  const h = u.hostname.toLowerCase()
  if (h === 'youtu.be' || /^((www|m|music)\.)?youtube\.com$/.test(h)) return youtube(u)
  // « l.facebook.com/l.php?u=… » : l'adresse utile est dedans.
  if (/^lm?\.(facebook|instagram)\.com$/.test(h)) return unwrapped ? null : linkRoute(u.searchParams.get('u') ?? '', true)
  if (/^(vm|vt)\.tiktok\.com$/.test(h) || (/^(www\.|m\.)?tiktok\.com$/.test(h) && /^\/(t|v)\/./.test(u.pathname)) || h === 'fb.watch' || h === 'fb.me') return { ask: 'short', value: `https://${h}${u.pathname}${u.search}` }
  if (/^(www\.|m\.)?tiktok\.com$/.test(h)) return social('tiktok', u)
  if (/^(www\.)?instagram\.com$/.test(h) || h === 'instagr.am') return social('instagram', u)
  if (/^((www|m|web|mbasic|[a-z]{2}-[a-z]{2})\.)?facebook\.com$/.test(h)) return social('facebook', u)
  // Sur Mac, les autres réseaux affichés tels quels.
  const other = (Object.keys(NETS) as Net[]).find((n) => !isAdapted(n) && isNet(n) && new URL(NETS[n].home).hostname.replace(/^www\./, '') === h.replace(/^www\./, ''))
  return other ? social(other, u) : null
}

/** Suit un lien court jusqu'à la vraie page. */
async function follow(url: string) {
  const r = await CapacitorHttp.request({ url, method: 'GET', headers: { 'User-Agent': navigator.userAgent, 'Accept-Language': 'fr' }, responseType: 'text', connectTimeout: 8000, readTimeout: 8000 })
  const end = new URL(r.url || url)
  // Facebook renvoie parfois vers sa page de connexion, avec la vraie adresse à côté.
  const next = /(^|\.)facebook\.com$/.test(end.hostname) && /^\/login/.test(end.pathname) && end.searchParams.get('next')
  const to = linkRoute(next || end.href)
  if (typeof to !== 'string' || to === '/social/tiktok' || to === '/social/facebook') throw new Error('Ce lien ne mène plus à rien')
  return to
}

/** Page à ouvrir pour ce lien. Erreur : lien inconnu ou introuvable. */
export async function resolveLink(text: string): Promise<string> {
  const r = linkRoute(text)
  if (!r) throw new Error('Ce lien ne vient pas de YouTube, TikTok, Instagram ou Facebook')
  if (typeof r === 'string') return r
  if (r.ask === 'short') {
    if (!isNative()) throw new Error('Lien court : à ouvrir dans l’appli')
    return follow(r.value)
  }
  if (r.ask === 'channel') {
    const { getClient } = await import('./innertube')
    const e = await (await getClient()).resolveURL(r.value)
    const id = (e.payload as { browseId?: unknown })?.browseId
    if (typeof id !== 'string' || !/^UC[\w-]{22}$/.test(id)) throw new Error('Chaîne introuvable')
    return `/channel/${id}`
  }
  const { getPlaylistVideos } = await import('./youtube')
  const first = (await getPlaylistVideos(r.value)).videos[0]
  if (!first) throw new Error('Playlist vide ou privée')
  return `/watch/${first.id}`
}

/** Ouvre le lien ; `nav` reçoit la page. */
export async function openLink(text: string, nav: (to: string) => void) {
  try {
    const wait = typeof linkRoute(text) === 'object' && linkRoute(text) !== null
    if (wait) toast('Ouverture du lien…')
    nav(await resolveLink(text))
  } catch (e) {
    toast((e as Error).message || 'Lien impossible à ouvrir')
  }
}
