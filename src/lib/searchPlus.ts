import { MATURE } from './quality'
// Recherche avancée : filtres YouTube (date, durée, tri, qualité) + filtres faits par l'appli
// (vues minimum, langue, public, déjà vus), et résultats sans fin : quand YouTube n'a plus de page,
// on enchaîne avec l'autre tri puis avec les recherches associées (suggestions).
import type { Video } from './youtube'
import { isAired, type Aired } from './aired'

export interface SearchOpts {
  kind: 'videos' | 'shorts' | 'all'
  date: 'all' | 'today' | 'week' | 'month' | 'year'
  duration: 'all' | 'under_three_mins' | 'three_to_twenty_mins' | 'over_twenty_mins'
  /** « az » : seulement dans une catégorie (films, séries, animés…). */
  sort: 'relevance' | 'popularity' | 'recent' | 'az'
  features: ('hd' | '4k' | 'subtitles' | 'live' | 'hdr' | 'creative_commons')[]
  minViews: number
  audience: 'all' | 'adult' | 'family'
  myLang: boolean
  hideSeen: boolean
  /** Seulement les vidéos qui contiennent toute la recherche. */
  exact: boolean
  /** Seulement les films, séries, dessins animés ou animés entiers (voir aired.ts). */
  aired: '' | Aired
  /** Thème dans cette catégorie (voir genres.ts), vide = tous. */
  genre: string
  /** Séries et animés : version française ou sous-titrée, vide = toutes. */
  voice: '' | 'vf' | 'vost'
  /** Séries et animés : nombre d'épisodes trouvés, vide = peu importe. */
  episodes: '' | '1-5' | '6-12' | '13-25' | '26'
}
export const DEFAULT_OPTS: SearchOpts = {
  kind: 'videos',
  date: 'all',
  duration: 'all',
  sort: 'relevance',
  features: [],
  minViews: 0,
  audience: 'all',
  myLang: false,
  hideSeen: false,
  exact: false,
  aired: '',
  genre: '',
  voice: '',
  episodes: '',
}
export const SHORTS_OPTS: SearchOpts = { ...DEFAULT_OPTS, kind: 'shorts' }

/** Nombre de filtres actifs (badge du bouton Filtres). */
export const activeCount = (o: SearchOpts, base: SearchOpts) =>
  (['date', 'duration', 'sort', 'minViews', 'audience', 'myLang', 'hideSeen', 'exact', 'aired', 'genre', 'voice', 'episodes'] as const).filter((k) => o[k] !== base[k]).length + o.features.length + (o.kind !== base.kind ? 1 : 0)

// Contenus pour enfants (exclus avec « Adultes ») / contenus pour adultes (exclus avec « Famille »).
// (\b ne marche pas à côté d'une lettre accentuée : « bébé » n'était pas reconnu.)
const KIDS = /(?<![\p{L}\d])(comptines?|enfants?|kids?|children|nursery|cartoons?|dessins? anim[ée]s?|b[ée]b[ée]s?|baby|maternelle|cocomelon|peppa|paw patrol|pat['’]? ?patrouille|t['’]?choupi|trotro|masha|lullaby|berceuse|toddler|preschool|jouets?|toys?|surprise eggs?|[œo]ufs? surprise)(?![\p{L}\d])/iu

export function localFilter(list: Video[], o: SearchOpts, ctx: { seen: Set<string>; mine: (v: Video) => boolean; exact?: (v: Video) => boolean }) {
  return list.filter((v) => {
    const text = `${v.title} ${v.channelTitle}`
    if (o.kind === 'shorts' && !(v.isShort || (v.durationSec > 0 && v.durationSec <= 180))) return false
    if (o.kind === 'videos' && (v.isShort || (v.durationSec > 0 && v.durationSec <= 60) || /#shorts?\b/i.test(v.title))) return false
    if (o.aired && !isAired(v, o.aired)) return false
    if (o.minViews && v.views && v.views < o.minViews) return false
    if (o.minViews && !v.views && o.minViews >= 10000) return false
    if (o.audience === 'adult' && KIDS.test(text)) return false
    if (o.audience === 'family' && MATURE.test(text)) return false
    if (o.exact && ctx.exact && !ctx.exact(v)) return false
    if (o.hideSeen && ctx.seen.has(v.id)) return false
    if (o.myLang && !ctx.mine(v)) return false
    return true
  })
}

/** Filtres envoyés à YouTube pour une variante donnée (0 = celle choisie, 1 = tri inverse). */
export function ytFilters(o: SearchOpts, variant: number) {
  const f: Record<string, unknown> = { type: o.kind === 'shorts' ? 'shorts' : 'video' }
  if (o.date !== 'all') f.upload_date = o.date
  else if (o.sort === 'recent') f.upload_date = variant ? 'month' : 'week'
  if (o.duration !== 'all' && o.kind !== 'shorts') f.duration = o.duration
  const pop = o.sort === 'popularity'
  f.prioritize = (variant % 2 ? !pop : pop) ? 'popularity' : 'relevance'
  if (o.features.length) f.features = o.features
  return f
}
