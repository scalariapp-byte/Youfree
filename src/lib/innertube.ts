// Mode « sans clé » : le téléphone interroge YouTube directement (API interne InnerTube,
// via youtubei.js). Aucune clé, aucun quota, aucun serveur intermédiaire.
// Les réponses sont demandées en français si c'est la langue choisie (titres traduits par les créateurs
// affichés tels quels), sinon en anglais ; dates et compteurs sont lus dans les deux langues.
import { INTERESTS } from './interests'
import { animeQueries, isAnime } from './anime'
import { airedQueries, isAired, type Aired } from './aired'
import { norm, termsOf } from './topics'
import { Innertube } from 'youtubei.js/web'
import { localFetch } from './nativeFetch'
import { getSettings, type LocalChannel } from './storage'
import type { Channel, Comment, Video } from './youtube'

/* eslint-disable @typescript-eslint/no-explicit-any */

let client: Promise<Innertube> | null = null
let clientRegion = ''
export const apiLang = () => (getSettings().lang === 'fr' ? 'fr' : 'en')
function yt() {
  const region = getSettings().region + ':' + apiLang()
  if (!client || clientRegion !== region) {
    clientRegion = region
    client = Innertube.create({
      lang: apiLang(),
      location: getSettings().region,
      retrieve_player: false,
      generate_session_locally: true,
      fetch: localFetch,
    }).catch((e) => {
      client = null
      throw e
    })
  }
  return client
}

// ---------- Analyse des textes renvoyés par YouTube

const txt = (t: any): string => (t == null ? '' : typeof t === 'string' ? t : (t.text ?? t.toString?.() ?? ''))

export function parseCount(s = ''): number {
  // « 1,234 views », « 1.2K », « 1,2 k vues », « 3,4 M de vues », « 1 234 vues », « 2 Md »
  const t = s
    .replace(/(\d)[\s\u00a0\u202f](?=\d{3}\b)/g, '$1')
    // « 1,2 million », « 5,4 milliards » écrits en toutes lettres.
    .replace(/(\d)[\s\u00a0\u202f]*(?:milliards?|billions?)\b/i, '$1 Md')
    .replace(/(\d)[\s\u00a0\u202f]*millions?\b/i, '$1 M')
  const m = t.match(/(\d+(?:[.,]\d+)*)\s*(Mrd|Md|k|K|M|B|G)?(?![a-zA-Z])/)
  if (!m) return 0
  let num = m[1]
  // Virgule suivie de 3 chiffres sans unité = séparateur de milliers ; sinon virgule décimale.
  if (/,\d{3}(\D|$)/.test(num) && !m[2]) num = num.replace(/,/g, '')
  else if (/^\d{1,3}(,\d{3})+$/.test(num)) num = num.replace(/,/g, '')
  else num = num.replace(',', '.')
  const unit = m[2] ?? ''
  const mult = /^(Mrd|Md|B|G)$/.test(unit) ? 1e9 : unit === 'M' ? 1e6 : /^k$/i.test(unit) ? 1e3 : 1
  return Math.round(parseFloat(num) * mult)
}

/** « 3 days ago », « Streamed 2 weeks ago » → horodatage ISO approximatif. */
export function parseRelative(s = ''): string {
  // Suivi d'une lettre, ce n'est pas l'unité : « 2 an » oui, « 12 janv. 2020 » non.
  const m = s.match(/(\d+)\s*(secondes?|seconds?|sec|minutes?|min|heures?|hours?|hr|h|jours?|days?|semaines?|weeks?|sem|wk|mois|months?|mo|années?|ans?|years?|yr)(?![\p{L}])/iu)
  if (!m) {
    // « 3 déc. 2020 », « Première diffusée le 12 août 2019 » : inconnu de Date.parse.
    const f = s.match(/(\d{1,2})(?:er)?\s+(janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc)\p{L}*\.?\s+(\d{4})/iu)
    if (f) return new Date(Date.UTC(Number(f[3]), ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'].indexOf(f[2].toLowerCase()), Number(f[1]), 12)).toISOString()
    const d = Date.parse(s.replace(/^(Premiered|Streamed live on|Started streaming on)\s*/i, ''))
    return isNaN(d) ? '' : new Date(d).toISOString()
  }
  const u = m[2].toLowerCase()
  const sec = /^s(ec|$)/.test(u) ? 1 : /^min/.test(u) ? 60 : /^h/.test(u) ? 3600 : /^(j|d)/.test(u) ? 86400 : /^(sem|w)/.test(u) ? 604800 : /^mo/.test(u) ? 2592000 : 31536000
  return new Date(Date.now() - Number(m[1]) * sec * 1000).toISOString()
}

export function parseClock(s = ''): number {
  if (!/^\d+(:\d+)+$/.test(s.trim())) return 0
  return s
    .trim()
    .split(':')
    .reduce((a, x) => a * 60 + Number(x), 0)
}

/** Cherche dans un arbre de nœuds la première chaîne qui correspond. */
function findString(node: any, re: RegExp, depth = 0, seen = new Set<any>()): string {
  if (node == null || depth > 9) return ''
  if (typeof node === 'string') return re.test(node) ? node : ''
  if (typeof node !== 'object' || seen.has(node)) return ''
  seen.add(node)
  if (typeof node.text === 'string' && re.test(node.text)) return node.text
  for (const v of Object.values(node)) {
    const r = findString(v, re, depth + 1, seen)
    if (r) return r
  }
  return ''
}

/** Cherche un identifiant de chaîne (UC…) dans un nœud. */
function findChannelId(node: any): string {
  const s = findString(node, /^UC[\w-]{22}$/)
  return s
}

/** Vidéo publiée par plusieurs chaînes : la première de la fenêtre « Collaborateurs ». */
const together = (author: any): string => author?.endpoint?.command?.inline_content?.custom_content?.items?.map((i: any) => i?.renderer_context?.command_context?.on_tap?.payload?.browseId).find((x: unknown) => typeof x === 'string' && /^UC[\w-]{22}$/.test(x)) ?? ''

const thumbFor = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
const bestThumb = (arr: any): string => {
  if (!Array.isArray(arr) || !arr.length) return ''
  const t = [...arr].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]
  const url: string = t.url ?? ''
  return url.startsWith('//') ? 'https:' + url : url
}

/** Convertit n'importe quel nœud « vidéo » (Video, GridVideo, CompactVideo, LockupView…) en Video. */
function toVideo(n: any, fallbackChannel?: { id: string; title: string }): Video | null {
  if (!n) return null
  const type: string = n.type ?? n.constructor?.type ?? ''
  if (type === 'ShortsLockupView' || type === 'ReelItem') {
    const id: string =
      n.on_tap_endpoint?.payload?.videoId ?? (type === 'ReelItem' ? n.id : String(n.entity_id ?? '').replace(/^shorts-shelf-item-/, ''))
    if (!id || id.length !== 11) return null
    const viewsTxt = txt(n.overlay_metadata?.secondary_text) || txt(n.views)
    return {
      id,
      title: txt(n.overlay_metadata?.primary_text) || txt(n.title) || String(n.accessibility_text ?? '').split(',')[0],
      description: '',
      channelId: fallbackChannel?.id ?? '',
      channelTitle: fallbackChannel?.title ?? '',
      publishedAt: '',
      thumbnail: `https://i.ytimg.com/vi/${id}/oar2.jpg`,
      durationSec: 0,
      views: parseCount(viewsTxt),
      likes: 0,
      categoryId: '',
      live: false,
      isShort: true,
    }
  }
  if (type === 'LockupView') {
    if (n.content_type !== 'VIDEO' || !n.content_id) return null
    const id: string = n.content_id
    const rows: any[] = n.metadata?.metadata?.metadata_rows ?? []
    const parts: string[] = rows.flatMap((r) => (r.metadata_parts ?? []).map((p: any) => txt(p.text))).filter(Boolean)
    const viewsTxt = parts.find((p) => /views?|watching|vues?|spectateurs?|regardent/i.test(p)) ?? ''
    const agoTxt = parts.find((p) => /ago|Streamed|Premiered|il y a|Diffusé|Première/i.test(p)) ?? ''
    const channelTitle = parts.find((p) => p !== viewsTxt && p !== agoTxt) ?? fallbackChannel?.title ?? ''
    const durationTxt = findString(n.content_image, /^\d+(:\d+)+$/)
    return {
      id,
      title: txt(n.metadata?.title),
      description: '',
      channelId: findChannelId(n.metadata) || fallbackChannel?.id || '',
      channelTitle,
      publishedAt: parseRelative(agoTxt),
      thumbnail: thumbFor(id),
      durationSec: parseClock(durationTxt),
      views: parseCount(viewsTxt),
      likes: 0,
      categoryId: '',
      live: /watching|spectateurs?|regardent/i.test(viewsTxt) || !!findString(n.content_image, /^(LIVE|EN DIRECT)$/),
    }
  }
  const id: string = n.video_id ?? n.id
  if (!id || typeof id !== 'string' || id.length !== 11) return null
  const durationTxt = txt(n.length_text) || txt(n.duration?.text ?? n.duration) || findString(n.thumbnail_overlays, /^\d+(:\d+)+$/)
  const viewsTxt = txt(n.view_count) || txt(n.views) || txt(n.short_view_count)
  const durationSec = typeof n.duration?.seconds === 'number' && n.duration.seconds ? n.duration.seconds : parseClock(durationTxt)
  const liveBadge = (n.badges ?? []).some((b: any) => b?.style === 'BADGE_STYLE_TYPE_LIVE_NOW' || b?.label === 'LIVE' || b?.label === 'EN DIRECT')
  return {
    id,
    title: txt(n.title),
    description: txt(n.description_snippet) || (typeof n.description === 'string' ? n.description : ''),
    channelId: n.author?.id && n.author.id !== 'N/A' ? n.author.id : fallbackChannel?.id || together(n.author),
    channelTitle: n.author?.name && n.author.name !== 'N/A' ? n.author.name : fallbackChannel?.title ?? '',
    publishedAt: parseRelative(txt(n.published)),
    thumbnail: thumbFor(id),
    durationSec,
    views: parseCount(viewsTxt),
    likes: 0,
    categoryId: '',
    live: !durationSec && (liveBadge || /watching|spectateurs?|regardent/i.test(viewsTxt)),
    channelAvatar: bestThumb(n.author?.thumbnails) || undefined,
  }
}

function toVideos(nodes: any[] | undefined, fallbackChannel?: { id: string; title: string }): Video[] {
  const seen = new Set<string>()
  const out: Video[] = []
  for (const n of nodes ?? []) {
    const v = toVideo(n, fallbackChannel)
    if (v && !seen.has(v.id)) {
      seen.add(v.id)
      out.push(v)
    }
  }
  return out
}

// ---------- Pagination : youtubei.js garde l'état dans des objets, on les indexe par jeton.

const continuations = new Map<string, any>()
let tokenSeq = 0
function remember(feed: any): string | undefined {
  if (!feed?.has_continuation) return undefined
  const token = `c${++tokenSeq}`
  continuations.set(token, feed)
  while (continuations.size > 600) continuations.delete(continuations.keys().next().value!)
  return token
}
async function resume(token: string) {
  const feed = continuations.get(token)
  if (!feed) throw new Error('Page suivante expirée')
  // Gardé après lecture : une page revue depuis le cache redemande la même suite
  // (le jeton oublié renvoyait la première page, donc toute la liste en double).
  return feed.getContinuation()
}

// ---------- API publique (mêmes signatures que le mode clé API)

// « Tendances » n'existe plus côté YouTube : on prend les vidéos les plus populaires
// de la semaine pour un thème donné.
import { themeQuery } from './i18n'

/** Ouvre la session à l'avance pour que la première requête soit immédiate. */
export const warm = () => yt()
export const getClient = () => yt()

/** Épisodes entiers des chaînes officielles : plusieurs recherches suivies ensemble, page après page. */
const airedNext = new Map<string, { tokens: string[]; todo: { q: string; f: any }[]; seen: string[] }>()
export async function aired(kind: Aired, pageToken?: string, queries?: string[], keep: (v: Video) => boolean = () => true, rounds: any[] = [{ type: 'video' }]) {
  const state = pageToken ? airedNext.get(pageToken) : undefined
  // Suite oubliée (beaucoup d'autres listes ouvertes depuis) : la liste s'arrête là, sans erreur à répétition.
  if (pageToken && !state) return { videos: [], next: undefined }
  const seen = new Set(state?.seen)
  const out: Video[] = []
  let failure: unknown
  let tokens = state?.tokens ?? []
  // Huit recherches à la fois ; celles qui restent servent pour la suite de la liste.
  let todo = state?.todo ?? (() => {
    const qs = queries ?? airedQueries(kind, getSettings().lang)
    return rounds.flatMap((f) => qs.map((q) => ({ q, f })))
  })()
  // Beaucoup de copies sont retirées : on lit jusqu'à 3 pages pour en montrer assez.
  for (let n = 0; n < 4 && out.length < 12 && (todo.length || tokens.length); n++) {
    const asks = todo.slice(0, 8)
    const c = asks.length ? await yt() : undefined
    const pages: any[] = await Promise.all((asks.length ? asks.map(({ q, f }) => c!.search(q, f)) : tokens.map(resume)).map((p: Promise<any>) => p.catch((e: Error) => (/expirée/.test(e.message) || (failure = e), null))))
    const lists = pages.map((r) => (r ? toVideos(r.videos).filter((v) => isAired(v, kind) && keep(v)) : []))
    for (let i = 0; i < 40; i++) for (const l of lists) if (l[i] && !seen.has(l[i].id)) (seen.add(l[i].id), out.push(l[i]))
    // Une recherche qui ne ramène plus d'épisode officiel n'est pas poursuivie.
    const follow = pages.flatMap((r, i) => (r && lists[i].length ? (remember(r) ?? []) : []))
    tokens = asks.length ? [...tokens, ...follow] : follow
    todo = todo.slice(8)
  }
  if (failure && !out.length) throw failure
  let next: string | undefined
  if (tokens.length || todo.length) {
    next = `d${++tokenSeq}`
    airedNext.set(next, { tokens, todo, seen: [...seen] })
    while (airedNext.size > 200) airedNext.delete(airedNext.keys().next().value!)
  }
  return { videos: out, next }
}

export async function trending(categoryId?: string, pageToken?: string) {
  if (pageToken && continuations.has(pageToken)) {
    const r = await resume(pageToken)
    return { videos: toVideos(r.videos), next: remember(r) }
  }
  const q = themeQuery(getSettings().lang, categoryId)
  const c = await yt()
  if (!categoryId || categoryId === 'all') {
    const r: any = await c.search(q, { upload_date: 'week', type: 'video', prioritize: 'popularity' })
    return { videos: toVideos(r.videos), next: remember(r) }
  }
  // Thème choisi : les plus vues de la semaine sont souvent hors sujet (YouTube les associe de loin).
  // On les mêle aux résultats les plus proches du thème, et ce qui en parle vraiment passe devant.
  const near = (o: any) => c.search(q, { type: 'video', ...o }).catch((e: Error) => e) as Promise<any>
  const [hot, month] = await Promise.all([near({ upload_date: 'week', prioritize: 'popularity' }), near({ upload_date: 'month' })])
  if (hot instanceof Error && month instanceof Error) throw hot
  const anime = categoryId === 'anime'
  const about = anime ? isAnime : aboutTheme(categoryId, q)
  const lists: Video[][] = [toVideos(hot.videos).filter(about), toVideos(month.videos)]
  // Animés : « animé japonais » ramène surtout des vidéos sur le Japon ; de vraies séries complètent la liste.
  if (anime) lists.push(...(await Promise.all(animeQueries(getSettings().lang === 'fr').map((s) => c.search(s, { type: 'video' }).then((r: any) => toVideos(r.videos), () => [] as Video[])))))
  let base = month
  if (new Set(lists.flat().filter(about).map((v) => v.id)).size < 12) {
    const all = await near({})
    lists.push(toVideos(all.videos))
    if (!(all instanceof Error)) base = all
  }
  const seen = new Set<string>()
  const out: Video[] = []
  for (let n = 0; n < 40; n++) for (const l of lists) if (l[n] && !seen.has(l[n].id)) (seen.add(l[n].id), out.push(l[n]))
  if (out.length < 8) out.push(...toVideos(hot.videos).filter((v) => !seen.has(v.id)))
  const yes = out.filter(about)
  return { videos: [...yes, ...out.filter((v) => !yes.includes(v))], next: base instanceof Error ? undefined : remember(base) }
}

/** Le titre ou la chaîne parle-t-il du thème ? */
function aboutTheme(key: string, q: string) {
  const it = INTERESTS.find((i) => i.key === key)
  const terms = [...(it ? termsOf(it) : []), norm(q)].filter(Boolean)
  return (v: Video) => {
    const t = ` ${norm(`${v.title} ${v.channelTitle}`)} `
    return terms.some((w) => t.includes(` ${w} `) || t.includes(` ${w}s `) || t.includes(` #${w.replace(/ /g, '')} `))
  }
}

export async function suggest(q: string) {
  return (await yt()).getSearchSuggestions(q).catch(() => [] as string[])
}

export async function search(q: string, pageToken?: string, filter = '') {
  const f: any = { type: 'video' }
  if (filter === 'short') f.duration = 'under_three_mins'
  if (filter === 'long') f.duration = 'over_twenty_mins'
  if (filter === 'today' || filter === 'week' || filter === 'month') f.upload_date = filter
  if (filter === 'popular') f.prioritize = 'popularity'
  const r = pageToken && continuations.has(pageToken) ? await resume(pageToken) : await (await yt()).search(q, f)
  return { videos: toVideos(r.videos), next: remember(r) }
}

/** Recherche avec filtres YouTube libres (date, durée, tri, qualité, type). */
export async function searchRaw(q: string, filters: any, pageToken?: string) {
  const r: any = pageToken && continuations.has(pageToken) ? await resume(pageToken) : await (await yt()).search(q, filters)
  const videos = toVideos(r.videos).map((v) => (filters.type === 'shorts' ? { ...v, isShort: true } : v))
  return { videos, next: remember(r) }
}

export async function shorts(q: string, pageToken?: string) {
  let r: any = pageToken && continuations.has(pageToken) ? await resume(pageToken) : await (await yt()).search(q, { type: 'shorts' })
  // On ne garde que de vrais formats courts (la recherche peut mêler des vidéos classiques).
  const keep = (list: any) =>
    toVideos(list)
      .filter((v) => v.isShort || (v.durationSec > 0 && v.durationSec <= 180))
      .map((v) => ({ ...v, isShort: true }))
  let videos = keep(r.videos)
  // Thème précis sans assez de Shorts : on cherche aussi les vidéos de moins de 3 minutes.
  if (!pageToken && videos.length < 6) {
    const more: any = await (await yt()).search(q.replace(/\s*shorts$/i, '') + ' #shorts', { type: 'video', duration: 'under_three_mins' } as any).catch(() => null)
    if (more) {
      const seen = new Set(videos.map((v) => v.id))
      videos = [...videos, ...keep(more.videos).filter((v) => !seen.has(v.id))]
      if (!r?.has_continuation) r = more
    }
  }
  return { videos, next: remember(r) }
}

export async function channelShorts(channelId: string) {
  const c: any = await rawChannel(channelId)
  if (!c.has_shorts) return { videos: [] as Video[], next: undefined as string | undefined }
  const tab = await c.getShorts()
  const fallback = { id: channelId, title: c.metadata?.title ?? '' }
  return { videos: toVideos(tab.videos, fallback).map((v) => ({ ...v, isShort: true })), next: remember(tab) }
}

export async function video(id: string): Promise<Video> {
  // /next suffit pour les métadonnées et ne déclenche pas la vérification anti-robot du lecteur.
  const read = async (y: Innertube): Promise<any> => y.actions.execute('/next', { videoId: id, parse: true })
  // Connecté : lu avec le compte, pour savoir si la vidéo est déjà aimée sur YouTube. Refus : lecture sans compte.
  const mine = await (await import('./google')).authedClientOrNull()
  const own: any = mine ? await read(mine).catch(() => null) : null
  const res: any = own?.contents_memo?.get('VideoPrimaryInfo')?.[0] ? own : await read(await yt())
  const memo = res.contents_memo
  const primary: any = memo?.get('VideoPrimaryInfo')?.[0]
  const secondary: any = memo?.get('VideoSecondaryInfo')?.[0]
  if (!primary) throw new Error('Vidéo introuvable ou indisponible')
  const owner = secondary?.owner?.author
  // Le nombre exact, puis le titre du bouton (« 19 M »). La recherche au hasard dans le menu ramenait un code technique de
  // YouTube : 66 427 J'aime sur toutes les vidéos.
  const likeBox = ((primary.menu?.top_level_buttons ?? []) as any[]).find((x) => x?.like_button)
  const likeBtn = likeBox?.like_button?.toggle_button?.default_button
  const likeCount = Number(likeBox?.like_count) || parseCount((/\d[\d\s\u00a0\u202f.,]*\d|\d/.exec(likeBtn?.accessibility_text ?? '')?.[0] ?? '').replace(/[^\d]/g, '')) || parseCount(likeBtn?.title ?? '')
  // Plusieurs champs possibles ; certains valent « 0 » : on garde le plus grand nombre lu.
  const vc = primary.view_count ?? {}
  const viewsCands = [txt(vc.original_view_count), txt(vc.view_count), txt(vc.short_view_count), txt(vc.extra_short_view_count)].filter(Boolean)
  const viewsTxt = viewsCands.sort((x, y) => parseCount(y) - parseCount(x))[0] ?? ''
  const out: Video = {
    id,
    title: txt(primary.title),
    description: txt(secondary?.description),
    channelId: (owner?.id !== 'N/A' && owner?.id) || together(owner),
    channelTitle: owner?.name ?? '',
    publishedAt: parseRelative(txt(primary.published)) || parseRelative(txt(primary.relative_date)),
    thumbnail: thumbFor(id),
    durationSec: 0,
    views: parseCount(viewsTxt),
    likes: likeCount,
    categoryId: '',
    live: /watching|spectateurs?|regardent/i.test(viewsTxt),
  }
  const status: string = res === own ? (primary.menu?.top_level_buttons ?? []).map((b: any) => b?.like_button?.like_status_entity?.like_status).find(Boolean) : ''
  if (status) {
    out.liked = status === 'LIKE'
    const { id: _i, title, channelId, channelTitle, thumbnail, durationSec } = out
    ;(await import('./likes')).likeFromYouTube({ id: _i, title, channelId, channelTitle, thumbnail, durationSec }, out.liked)
  }
  return out
}

const channelCache = new Map<string, any>()
async function rawChannel(id: string) {
  if (!channelCache.has(id)) {
    const p = (await yt()).getChannel(id)
    channelCache.set(id, p)
    p.catch(() => channelCache.delete(id))
  }
  return channelCache.get(id)
}

export async function channel(id: string): Promise<Channel> {
  const c: any = await rawChannel(id)
  const meta = c.metadata ?? {}
  const header = c.header
  const banner = bestThumb(header?.banner?.image ?? header?.content?.banner?.image ?? header?.banner)
  return {
    id,
    title: meta.title ?? '',
    description: meta.description ?? '',
    thumbnail: bestThumb(meta.avatar ?? meta.thumbnail),
    subscribers: parseCount(findString(header, /(subscribers?|abonnés?)$/i)),
    videoCount: parseCount(findString(header, /(videos?|vidéos?)$/i)),
    banner: banner || undefined,
    uploadsPlaylist: 'UU' + id.slice(2),
  }
}

/** Vidéos d'une chaîne (onglet « Vidéos » : les Shorts n'y figurent pas) ou d'une playlist. */
export async function playlistVideos(playlistId: string, _max = 30, pageToken?: string, keepNext = true) {
  if (pageToken && continuations.has(pageToken)) {
    const r = await resume(pageToken)
    return { videos: toVideos(r.videos), next: remember(r) }
  }
  if (playlistId.startsWith('UU')) {
    const channelId = 'UC' + playlistId.slice(2)
    const c: any = await rawChannel(channelId)
    const fallback = { id: channelId, title: c.metadata?.title ?? '' }
    const tab = await c.getVideos()
    return { videos: toVideos(tab.videos, fallback), next: keepNext ? remember(tab) : undefined }
  }
  const p: any = await (await yt()).getPlaylist(playlistId)
  return { videos: toVideos(p.videos), next: remember(p) }
}

/** Playlist YouTube entière (jusqu'à 500 vidéos) avec son titre, pour l'importer. */
export async function playlistFull(playlistId: string, max = 500) {
  // Connecté : les playlists privées et « À regarder plus tard » se lisent avec ton compte.
  const client = (await (await import('./google')).authedClientOrNull()) ?? (await yt())
  // Playlist publique : lisible même si la session du compte est refusée. J'aime et Plus tard : seulement avec le compte.
  const p: any = /^(LL|WL)$/.test(playlistId) ? await (await import('./google')).withAccount((y) => y.getPlaylist(playlistId)) : await client.getPlaylist(playlistId).catch(async () => (await yt()).getPlaylist(playlistId))
  const title: string = txt(p.info?.title) || 'Playlist importée'
  // YouTube ajoute parfois des « vidéos recommandées » sous une petite playlist : elles n'en font pas partie.
  let unread = 0
  const own = (x: any) => {
    const nodes = [...x.videos].filter((v: any) => v.style !== 'PLAYLIST_VIDEO_RENDERER_STYLE_RECOMMENDED_VIDEO')
    // Un Short aimé compte comme une vidéo.
    const list = nodes.flatMap((n: any) => toVideos([n.type === 'LockupView' && n.content_type === 'SHORT' ? Object.create(n, { content_type: { value: 'VIDEO' } }) : n]))
    unread += nodes.length - list.length
    return list
  }
  let videos = own(p)
  let cur = p
  while (cur.has_continuation && videos.length < max) {
    cur = await cur.getContinuation()
    videos = [...videos, ...own(cur)]
  }
  // Deux pages peuvent se recouvrir : chaque vidéo une seule fois.
  return { title, videos: [...new Map(videos.map((v) => [v.id, v])).values()], complete: !cur.has_continuation && !unread }
}

export async function comments(id: string): Promise<Comment[]> {
  try {
    const r: any = await (await yt()).getComments(id)
    return (r.contents ?? [])
      .map((t: any) => t.comment)
      .filter(Boolean)
      .map((c: any) => ({
        id: c.comment_id,
        author: c.author?.name ?? '',
        authorId: /^UC[\w-]{22}$/.test(c.author?.id ?? '') ? c.author.id : '',
        authorAvatar: bestThumb(c.author?.thumbnails),
        text: txt(c.content),
        likes: parseCount(c.like_count ?? ''),
        publishedAt: parseRelative(c.published_time ?? ''),
      }))
  } catch {
    return []
  }
}

// Commentaires par pages, triés, avec réponses.
const threads = new Map<string, any>()
/** Chaque commentaire lu (objet youtubei.js) : sert à y répondre avec son compte. */
const commentObjs = new Map<string, any>()
/** Mémoire bornée : les commentaires lus il y a longtemps sont oubliés. */
const trim = (m: Map<string, any>, max = 1500) => {
  for (const k of m.keys()) {
    if (m.size <= max) break
    m.delete(k)
  }
}
const clearWhy = async () => (await import('./nativeFetch')).clearHttpError()
const withWhy = async (e: unknown) => {
  const n = await import('./nativeFetch')
  throw new Error(n.lastHttpError ? `YouTube a refusé (${n.lastHttpError})` : (e as Error).message)
}
/** Répondre à un commentaire avec son compte (lu avec le client connecté). */
export async function replyTo(commentId: string, text: string) {
  const c = commentObjs.get(commentId)
  if (!c) throw new Error('Commentaire introuvable : recharge les commentaires')
  if (!c.reply_command) throw new Error('Réponse impossible : recharge les commentaires après t’être connecté')
  await clearWhy()
  await c.reply(text).catch(withWhy)
}
/** Aimer / ne plus aimer un commentaire avec son compte. */
export async function likeComment(commentId: string, on: boolean) {
  const c = commentObjs.get(commentId)
  if (!c) throw new Error('Commentaire introuvable : recharge les commentaires')
  if (on === !!c.is_liked) return
  if (on ? !c.like_command : !c.unlike_command) throw new Error('Reconnecte-toi avec « Se connecter avec Google » puis recharge les commentaires')
  await clearWhy()
  await (on ? c.like() : c.unlike()).catch(withWhy)
  c.is_liked = on
}
/** Nombre de J'aime d'un commentaire, quelle que soit la forme renvoyée par YouTube. */
const commentLikes = (c: any) =>
  parseCount(c.like_count ?? '') || parseCount(txt(c.vote_count) ?? '') || parseCount((c.like_count_a11y ?? '').replace(/^\D*/, ''))
const toComment = (c: any, t?: any): Comment => ({
  id: c.comment_id,
  author: c.author?.name ?? '',
  authorId: /^UC[\w-]{22}$/.test(c.author?.id ?? '') ? c.author.id : '',
  authorAvatar: bestThumb(c.author?.thumbnails),
  text: txt(c.content),
  likes: commentLikes(c),
  publishedAt: parseRelative(c.published_time ?? ''),
  replies: parseCount(c.reply_count ?? '') || (t?.has_replies ? 1 : 0),
  pinned: !!c.is_pinned,
  liked: !!c.is_liked,
  hearted: !!c.is_hearted,
  owner: !!c.author_is_channel_owner,
})
export async function commentPage(id: string, sort: 'TOP_COMMENTS' | 'NEWEST_FIRST' = 'TOP_COMMENTS', pageToken?: string) {
  // Connecté : commentaires lus avec ton compte (on peut y répondre, et ton avis compte).
  const client = (await (await import('./google')).authedClientOrNull()) ?? (await yt())
  // Session refusée : les commentaires restent lisibles sans compte.
  const r: any = pageToken && continuations.has(pageToken) ? await resume(pageToken) : await client.getComments(id, sort).catch(async () => (await yt()).getComments(id, sort))
  const list: Comment[] = []
  for (const t of r.contents ?? []) {
    const c = t.comment
    if (!c?.comment_id) continue
    threads.set(c.comment_id, t)
    commentObjs.set(c.comment_id, c)
    list.push(toComment(c, t))
  }
  trim(threads)
  trim(commentObjs)
  return { list, next: remember(r) }
}
/** Adresse de la suite d'une liste de réponses (fin de liste ou bouton « Afficher plus »). */
const repliesNext = (nodes: any[]) => {
  const c = [...(nodes ?? [])].reverse().find((x) => x?.type === 'ContinuationItem')
  return c && (c.button?.endpoint ?? c.endpoint)
}
/**
 * Réponses à un commentaire (première série, puis suite à chaque appel).
 * Lues ici : YouTube range maintenant leur adresse dans `contents`, la bibliothèque ne la cherche que dans `sub_threads`.
 */
export async function commentReplies(commentId: string) {
  const t = threads.get(commentId)
  if (!t) return { list: [] as Comment[], more: false }
  const data = t.comment_replies_data
  const given: any[] = [...(data?.sub_threads ?? []), ...(data?.contents ?? [])]
  let nodes = given
  if (t.__loaded || !given.some((x) => x?.comment_id || x?.comment?.comment_id)) {
    const to = t.__loaded ? t.__next : repliesNext(given)
    if (!to?.payload?.token) return { list: [] as Comment[], more: false }
    const client = (await (await import('./google')).authedClientOrNull()) ?? (await yt())
    const r: any = await client.actions.execute('/next', { continuation: to.payload.token, parse: true })
    nodes = [...(r.on_response_received_endpoints ?? [])].flatMap((x: any) => [...(x?.contents ?? [])])
    // Sans cela, impossible d'aimer une réponse ou d'y répondre.
    nodes.forEach((x) => (x?.comment ?? x)?.setActions?.(client.actions))
  }
  t.__loaded = true
  t.__next = repliesNext(nodes)
  const objs = nodes.map((x: any) => x?.comment ?? x).filter((c: any) => c?.comment_id)
  objs.forEach((c: any) => commentObjs.set(c.comment_id, c))
  return { list: objs.map((c: any): Comment => toComment(c)), more: !!t.__next }
}

/** Fil d'abonnements : dernières vidéos de chaque chaîne, triées par date. */
export async function subscriptionFeed(channels: LocalChannel[]): Promise<Video[]> {
  const results: Video[][] = []
  let i = 0
  let failure: unknown
  const worker = async () => {
    while (i < channels.length) {
      const c = channels[i++]
      try {
        results.push((await playlistVideos('UU' + c.id.slice(2), 8, undefined, false)).videos.slice(0, 8).map((v) => ({ ...v, channelId: c.id, channelTitle: v.channelTitle || c.title })))
      } catch (e) {
        failure = e // chaîne indisponible : on l'ignore
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, channels.length) }, worker))
  // Aucune chaîne n'a répondu (hors connexion) : erreur visible plutôt qu'un fil vide gardé en cache.
  if (!results.length && failure) throw failure
  return results
    .flat()
    .filter((v) => v.publishedAt)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, 150)
}

// ---------- YouTube Music

export interface Track {
  id: string
  title: string
  artist: string
  thumbnail: string
  duration?: string
  artistId?: string
}
export interface MusicShelf {
  title: string
  items: Track[]
}

const toTrack = (n: any): Track | null => {
  const id = n?.id ?? n?.video_id ?? n?.endpoint?.payload?.videoId
  if (!id || String(id).length !== 11) return null
  const thumbs = n.thumbnail?.contents ?? n.thumbnail ?? n.thumbnails ?? []
  return {
    id,
    title: txt(n.title) || String(n.title ?? ''),
    artist:
      (n.artists ?? n.authors ?? []).map((a: any) => a.name).join(', ') || txt(n.subtitle) || n.author?.name || txt(n.flex_columns?.[1]?.title) || '',
    artistId: (n.artists ?? n.authors ?? []).find((a: any) => a.channel_id)?.channel_id ?? n.author?.channel_id,
    thumbnail: bestThumb(Array.isArray(thumbs) ? thumbs : []) || thumbFor(id),
    duration: n.duration?.text,
  }
}

export async function musicHome(): Promise<MusicShelf[]> {
  const feed: any = await (await yt()).music.getHomeFeed()
  return (feed.sections ?? [])
    .map((s: any) => ({ title: txt(s.header?.title) || '', items: (s.contents ?? []).map(toTrack).filter(Boolean) }))
    .filter((s: MusicShelf) => s.items.length)
}

const shelves = (sections: any[] = []): MusicShelf[] =>
  sections.map((s: any) => ({ title: txt(s.header?.title) || txt(s.title) || '', items: (s.contents ?? []).map(toTrack).filter(Boolean) })).filter((s) => s.items.length)

/** Nouveautés, classements, humeurs : beaucoup plus de choix que l'accueil seul. */
export async function musicExplore(): Promise<MusicShelf[]> {
  const e: any = await (await yt()).music.getExplore()
  return shelves(e.sections)
}

export interface ArtistInfo {
  id: string
  name: string
  bio: string
  thumbnail: string
  stats: string[]
  sections: MusicShelf[]
}
export async function musicArtist(id: string): Promise<ArtistInfo> {
  const a: any = await (await yt()).music.getArtist(id)
  const h = a.header ?? {}
  return {
    id,
    name: txt(h.title),
    bio: txt(h.description),
    thumbnail: bestThumb(h.thumbnail?.contents ?? h.thumbnail ?? h.foreground_thumbnail ?? []),
    stats: [txt(h.subscription_button?.subscriber_count), txt(h.monthly_listener_count), findString(h, /(subscribers|monthly|views|listeners|abonnés|auditeurs|vues)/i)].filter(Boolean),
    sections: shelves(a.sections),
  }
}

/** Tous les nœuds d'une réponse portant l'un de ces noms, dans l'ordre d'affichage. */
function pickAll(o: any, names: Set<string>, out: [string, any][] = []): [string, any][] {
  if (!o || typeof o !== 'object') return out
  if (Array.isArray(o)) for (const v of o) pickAll(v, names, out)
  else
    for (const [k, v] of Object.entries(o)) {
      if (names.has(k)) out.push([k, v])
      else pickAll(v, names, out)
    }
  return out
}
const runs = (x: any) => (x?.runs ?? []).map((r: any) => r.text).join('')
const ROWS = new Set(['musicResponsiveListItemRenderer'])
/** Titres d'une page de YouTube Music (album, liste). Les titres grisés, indisponibles, sont passés. */
export function readRows(json: any, artist: { id: string; name: string }, cover = ''): Track[] {
  const out: Track[] = []
  for (const [, n] of pickAll(json, ROWS)) {
    const id = n.playlistItemData?.videoId ?? pickAll(n.overlay, new Set(['watchEndpoint']))[0]?.[1]?.videoId
    const cols = (n.flexColumns ?? []).map((c: any) => c.musicResponsiveListItemFlexColumnRenderer?.text)
    const title = runs(cols[0])
    if (!/^[\w-]{11}$/.test(id ?? '') || !title || n.musicItemRendererDisplayPolicy === 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT') continue
    const who = (cols[1]?.runs ?? []).filter((r: any) => /^UC/.test(r.navigationEndpoint?.browseEndpoint?.browseId ?? ''))
    const thumbs = n.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails ?? []
    out.push({
      id,
      title,
      artist: who.map((r: any) => r.text).join(', ') || runs(cols[1]).split(' • ')[0].replace(/^[\d\s.,]+\s?(M|k|Md|B)?\s?(de )?(lectures|vues|plays|views|écoutes).*$/i, '') || artist.name,
      artistId: who[0]?.navigationEndpoint.browseEndpoint.browseId ?? artist.id,
      thumbnail: thumbs[thumbs.length - 1]?.url || cover || thumbFor(id),
      duration: runs(n.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text) || undefined,
    })
  }
  return out
}
/** Même chanson sortie en single puis sur l'album : un seul exemplaire. Remix, live et autres versions restent. */
const songKey = (t: Track) =>
  t.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[([](feat|ft|avec|with)\.?\s[^)\]]*[)\]]/g, '')
    .replace(/\s(feat|ft)\.?\s.*$/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim() || t.id
export function uniqueSongs(list: Track[]) {
  const seen = new Set<string>()
  return list.filter((t) => {
    const k = songKey(t)
    if (seen.has(k) || seen.has(t.id)) return false
    seen.add(k).add(t.id)
    return true
  })
}
const RELEASES = 200
/** Toutes les chansons d'un artiste : ses titres les plus écoutés, puis chaque album, single et EP. */
export async function artistSongs(id: string, o: { onStep?: (done: number, total: number, found: number) => void; stop?: () => boolean } = {}): Promise<{ name: string; tracks: Track[]; missed: number }> {
  const y = await yt()
  const browse = async (args: object) => {
    const r: any = await y.actions.execute('/browse', { ...args, client: 'YTMUSIC', parse: false })
    return r.data ?? r
  }
  const page = await browse({ browseId: id })
  const head: any = pickAll(page.header, new Set(['musicImmersiveHeaderRenderer', 'musicVisualHeaderRenderer', 'musicHeaderRenderer']))[0]?.[1]
  const artist = { id, name: runs(head?.title) }
  const typeOf = (b: any) => b?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType ?? ''
  const albums = new Set<string>()
  const noteAlbums = (json: any) => {
    for (const [, n] of pickAll(json, new Set(['musicTwoRowItemRenderer']))) {
      const b = n.navigationEndpoint?.browseEndpoint
      if (typeOf(b) === 'MUSIC_PAGE_TYPE_ALBUM' && b.browseId) albums.add(b.browseId)
    }
  }
  let missed = 0
  // Premiers titres : la liste entière est derrière le titre de la rangée.
  const shelf: any = pickAll(page.contents, new Set(['musicShelfRenderer']))[0]?.[1]
  const found: Track[] = []
  const all = shelf?.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint ?? shelf?.bottomEndpoint?.browseEndpoint
  if (all?.browseId) {
    let r = await browse({ browseId: all.browseId, params: all.params }).catch(() => (missed++, null))
    for (let n = 0; r && n < 20 && !o.stop?.(); n++) {
      found.push(...readRows(r, artist))
      const next: any = pickAll(r, new Set(['continuationCommand', 'nextContinuationData']))[0]?.[1]
      const token = next?.token ?? next?.continuation
      r = token ? await browse({ continuation: token }).catch(() => (missed++, null)) : null
    }
  }
  if (!found.length && shelf) found.push(...readRows(shelf, artist))
  // Albums, singles : ceux de la page, puis les pages « Tout afficher ».
  noteAlbums(page.contents)
  const more = new Map<string, any>()
  for (const [, b] of pickAll(page.contents, new Set(['browseEndpoint']))) if (typeOf(b) === 'MUSIC_PAGE_TYPE_ARTIST_DISCOGRAPHY') more.set(b.browseId + b.params, b)
  for (const b of more.values()) {
    let r = await browse({ browseId: b.browseId, params: b.params }).catch(() => (missed++, null))
    for (let n = 0; r && n < 20 && albums.size < RELEASES && !o.stop?.(); n++) {
      noteAlbums(r)
      const next: any = pickAll(r, new Set(['nextContinuationData', 'continuationItemRenderer']))[0]?.[1]
      const token = next?.continuation ?? next?.continuationEndpoint?.continuationCommand?.token
      r = token ? await browse({ continuation: token }).catch(() => (missed++, null)) : null
    }
  }
  const todo = [...albums].slice(0, RELEASES)
  const lists: Track[][] = []
  let i = 0
  let done = 0
  o.onStep?.(0, todo.length, uniqueSongs(found).length)
  const worker = async () => {
    while (i < todo.length && !o.stop?.()) {
      const at = i++
      const get = () => browse({ browseId: todo[at] })
      const r = await get().catch(() => get()).catch(() => (missed++, null))
      if (r) {
        const cover: any = pickAll(r, new Set(['musicResponsiveHeaderRenderer', 'musicDetailHeaderRenderer']))[0]?.[1]
        const thumbs = pickAll(cover?.thumbnail, new Set(['thumbnails']))[0]?.[1] ?? []
        lists[at] = readRows(pickAll(r, new Set(['musicShelfRenderer'])).map((x) => x[1]), artist, thumbs[thumbs.length - 1]?.url)
      }
      o.onStep?.(++done, todo.length, uniqueSongs([...found, ...lists.flat().filter(Boolean)]).length)
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  return { name: artist.name, tracks: uniqueSongs([...found, ...lists.flat().filter(Boolean)]), missed }
}

/** Page d'un #hashtag (vidéos et Shorts qui le portent), avec pages suivantes. */
export async function hashtag(tag: string, pageToken?: string) {
  if (pageToken && continuations.has(pageToken)) {
    const r = await resume(pageToken)
    return { videos: toVideos(r.videos ?? r.contents), next: remember(r) }
  }
  const f: any = await (await yt()).getHashtag(tag.replace(/^#/, ''))
  return { videos: toVideos(f.videos), next: remember(f) }
}

/** Nombre d'abonnés : YouTube l'écrit parfois à la place du nombre de vidéos, avec le « @nom » à la place des abonnés. */
const subsOf = (x: any) => [txt(x.subscriber_count), txt(x.subscribers), txt(x.video_count)].find((t) => /abonn|subscri/i.test(t)) || txt(x.video_count) || ''

/** Autres chaînes d'une chaîne : celles qu'elle met en avant, complétées par des chaînes proches. */
export async function otherChannels(id: string): Promise<{ id: string; title: string; thumbnail: string; subs: string }[]> {
  const c: any = await rawChannel(id)
  const out = new Map<string, { id: string; title: string; thumbnail: string; subs: string }>()
  const add = (list: any[]) => {
    for (const x of list ?? []) {
      const cid = x.id ?? x.author?.id ?? x.channel_id
      if (!/^UC[\w-]{22}$/.test(cid ?? '') || cid === id || out.has(cid)) continue
      out.set(cid, { id: cid, title: x.author?.name ?? txt(x.title), thumbnail: typeof x.thumbnail === 'string' ? x.thumbnail : bestThumb(x.author?.thumbnails ?? x.thumbnails ?? x.thumbnail?.thumbnails ?? x.thumbnail), subs: typeof x.subs === 'string' ? x.subs : subsOf(x) })
    }
  }
  try {
    const home: any = c.has_home ? await c.getHome() : c
    add(home.channels)
  } catch {
    /* onglet d'accueil indisponible */
  }
  if (out.size < 12) {
    const name = c.metadata?.title ?? ''
    const kw = [c.metadata?.keywords ?? []].flat().slice(0, 3).join(' ').slice(0, 80)
    for (const q of [kw, name].filter(Boolean)) {
      if (out.size >= 12) break
      add(await searchChannels(q).catch(() => []))
    }
  }
  return [...out.values()].filter((x) => x.title).slice(0, 24)
}

/** Recherche de chaînes (suggestions d'abonnements). */
export async function searchChannels(q: string) {
  const r: any = await (await yt()).search(q, { type: 'channel' })
  return (r.channels ?? r.results ?? [])
    .map((c: any) => ({ id: c.id ?? c.author?.id, title: c.author?.name ?? txt(c.title), thumbnail: bestThumb(c.author?.thumbnails ?? c.thumbnails), subs: subsOf(c) }))
    .filter((c: any) => /^UC[\w-]{22}$/.test(c.id ?? ''))
}

export async function musicSearch(q: string): Promise<Track[]> {
  const r: any = await (await yt()).music.search(q, { type: 'song' })
  return (r.songs?.contents ?? r.contents?.flatMap((c: any) => c.contents ?? []) ?? []).map(toTrack).filter(Boolean)
}

/** Artistes trouvés (la page d'un artiste donne accès à toutes ses chansons). */
export async function musicArtists(q: string): Promise<{ id: string; name: string; thumbnail: string }[]> {
  const r: any = await (await yt()).music.search(q, { type: 'artist' })
  return (r.artists?.contents ?? r.contents?.flatMap((c: any) => c.contents ?? []) ?? [])
    .map((n: any) => ({ id: String(n?.id ?? ''), name: n?.name || txt(n?.title), thumbnail: bestThumb(n?.thumbnail?.contents ?? n?.thumbnails ?? []) }))
    .filter((x: { id: string; name: string }) => /^UC[\w-]{22}$/.test(x.id) && x.name)
    .slice(0, 3)
}

export async function musicUpNext(id: string): Promise<Track[]> {
  const p: any = await (await yt()).music.getUpNext(id)
  return (p.contents ?? []).map((n: any) => toTrack({ ...n, id: n.video_id, artists: n.artists, thumbnail: n.thumbnail })).filter(Boolean)
}

// ---- Musique d'une vidéo ou d'un Short (section « Musique » de YouTube, son des Shorts)
export interface SongHint {
  title: string
  artist: string
  album?: string
  videoId?: string
  source: string
}
const rText = (t: any): string => (t == null ? '' : typeof t === 'string' ? t : t.simpleText ?? t.content ?? (Array.isArray(t.runs) ? t.runs.map((r: any) => r.text).join('') : ''))
function walk(o: any, fn: (k: string, v: any, parent: any) => void, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 60) return
  for (const [k, v] of Object.entries(o)) {
    fn(k, v, o)
    if (v && typeof v === 'object') walk(v, fn, depth + 1)
  }
}
const SONG = /^(song|titre|chanson|canción|cancion|música|musica|lied|brano|track)$/i
const ARTIST = /^(artist|artiste|artista|künstler|kunstler|interprète|interprete)s?$/i
const ALBUM = /^(album|álbum)$/i

export async function videoMusic(id: string, isShort = false): Promise<SongHint[]> {
  const y = await yt()
  const out: SongHint[] = []
  const add = (h: SongHint) => {
    if (!h.title) return
    const k = (h.title + '|' + h.artist).toLowerCase()
    if (!out.some((x) => (x.title + '|' + x.artist).toLowerCase() === k)) out.push(h)
  }
  const scan = (json: any, source: string) => {
    walk(json, (k, v) => {
      // Section « Musique » : une fiche par titre (Titre / Artiste / Album + clip).
      if (k === 'carouselLockupRenderer') {
        const h: SongHint = { title: '', artist: '', source }
        for (const row of v.infoRows ?? []) {
          const r = row.infoRowRenderer ?? {}
          const label = rText(r.title).trim()
          const val = rText(r.defaultMetadata) || rText(r.expandedMetadata)
          if (SONG.test(label)) h.title = val
          else if (ARTIST.test(label)) h.artist = val
          else if (ALBUM.test(label)) h.album = val
        }
        walk(v.videoLockup, (kk, vv) => kk === 'videoId' && typeof vv === 'string' && !h.videoId && (h.videoId = vv))
        if (!h.title) h.title = rText(v.videoLockup?.compactVideoRenderer?.title)
        add(h)
      }
      // Shorts : le son utilisé (« ♪ Titre · Artiste », « son original - … »).
      if (/sound|music|audio/i.test(k) && v && typeof v === 'object') {
        const s = rText(v.title ?? v.soundTitle ?? v.text ?? v)
        if (s && s.length < 140 && !/^(son original|original sound|sonido original|suono originale)/i.test(s)) {
          const [t, a] = s.replace(/^[♪♫🎵🎶\s]+/, '').split(/\s[·•-]\s/)
          add({ title: t.trim(), artist: (a ?? '').trim(), source })
        }
      }
      if (typeof v === 'string' && /^[♪♫🎵🎶]\s*\S/.test(v) && v.length < 140) {
        const [t, a] = v.replace(/^[♪♫🎵🎶\s]+/, '').split(/\s[·•-]\s/)
        add({ title: t.trim(), artist: (a ?? '').trim(), source })
      }
    })
  }
  try {
    const res: any = await y.actions.execute('/next', { videoId: id, parse: false })
    scan(res.data ?? res, 'YouTube')
  } catch {
    /* section indisponible */
  }
  if (isShort)
    try {
      const res: any = await y.actions.execute('/reel/reel_item_watch', { playerRequest: { videoId: id }, params: 'CAUwAg%3D%3D', parse: false })
      scan(res.data ?? res, 'Son du Short')
    } catch {
      /* pas d'infos de son */
    }
  return out.slice(0, 8)
}

/** Vidéos du compte connecté : recommandations de YouTube, historique, nouveautés des abonnements. */
export async function accountVideos(kind: 'home' | 'history' | 'subs', pageToken?: string) {
  const r: any = pageToken && continuations.has(pageToken) ? await resume(pageToken) : await (await import('./google')).accountPage(kind)
  return { videos: toVideos(r.videos ?? r.contents?.contents), next: remember(r) }
}
