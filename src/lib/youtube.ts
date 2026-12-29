// Point d'entrée des données : tout passe par le téléphone (InnerTube via youtubei.js),
// sans clé ni quota. Le module lourd est chargé une seule fois, dès le démarrage.
import { ANIME_THEMES, isAnime } from './anime'
import { isWhole } from './aired'
import { isLabelledAI } from './aiLabels'
import { isAI, isClickbait, isHateful, isKids, isPolitical } from './quality'
import { getBlocked, getSettings, type LocalChannel } from './storage'
import { channelOfTopic, isTopic, norm, noteHit, topicRegex, namesArtist } from './topics'
import { canUseLocal } from './nativeFetch'
import { langScore, onlyLang, prioritize, themeQuery } from './i18n'

export interface Video {
  id: string
  title: string
  description: string
  channelId: string
  channelTitle: string
  publishedAt: string
  thumbnail: string
  durationSec: number
  views: number
  likes: number
  /** Déjà aimée sur YouTube avec mon compte (connecté seulement). */
  liked?: boolean
  categoryId: string
  live: boolean
  /** Format vertical court (Shorts). */
  isShort?: boolean
  /** Résultat de recherche contenant toute la recherche. */
  exact?: boolean
  channelAvatar?: string
}

export interface Channel extends LocalChannel {
  description: string
  subscribers: number
  videoCount: number
  banner?: string
  uploadsPlaylist: string
}

export interface Comment {
  id: string
  author: string
  /** Chaîne de l'auteur (pour ouvrir son compte). */
  authorId?: string
  authorAvatar: string
  text: string
  likes: number
  publishedAt: string
  replies?: number
  pinned?: boolean
  hearted?: boolean
  owner?: boolean
  /** J'aime mis avec mon compte. */
  liked?: boolean
}

export type SearchFilter = '' | 'shorts' | 'short' | 'long' | 'today' | 'week' | 'month' | 'popular'

const local = () => import('./innertube')
/** Préchauffage : charge le module et ouvre la session YouTube pendant l'affichage. */
export const warmUp = () => canUseLocal() && local().then((m) => m.warm()).catch(() => {})

export const isAvailable = canUseLocal
export const uploadsOf = (channelId: string) => 'UU' + channelId.slice(2)

/** Retire les chaînes masquées, les sujets exclus et les chaînes de ces sujets. */
export function applyFilters(videos: Video[]): Video[] {
  const { hideAI, hideClickbait, hideHate, hidePolitics, hideKids, interests } = getSettings()
  const roblox = interests.includes('g_roblox')
  if (hideAI || hideClickbait || hideHate || hidePolitics || hideKids)
    videos = videos.filter((v) => !(hideAI && (isAI(v) || isLabelledAI(v.id))) && !(hideClickbait && isClickbait(v) && !isWhole(v)) && !(hideHate && isHateful(v)) && !(hidePolitics && isPolitical(v)) && !(hideKids && isKids(v, roblox)))
  const blocked = getBlocked()
  if (!blocked.length) return videos.filter((v) => v.id)
  const chans = blocked.filter((c) => !isTopic(c))
  // Identifiants et noms vides ignorés : les Shorts n'indiquent pas toujours leur chaîne.
  const ids = new Set(chans.map((c) => c.id).filter(Boolean))
  const names = new Set(chans.map((c) => c.title).filter(Boolean))
  const re = topicRegex()
  return videos.filter((v) => {
    if (!v.id || ids.has(v.channelId) || names.has(v.channelTitle)) return false
    if (namesArtist(v.title, v.channelTitle)) return false
    if (!re) return true
    if (channelOfTopic(v.channelId)) return false
    if (re.test(` ${norm(`${v.title} ${v.channelTitle}`)} `)) {
      noteHit(v.channelId, v.id)
      return false
    }
    return true
  })
}

/** Centres d'intérêt à charger : ceux pour enfants sont laissés de côté quand ces vidéos sont masquées. */
// Toujours une copie : mélanger la liste rendue changeait l'ordre des goûts enregistrés, et l'accueil se rechargeait.
export const wantedInterests = (keys: string[]) =>
  getSettings().animeOnly ? [...ANIME_THEMES] : getSettings().hideKids ? keys.filter((k) => !isKids({ title: `${themeQuery('fr', k)} ${themeQuery('en', k)}`, channelTitle: '', description: '' }, k === 'g_roblox')) : [...keys]

export const isShortVideo = (v: Video) =>
  !!v.isShort || (!v.live && v.durationSec > 0 && v.durationSec <= 60) || /#shorts?\b/i.test(v.title)

/** Sépare Shorts et vidéos classiques, sans doublons. */
export function splitShorts(list: Video[]) {
  const videos: Video[] = []
  const shorts: Video[] = []
  const seen = new Set<string>()
  for (const v of applyFilters(list)) {
    if (seen.has(v.id)) continue
    seen.add(v.id)
    ;(isShortVideo(v) ? shorts : videos).push(v)
  }
  return { videos, shorts }
}

const filtered = async (p: Promise<{ videos: Video[]; next?: string }>) => {
  const r = await p
  return { videos: prioritize(applyFilters(r.videos), getSettings().lang), next: r.next }
}

export const getVideos = async (ids: string[]) => {
  const l = await local()
  return Promise.all(ids.map((id) => l.video(id)))
}
/** Thème Animés : rien d'autre, y compris dans la suite de la liste. */
const strict = async (cat: string | undefined, p: Promise<{ videos: Video[]; next?: string }>) => {
  const r = await p
  return cat === 'anime' || (cat && getSettings().animeOnly && ANIME_THEMES.includes(cat)) ? { ...r, videos: r.videos.filter(isAnime) } : r
}
/** Réglage « Seulement des animés » : s'applique à ce que l'appli propose, jamais aux recherches ni aux abonnements. */
export const tasteOnly = (l: Video[]) => (getSettings().animeOnly ? l.filter(isAnime) : l)
export const getTrending = async (cat?: string, token?: string) => strict(cat, filtered((await local()).trending(cat, token)))
export const search = async (q: string, token?: string, filter: SearchFilter = '') =>
  filtered(filter === 'shorts' ? (await local()).shorts(q, token) : (await local()).search(q, token, filter))
/**
 * Recherche avancée sans fin. `cursor` garde l'état : page YouTube, variante (tri inverse),
 * puis recherches associées. Renvoie toujours une suite tant qu'il reste des idées.
 */
export interface SearchCursor {
  /** Phase « page du hashtag » (avant la recherche classique). */
  tag?: boolean
  token?: string
  variant: number
  queries: string[]
  qi: number
  seen: string[]
}
export async function searchPlus(q: string, o: import('./searchPlus').SearchOpts, cursor?: SearchCursor): Promise<{ videos: Video[]; cursor?: SearchCursor }> {
  // Artiste exclu : tout serait filtré, on n'enchaîne pas les pages pour rien.
  if (namesArtist(q)) return { videos: [] }
  const { ytFilters, localFilter } = await import('./searchPlus')
  const { parseQuery, relevance, isExact, rank, rephrase } = await import('./relevance')
  const want = parseQuery(q)
  const exact = (v: Video) => isExact(want, relevance(want, v))
  const l = await local()
  if (o.aired) {
    // Œuvres entières : seulement celles demandées (sous tous ses noms), sinon rien.
    const { airedNames, airedSearch } = await import('./aired')
    const names = airedNames(q).map(parseQuery)
    const { genreQueries, hasGenre } = await import('./genres')
    const kind = o.aired
    const { voices } = await import('./shows')
    const about = (v: Video) => (!o.voice || voices(v).includes(o.voice)) && (!o.genre || hasGenre(kind, o.genre, v)) && names.some((w) => isExact(w, relevance(w, v)))
    // Le tri final se fait à l'écran. Ici : aller chercher d'abord ce qui est populaire ou récent, puis le reste.
    // Thème de séries ou d'animés : les noms sont connus, une seule passe suffit.
    const f = ytFilters({ ...o, sort: 'relevance' }, 0)
    const wide = !o.genre || kind === 'film_yt'
    const rounds = wide && o.sort === 'popularity' ? [{ ...f, prioritize: 'popularity' }, f] : wide && o.sort === 'recent' && o.date === 'all' ? [{ ...f, upload_date: 'month' }, f] : [f]
    const r = await l.aired(o.aired, cursor?.token, q ? airedSearch(o.aired, q, getSettings().lang) : genreQueries(kind, o.genre), about, rounds)
    const mine = (v: Video) => langScore(`${v.title} ${v.channelTitle}`, getSettings().lang) > 0
    const videos = localFilter(onlyLang(applyFilters(r.videos), getSettings().lang), o, { seen: new Set([...getHistoryIds(), ...seenShortIds()]), mine })
    return { videos, cursor: r.next ? { token: r.next, variant: 0, queries: [q], qi: 0, seen: [] } : undefined }
  }
  // Recherche « #mot » : d'abord la vraie page du hashtag, puis la recherche classique.
  const tags = q.match(/#[\p{L}\p{N}_]+/gu) ?? []
  const c: SearchCursor = cursor ? { ...cursor } : { tag: tags.length > 0, variant: 0, queries: [q], qi: 0, seen: [] }
  const seen = new Set(c.seen)
  const watched = new Set([...getHistoryIds(), ...seenShortIds()])
  const lang = getSettings().lang
  const out: Video[] = []
  const ctx = { seen: watched, mine: (v: Video) => langScore(`${v.title} ${v.channelTitle}`, lang) > 0, exact }
  // Plusieurs pages si les filtres en retirent beaucoup (au moins 8 résultats par chargement).
  for (let tries = 0; tries < 4 && out.length < 8; tries++) {
    const query = c.queries[c.qi] ?? q
    let r: { videos: Video[]; next?: string }
    const inTag = !!c.tag
    try {
      r = inTag ? await l.hashtag(tags[0] ?? q, c.token) : await l.searchRaw(query, ytFilters(o, c.variant), c.token)
    } catch (e) {
      // Page du hashtag absente : on passe à la recherche classique. Sinon l'erreur est montrée (bouton « Réessayer »).
      if (!inTag && !out.length) throw e
      if (!inTag) break
      r = { videos: [] }
    }
    if (inTag) {
      // Une vidéo du hashtag qui ne contient pas les autres mots de la recherche est quand même gardée.
      const fresh = applyFilters(r.videos).filter((v) => !seen.has(v.id))
      fresh.forEach((v) => seen.add(v.id))
      out.push(...localFilter(fresh, o, ctx))
      if (r.next) c.token = r.next
      else {
        c.tag = false
        c.token = undefined
      }
      continue
    }
    const fresh = applyFilters(r.videos).filter((v) => !seen.has(v.id))
    fresh.forEach((v) => seen.add(v.id))
    out.push(...localFilter(fresh, o, ctx))
    // Première page : si peu de vidéos contiennent vraiment toute la recherche, on la reformule pour les trouver.
    if (!cursor && !c.token && c.qi === 0 && c.variant === 0 && out.filter(exact).length < 8) {
      const more = await Promise.all(rephrase(q).map((x) => l.searchRaw(x, ytFilters(o, 0)).then((y) => y.videos, () => [] as Video[])))
      const extra = applyFilters(more.flat()).filter((v) => exact(v) && !seen.has(v.id) && seen.add(v.id))
      out.push(...localFilter(extra, o, ctx))
    }
    if (r.next) c.token = r.next
    else {
      // Plus de page : autre tri, puis recherches associées.
      c.token = undefined
      if (c.variant === 0) c.variant = 1
      else {
        c.variant = 0
        if (c.queries.length === 1) c.queries = [q, ...(await l.suggest(q).catch(() => [] as string[])).filter((x) => x.toLowerCase() !== q.toLowerCase()).slice(0, 12)]
        c.qi++
        if (c.qi >= c.queries.length) return { videos: rank(want, out), cursor: undefined }
      }
    }
  }
  c.seen = [...seen].slice(-1500)
  const sorted = o.sort === 'recent' ? out.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || '')) : out
  return { videos: rank(want, sorted), cursor: c }
}
const getHistoryIds = () => {
  try {
    return (JSON.parse(localStorage.getItem('youfree:history') || '[]') as { id: string }[]).map((h) => h.id)
  } catch {
    return []
  }
}
const seenShortIds = () => {
  try {
    return JSON.parse(localStorage.getItem('youfree:seenShorts') || '[]') as string[]
  } catch {
    return []
  }
}

export const suggest = async (q: string) => (q.trim() ? (await local()).suggest(q).then((l) => l.filter((x) => !namesArtist(x))) : [])
export const getChannel = async (id: string) => (await local()).channel(id)
export const getPlaylistVideos = async (id: string, max = 30, token?: string) => (await local()).playlistVideos(id, max, token)
export const getPlaylistFull = async (id: string) => (await local()).playlistFull(id)
export const getCommentPage = async (id: string, sort?: 'TOP_COMMENTS' | 'NEWEST_FIRST', token?: string) => (await local()).commentPage(id, sort, token)
export const getReplies = async (cid: string) => (await local()).commentReplies(cid)
export const getComments = async (id: string) => (await local()).comments(id)
export const getShorts = async (cat?: string, token?: string) => strict(cat, filtered((await local()).shorts(themeQuery(getSettings().lang, cat, true), token)))
export const getOtherChannels = async (id: string) => (await local()).otherChannels(id)
export const findChannels = async (q: string) => (await local()).searchChannels(q)
/** Contenu du compte YouTube connecté, filtré comme le reste. */
export const getAccountVideos = async (kind: 'home' | 'history' | 'subs', token?: string) => {
  const r = await (await local()).accountVideos(kind, token)
  return { videos: applyFilters(r.videos), next: r.next }
}
export const getChannelShorts = async (id: string) => (await local()).channelShorts(id)

const FEED_CACHE = 'youfree:feed'
/** Fil d'abonnements chronologique, mis en cache 15 min. */
export async function getSubscriptionFeed(channels: LocalChannel[], force = false): Promise<Video[]> {
  const key = channels.map((c) => c.id).sort().join(',')
  if (!force) {
    try {
      const c = JSON.parse(sessionStorage.getItem(FEED_CACHE) || 'null')
      if (c?.key === key && Date.now() - c.at < 15 * 60_000) return applyFilters(c.videos)
    } catch {
      /* ignore */
    }
  }
  const videos = await (await local()).subscriptionFeed(channels)
  try {
    sessionStorage.setItem(FEED_CACHE, JSON.stringify({ key, at: Date.now(), videos }))
  } catch {
    /* ignore */
  }
  return applyFilters(videos)
}
