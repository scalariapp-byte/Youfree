// Regroupe les épisodes d'une même série : nom, saison et numéro lus dans le titre.
import { plain, SAME } from './aired'
import type { Video } from './youtube'

type V = Pick<Video, 'title' | 'channelId' | 'channelTitle'>
/** Chaînes d'une seule série : le titre n'en donne pas toujours le nom. */
const CHANNEL: Record<string, string> = {
  'UCXzt21wguxoJGo7TFBXNRgw': 'Kaamelott',
  'UCYS9w8hrXKvq9iSeAhSjDDA': 'Un gars une fille',
  'UCye2vnvzJ0451SldydbNtIw': 'Soda',
  'UCWQ2PIaUUzmXG8VWwdKCHwA': 'Olive et Tom',
  'UC0Wy5l5KuDCd7j4s27POrKw': 'Les mystérieuses cités d’or',
  'UCwEC7GXV2G0S7KYXSK1WjXw': 'Pokémon',
  'UC8wrbl5viYtQmRUgdFdf4ew': 'Pokémon',
}
/** « Titre de l'épisode | Nom de la série | acteurs » : ici le nom vient en second. */
const SECOND = /\|\s*(deux flics sur les docks|les enquêtes du commissaire laviolette|central nuit)\s*\|/i
/** Le titre de l'épisode est collé au nom, ou le nom s'écrit de plusieurs façons. */
const START: [RegExp, string][] = [
  [/^nicolas le floch/, 'Nicolas Le Floch'],
  [/^madame la proviseur/, 'Madame la proviseur'],
  [/^commissaire moulin/, 'Commissaire Moulin'],
  [/^terre violente/, 'Terre violente'],
  [/^robocop/, 'RoboCop'],
  [/^b r i /, 'B.R.I'],
  [/^scorpion tous/, 'Scorpion'],
  [/^abismo de pas+ion/, 'Abismo de Pasión'],
  [/^obatanga/, 'Ôbatanga'],
  [/^(full movie |film complet )?fairy tail/, 'Fairy Tail'],
  [/^tougen anki/, 'Tougen Anki'],
  [/^bakugan battle planete?/, 'Bakugan Battle Planet'],
  [/^bakugan (la deferlante|mechtanium)/, 'Bakugan : La Déferlante de Mechtanium'],
  [/^(remi sans famille|nobody s boy remi)/, 'Rémi sans famille'],
  [/^(les )?(moomins?|moumines?)(?! official)/, 'Les Moomins'],
  [/^terra ?formars(?! revenge)/, 'Terraformars'],
  [/^re zero/, 'Re:Zero'],
  [/^(fena )?pirate princess/, 'Fena: Pirate Princess'],
]
const SEASON = /(?<!\p{L})(?:saison|season|livre|s)\s*\.?\s*0*(\d{1,2}|[ivx]{1,4})(?!\p{L}|\d)|(?<!\p{L})s0*(\d{1,2})(?=\s*[ée]p?\s*\d)/iu
const EPISODE = /(?<!\p{L})(?:s\d+\s*)?(?:[ée]pisodes?(?: complet)?|[ée]p|e|tome|ride)\s*\.?\s*#?\s*0*(\d+)/iu
/** Là où le nom de la série s'arrête. */
const MARK = /(?<!\p{L})(?:s\d+\s*(?:[ée]p?\s*\d+|(?=\s*[-–|]))|(?:saison|season|livre)\s*\d*|(?:premier |1er )?[ée]pisodes?(?!\p{L})|[ée]p\s*\.?\s*#?\d+|int[ée]grale|compilation|marathon|ride\s*\d+|full (?:episodes?|movie|anime)|film complet)/iu
const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 }

const num = (m: RegExpMatchArray | null) => {
  const x = (m?.[1] ?? m?.[2] ?? '').toLowerCase()
  return x ? (ROMAN[x] ?? (Number(x) || 0)) : 0
}
export const seasonOf = (v: V) => num(v.title.match(SEASON))
/** « Rémi sans famille - 3. Le voyage commence » */
const DASH = /\s[-–]\s*0*(\d{1,3})\.\s/
export const episodeOf = (v: V) => num(v.title.match(EPISODE)) || num(v.title.match(DASH)) || (/premier [ée]pisode/i.test(v.title) ? 1 : 0)

const tidy = (s: string) =>
  s
    .replace(/\([^)]*\)|\[[^\]]*\]|【[^】]*】/g, ' ')
    .replace(/[^\p{L}\p{N}\s'’!?.,:&+/-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–:,.|]+|[\s\-–:,.|]+$/g, '')

/** Nom de la série. Titre sans indice : le nom avant le premier trait. */
export function showOf(v: V): string {
  const fixed = CHANNEL[v.channelId]
  if (fixed) return fixed
  const second = v.title.match(SECOND)?.[1]
  if (second) return second
  const start = plain(v.title)
  const known = START.find(([re]) => re.test(start))?.[1]
  if (known) return known
  const t = v.title.normalize('NFC').replace(/^\s*(?:\[[^\]]*\]|【[^】]*】)\s*/, '')
  const quoted = t.match(/^(?:(?:full anime|anime complet|full movie|film complet)\s*\|\s*)?[“«"]\s*([^”»"]{2,60}?)\s*[”»"]/i)?.[1]
  const s = quoted ?? t.replace(/^\s*(?:(?:full anime|anime complet|full movie|film complet)\s*\|\s*|s[ée]rie\s*[-–:]\s*)/i, '')
  const at = quoted ? -1 : s.search(MARK)
  const head = at > 0 ? s.slice(0, at) : s
  // « Hana - Kimi Épisode 1 » : le trait fait partie du nom. « SOS 18 - Psychodrame | S1E6 » : le nom est avant le trait.
  const touching = at > 0 && !/[-–|:⎪・,(]\s*$/.test(head)
  const first = head.split(/\s*[|⎪・]\s*/).find((x) => tidy(x)) ?? head
  const name = tidy(touching && !/[|⎪]/.test(head) ? first : (first.split(/\s+[-–]\s+/).find((x) => tidy(x)) ?? first)) || tidy(v.title) || v.channelTitle
  // Même série, deux noms : un seul groupe, sous le nom français.
  const p = plain(name)
  const same = SAME.find((l) => l.some((n) => p.includes(n)))?.[0]
  if (same) return nice(same === 'attaque des titans' ? "l'attaque des titans" : same === 'carnets de l apothicaire' ? "les carnets de l'apothicaire" : same)
  return name === name.toUpperCase() && name.length > 5 ? nice(name.toLowerCase()) : name
}
const nice = (s: string) => s.replace(/(^|\s)(\p{L})/gu, (m, a, c, i) => (i === 0 || !/^(de|des|du|et|la|le|les|en|à|un|une)(?!\p{L})/u.test(s.slice(i + a.length)) ? a + c.toUpperCase() : m))
/** Chaînes qui publient aussi en version originale, ou sans le dire : le titre seul fait foi. */
const UNSURE = /crunchyroll|animation digital|anime manga official|it's anime|tms|hidive|marodi|yu-gi-oh/i
export type Voice = 'vf' | 'vost'
/** Versions annoncées par le titre (les deux si on peut choisir). Sans indice, une chaîne française diffuse en français. */
export function voices(v: V): Voice[] {
  const t = v.title.replace(/sous[- ]?titr\p{L}*(?: en)? fran\p{L}*/giu, 'vostfr')
  const vf = /(?<!\p{L})(?:vf|french dub|version fran\p{L}*|en fran[cç]\p{L}*|doubl\p{L}* (?:en )?fran\p{L}*)(?!\p{L})/iu.test(t)
  const vost = /vost|sous[- ]?titr/i.test(t)
  if (vf || vost) return [...(vf ? ['vf' as const] : []), ...(vost ? ['vost' as const] : [])]
  return UNSURE.test(v.channelTitle ?? '') || /english|anglais/i.test(t) ? [] : ['vf']
}
export const VOICES: [Voice, string][] = [['vf', 'VF'], ['vost', 'VOSTFR']]
/** Versions à proposer : seulement si le choix change quelque chose. */
export const voiceChoices = (l: V[]) => VOICES.filter(([k]) => l.some((v) => voices(v).includes(k)) && l.some((v) => !voices(v).includes(k)))
export const showKey = (name: string) => plain(name).replace(/^(le|la|les|l|the) /, '')

export interface Show {
  key: string
  name: string
  videos: Video[]
}
/** Une entrée par série, dans l'ordre d'arrivée ; épisodes rangés par saison puis numéro. */
export function groupShows(list: Video[]): Show[] {
  const by = new Map<string, Show>()
  for (const v of list) {
    const name = showOf(v)
    const key = showKey(name) || v.id
    const s = by.get(key)
    if (!s) by.set(key, { key, name, videos: [v] })
    else if (!s.videos.some((x) => x.id === v.id)) s.videos.push(v)
  }
  for (const s of by.values()) s.videos = inOrder(s.videos)
  return [...by.values()]
}
/** Même épisode en plusieurs versions : français, puis sous-titré, puis anglais. */
const version = (v: V) => (/\bvf\b|french dub|version fran[çc]aise|doubl[ée]\w* en fran/i.test(v.title) ? 0 : /english|anglais/i.test(v.title) ? 2 : 1)
/** Tri d'une catégorie : une série vaut son épisode le plus vu ou le plus récent. */
export type Order = 'relevance' | 'popularity' | 'recent' | 'az'
export const topViews = (l: Video[]) => Math.max(0, ...l.map((v) => v.views || 0))
export const newest = (l: Video[]) => l.reduce((m, v) => (v.publishedAt > m ? v.publishedAt : m), '')
export function sortShows(l: Show[], order: Order): Show[] {
  if (order === 'relevance') return l
  const abc = (a: Show, b: Show) => plain(a.name).localeCompare(plain(b.name), 'fr', { numeric: true })
  return [...l].sort((a, b) => (order === 'popularity' ? topViews(b.videos) - topViews(a.videos) : order === 'recent' ? newest(b.videos).localeCompare(newest(a.videos)) : 0) || abc(a, b))
}
/** Films et dessins animés : chaque vidéo compte pour elle-même. */
export const sortVideos = (l: Video[], order: Order) =>
  order === 'relevance' ? l : sortShows(l.map((v) => ({ key: v.id, name: order === 'az' ? showOf(v) : '', videos: [v] })), order).map((s) => s.videos[0])
/** Place d'un épisode dans la série (0 : sans numéro). Pas de saison dans le titre : la première. */
export const slotOf = (v: V) => (episodeOf(v) ? (seasonOf(v) || 1) * 1e4 + episodeOf(v) : 0)
/** « Épisodes 25-26 », « Ep.1~12 » : la vidéo va jusqu'au dernier. */
const endOf = (v: V) => {
  const m = v.title.match(/(?<!\p{L})(?:[ée]pisodes?|[ée]p)\s*\.?\s*(\d+)\s*(?:-|–|~|&|et|à|\/)\s*(\d+)/iu)
  const more = m ? Number(m[2]) - Number(m[1]) : 0
  return slotOf(v) + (more > 0 && more < 100 ? more : 0)
}
/** Épisode d'après, dans la même version si possible. */
export function nextEpisode<T extends Video>(list: T[], cur: V & { id: string }): T | undefined {
  const l = inOrder(list) as T[]
  const here = endOf(cur)
  if (!here) return l[l.findIndex((v) => v.id === cur.id) + 1 || l.length]
  const at = Math.min(...l.map(slotOf).filter((s) => s > here))
  const same = l.filter((v) => slotOf(v) === at)
  const mine = voices(cur)
  return same.find((v) => voices(v).some((x) => mine.includes(x))) ?? same[0]
}
/** Vrai si c'est bien la suite directe (rien ne manque entre les deux). */
export const follows = (a: V, b: V) => {
  const [x, y] = [endOf(a), slotOf(b)]
  return !x || !y || y === x + 1 || (Math.floor(y / 1e4) === Math.floor(x / 1e4) + 1 && y % 1e4 === 1)
}
/** Un seul fichier par épisode (une version), dans l'ordre. */
export function onePerEpisode<T extends Video>(list: T[]): T[] {
  // Un marathon « 1 à 3 » couvre déjà les épisodes 2 et 3.
  let covered = 0
  return (inOrder(list) as T[]).filter((v) => !slotOf(v) || (slotOf(v) > covered && (covered = endOf(v))))
}
/** « S2 · Ép. 4 », « Épisode 4 », ou rien. */
export const epLabel = (v: V) => (episodeOf(v) ? (seasonOf(v) > 1 ? `S${seasonOf(v)} · Ép. ${episodeOf(v)}` : `Épisode ${episodeOf(v)}`) : '')
export const inOrder = (l: Video[]) =>
  [...l].sort((a, b) => (seasonOf(a) || 1) - (seasonOf(b) || 1) || (episodeOf(a) || 1e6) - (episodeOf(b) || 1e6) || version(a) - version(b) || a.title.localeCompare(b.title, 'fr', { numeric: true }))
