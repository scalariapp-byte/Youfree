// Sujets exclus : un thème (parmi les centres d'intérêt) ou un mot libre.
// Rangés avec les chaînes masquées (id « topic:… ») : même rafraîchissement, même sauvegarde.
// Une chaîne dont au moins 2 vidéos tombent dans un sujet exclu est masquée entièrement :
// c'est « toutes les chaînes du même type ».
import { INTERESTS, type Interest } from './interests'
import { getBlocked, getSettings, toggleBlock, type LocalChannel } from './storage'
import { isAI } from './quality'
import { onlyLang, themeQuery } from './i18n'

export const TOPIC = 'topic:'
export const isTopic = (c: LocalChannel) => c.id.startsWith(TOPIC)

export const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    // Toutes les écritures : un mot arabe exclu devenait vide, donc sans effet.
    .replace(/[^\p{L}\p{N}#+]+/gu, ' ')
    .trim()

// Mots trop généraux dans les mots-clés des thèmes : ils ne servent pas à reconnaître un sujet.
const GENERIC = new Set(
  'resume highlights clip officiel official music video videos live tuto tutorial tutoriel recette recipe recipes vlog voyage travel actualite news film movie movies jeu jeux game games chanson songs song cours lessons lesson conseils tips explique explained expliquee documentaire documentary partie match concert complet full set mix the and de la le les des du et en pour a of to for with seance session music musique facile rapide simple incroyable comment pourquoi meilleur meilleure vraiment toujours nouveau nouvelle premier premiere voici apres avant jamais encore notre votre their about after before never every first which where'.split(
    ' ',
  ),
)
const core = (s: string) =>
  norm(s)
    .split(' ')
    .filter((w) => w.length > 1 && !GENERIC.has(w))
    .join(' ')

/** Expressions qui reconnaissent un thème dans un titre. */
export function termsOf(it: Interest): string[] {
  const t = new Set<string>()
  for (const s of [it.label, it.fr, it.en]) {
    const c = core(s)
    if (c.length >= 3) t.add(c)
  }
  // « Football » : le mot seul suffit ; « Football américain » garde l'expression entière.
  if (!t.size) t.add(norm(it.label))
  return [...t]
}

const single = (w: string) => w.replace(/[sx]$/, '')
/** Le titre ou la chaîne parle-t-il du thème ? Plus large que `termsOf` : « Vin & œnologie » reconnaît « vin ». */
export function aboutTheme(key: string) {
  const it = INTERESTS.find((i) => i.key === key)
  const q = themeQuery(getSettings().lang, key)
  const parts = (it?.label ?? '').split(/&|,|\/| et /).map(core).filter((w) => w.length >= 3)
  const terms = [...new Set([...(it ? termsOf(it) : []), ...parts, norm(q)])].filter(Boolean)
  const words = core(q).split(' ').filter(Boolean).map(single)
  return (v: { title: string; channelTitle?: string }) => {
    const t = ` ${norm(`${v.title} ${v.channelTitle ?? ''}`)} `
    if (terms.some((w) => t.includes(` ${w} `) || t.includes(` ${w}s `) || t.includes(` #${w.replace(/ /g, '')} `))) return true
    // Tous les mots de la recherche, dans n'importe quel ordre, au singulier ou au pluriel.
    return words.length > 1 && words.every((w) => t.includes(` ${w}`))
  }
}
export const isMusicTheme = (key?: string) => INTERESTS.find((i) => i.key === key)?.group === 'Musique'
/** Vidéos d'un thème dans la langue choisie. Musique : une samba est chantée en portugais, les titres étrangers complètent donc la liste. */
export function inMyLang<T extends { title: string; channelTitle?: string }>(list: T[], lang: string, key?: string): T[] {
  if (!key || !isMusicTheme(key)) return onlyLang(list, lang)
  const mine = onlyLang(list, lang, 12)
  if (mine.length >= 12) return mine
  const about = aboutTheme(key)
  return [...mine, ...list.filter((v) => !mine.includes(v) && about(v))].slice(0, Math.max(24, mine.length))
}

/** Artistes exclus (id « topic:a:… ») : leurs titres et vidéos sont masqués, jamais les chaînes qui les citent. */
const ARTIST = TOPIC + 'a:'
// Autres orthographes courantes d'un même nom.
const SPELLINGS: Record<string, string[]> = { 'mariah carey': ['mariah carey', 'maria carey', 'mariah carrey', 'maria carrey'] }
/** « Jul » veut aussi dire juillet (« 4 Jul », « Jul 2026 ») et Noël en scandinave (« God Jul ») : ces cas sont gardés. */
const PATTERNS: Record<string, string> = {
  jul: '(?<!(?:^| )(?:\\d+(?:st|nd|rd|th)?|god|glad|gledelig|glaedelig|en|til|till|var|min|i|om|the|jan|jun|may|aug) )#?jul(?:officiel|vevo)?(?! (?:(?:19|20)\\d\\d|\\d{1,2}(?! organise)|i|aug|musik|musikk|sange|sanger|kalender)( |$))',
}
/** « mariah carey » reconnaît aussi « #mariahcarey » et « MariahCareyVEVO ». */
const loose = (t: string) => `#?${t.split(' ').map(esc).join(' ?')}(?:vevo)?`

function termsFor(c: LocalChannel): string[] {
  const key = c.id.slice(TOPIC.length)
  const it = INTERESTS.find((i) => i.key === key)
  return it ? termsOf(it) : [norm(c.title)].filter(Boolean)
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
let cacheKey = ''
let cacheRe: RegExp | null = null
/** Expression régulière de tous les sujets exclus (recalculée seulement si la liste change). */
export function topicRegex(): RegExp | null {
  const topics = getBlocked().filter((c) => isTopic(c) && !c.id.startsWith(ARTIST))
  const k = topics.map((t) => t.id).join('|')
  if (k !== cacheKey) {
    cacheKey = k
    const terms = topics.flatMap(termsFor).filter(Boolean)
    cacheRe = terms.length ? new RegExp(`(^| )(${terms.map(esc).join('|')})( |$)`) : null
  }
  return cacheRe
}

/** Sujets, artistes et chaînes exclus, pour les pages des réseaux. */
export function excludedSources() {
  const topic = topicRegex()?.source ?? ''
  namesArtist('')
  return { topic, artist: artistRe?.source ?? '', names: getBlocked().filter((c) => !isTopic(c) && c.title).map((c) => norm(c.title)) }
}

let artistKey = ''
let artistRe: RegExp | null = null
/** Vrai si l'un des textes (titre, chaîne, artiste) nomme un artiste exclu. */
export function namesArtist(...texts: string[]): boolean {
  const ids = getBlocked().filter((c) => c.id.startsWith(ARTIST)).map((c) => c.id)
  const k = ids.join('|')
  if (k !== artistKey) {
    artistKey = k
    const terms = ids.map((i) => i.slice(ARTIST.length)).filter(Boolean).flatMap((n) => PATTERNS[n] ?? (SPELLINGS[n] ?? [n]).map(loose))
    artistRe = terms.length ? new RegExp(`(?:^| )(?:${terms.join('|')})(?= |$)`) : null
  }
  const re = artistRe
  return !!re && texts.some((t) => re.test(norm(t)))
}

/** Musique : retire les titres des artistes, sujets et chaînes exclus. */
export function filterTracks<T extends { title: string; artist: string; artistId?: string }>(tracks: T[]): T[] {
  const chans = getBlocked().filter((c) => !isTopic(c))
  const re = topicRegex()
  const { hideAI } = getSettings()
  return tracks.filter((t) => {
    if (hideAI && isAI({ title: t.title, channelTitle: t.artist, description: '' })) return false
    const text = `${t.title} ${t.artist}`
    return !chans.some((c) => (!!c.id && c.id === t.artistId) || (!!c.title && c.title === t.artist)) && !re?.test(` ${norm(text)} `) && !namesArtist(t.title, t.artist)
  })
}

const SEEDED = 'youfree:seed1'
/** Liste noire de départ, ajoutée une seule fois : elle se retire dans Réglages → Filtres et langue. */
export function seedBlacklist() {
  try {
    if (localStorage.getItem(SEEDED)) return
    for (const title of ['Mariah Carey', 'Jul', 'Aya Nakamura']) {
      const id = ARTIST + norm(title)
      if (!isExcluded(id)) toggleBlock({ id, title, thumbnail: '' })
    }
    localStorage.setItem(SEEDED, '1')
  } catch {
    /* stockage indisponible */
  }
}

// Chaînes rencontrées dans un sujet exclu (compteur persistant).
const HITS = 'youfree:topicHits'
let hits: Record<string, string[]> = (() => {
  try {
    return JSON.parse(localStorage.getItem(HITS) || '{}') ?? {}
  } catch {
    return {}
  }
})()
let saveT: number | undefined
export function noteHit(channelId: string, videoId: string) {
  if (!channelId) return
  const l = Array.isArray(hits[channelId]) ? hits[channelId] : []
  if (l.includes(videoId)) return
  hits[channelId] = [...l, videoId].slice(-5)
  clearTimeout(saveT)
  saveT = window.setTimeout(() => {
    try {
      localStorage.setItem(HITS, JSON.stringify(hits))
    } catch {
      /* ignore */
    }
  }, 1500)
}
export const channelOfTopic = (channelId: string) => !!channelId && (hits[channelId]?.length ?? 0) >= 2
export function resetTopicHits() {
  hits = {}
  localStorage.removeItem(HITS)
}

/** Thèmes reconnus dans une vidéo (pour « Ne plus voir ce type de vidéos »). */
export function detectTopics(text: string, max = 8): Interest[] {
  const t = ` ${norm(text)} `
  return INTERESTS.map((it) => ({ it, n: termsOf(it).filter((w) => t.includes(` ${w} `)).reduce((a, w) => a + w.length, 0) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((x) => x.it)
}

/** Mots marquants d'un titre, proposés comme sujets à exclure. */
export function titleWords(title: string, max = 6): string[] {
  const seen = new Set<string>()
  return title
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 5 && !GENERIC.has(norm(w)) && !seen.has(norm(w)) && seen.add(norm(w)))
    .slice(0, max)
}

export const topicId = (keyOrWord: string, isKey: boolean) => TOPIC + (isKey ? keyOrWord : 'w:' + norm(keyOrWord))
export const isExcluded = (id: string) => getBlocked().some((c) => c.id === id)
export function excludeTopic(label: string, keyOrWord: string, isKey: boolean) {
  const id = topicId(keyOrWord, isKey)
  if (!isExcluded(id)) toggleBlock({ id, title: label, thumbnail: '' })
}
