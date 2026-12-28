// Animés diffusés en entier sur YouTube par leurs ayants droit : chaînes officielles seulement, jamais les copies.
import type { Video } from './youtube'
import { SERIES } from './anime'

const OFFICIAL = new Set([
  'UCf2L21tpe1P-Y4QjOXkCIvQ', // Crunchyroll FR
  'UCgFqe8pUOGi0Q0-FwSFVcDg', // Crunchyroll Extras FR
  'UC6pGDc4bFGD1_36IKv3FnYg', // Crunchyroll
  'UCguBmD8D2uN6Sn6Ch-cVk_g', // ADN - Animation Digital Network
  'UCsOtSH0C-hdkaFFDKAxb-jw', // Anime Manga Official
  'UCWQ2PIaUUzmXG8VWwdKCHwA', // Olive et Tom | Officiel
  'UCwEC7GXV2G0S7KYXSK1WjXw', // La chaîne officielle Pokémon en français
  'UC8wrbl5viYtQmRUgdFdf4ew', // Pokémon TV
  'UCP-PhaZQo-LRd2IPYscwHfw', // BEYBLADE Français - Chaîne Officielle
  'UCsj_CYajUSQ2ca8bYCMan9g', // It's Anime powered by REMOW
  'UCzGf0DdUJVrsbcWL3e_tK1Q', // Anime! on TMS Official Channel
  'UCeFzTMpr7ik6oU5MT_YAYzg', // HIDIVE
])
/** Vidéo publiée par deux chaînes ensemble : YouTube ne donne alors que les noms. */
const TOGETHER = /^(Anime Manga Official|Crunchyroll(?: FR)?) (?:et|and) /

/** Épisode ou film entier (15 min et plus) : bandes-annonces, extraits, directs et émissions sont retirés. */
const TALK = /\b(podcast|watch party|interview|r[ée]action|react|unboxing|gameplay|top \d+|best of|compilation|r[ée]cap|trailer|bande.annonce|making.of|panel|awards|classement|quiz)\b/i
export const isAired = (v: Pick<Video, 'title' | 'channelId' | 'channelTitle' | 'durationSec'>) =>
  v.durationSec >= 900 && (OFFICIAL.has(v.channelId) || (!v.channelId && TOGETHER.test(v.channelTitle ?? ''))) && !TALK.test(v.title)

const FR = ['Crunchyroll FR épisode 1 VF', 'ADN Animation Digital Network épisode VF', 'Anime Manga Official Full Anime French Dub', 'Crunchyroll épisode 1 VOSTFR']
const FR_MORE = ['Olive et Tom officiel épisode', 'Pokémon épisode complet chaîne officielle français', 'Beyblade Burst épisode chaîne officielle français', 'Crunchyroll Extras FR épisode 1 vostfr', 'Crunchyroll FR film complet VF', 'Olive et Tom officiel film complet']
const EN = ['Crunchyroll full episode 1', "It's Anime REMOW full episodes multi-sub", 'Anime on TMS full episode english dub', 'Anime Manga Official Full Anime english dub', 'HIDIVE full episode 1']
const some = (l: string[], n: number) => [...l].sort(() => Math.random() - 0.5).slice(0, n)
/** Recherches qui font remonter ces chaînes ; une partie change à chaque ouverture. */
export const airedQueries = (lang: string) =>
  lang === 'fr' ? [...FR, ...some(FR_MORE, 2), ...some(SERIES, 2).map((s) => `${s} épisode Crunchyroll FR`)] : [...EN, ...some(SERIES, 2).map((s) => `${s} full episode Crunchyroll`)]
/** Une série connue sous plusieurs noms : les chaînes officielles n'utilisent pas toujours le nom français. */
const SAME = [
  ['attaque des titans', 'attack on titan', 'shingeki no kyojin'],
  ['olive et tom', 'captain tsubasa'],
  ['demon slayer', 'kimetsu no yaiba'],
  ['chevaliers du zodiaque', 'saint seiya'],
  ['carnets de l apothicaire', 'apothecary diaries'],
  ['nicky larson', 'city hunter'],
  ['moi quand je me reincarne en slime', 'reincarnated as a slime', 'tensura'],
]
const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export const airedNames = (q: string) => [q, ...(SAME.find((l) => l.some((n) => plain(q).includes(n))) ?? []).filter((n) => !plain(q).includes(n))]
/** Recherche tapée, limitée aux chaînes officielles. */
export const airedSearch = (q: string, lang: string) => {
  const other = airedNames(q)[1]
  return [
    ...(lang === 'fr' ? [`${q} épisode Crunchyroll FR`, `${q} épisode VF ADN`, `${q} épisode complet chaîne officielle`] : [`${q} full episode Crunchyroll`, `${q} full episode official`]),
    `${q} Anime Manga Official full anime`,
    ...(other ? [`${other} full anime official`] : []),
  ]
}
