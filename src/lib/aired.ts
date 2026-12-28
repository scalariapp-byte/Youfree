// Films, séries, dessins animés et animés diffusés en entier sur YouTube : une liste de chaînes choisies, jamais les copies.
import type { Video } from './youtube'
import { SERIES } from './anime'

const ANIME = [
  'UCf2L21tpe1P-Y4QjOXkCIvQ', // Crunchyroll FR
  'UCgFqe8pUOGi0Q0-FwSFVcDg', // Crunchyroll Extras FR
  'UC6pGDc4bFGD1_36IKv3FnYg', // Crunchyroll
  'UCguBmD8D2uN6Sn6Ch-cVk_g', // ADN - Animation Digital Network
  'UCsOtSH0C-hdkaFFDKAxb-jw', // Anime Manga Official
  'UCWQ2PIaUUzmXG8VWwdKCHwA', // Olive et Tom | Officiel
  'UCwEC7GXV2G0S7KYXSK1WjXw', // La chaîne officielle Pokémon en français
  'UC8wrbl5viYtQmRUgdFdf4ew', // Pokémon TV
  'UCP-PhaZQo-LRd2IPYscwHfw', // BEYBLADE Français - Chaîne Officielle
  'UCx8koII7naIllU9uJ8mh_4w', // BAKUGAN Français - Chaîne Officielle
  'UCZuVXrpKTUn_KEzRQgFgMWg', // Official Yu-Gi-Oh!
  'UC0Wy5l5KuDCd7j4s27POrKw', // Les mystérieuses cités d'or - Officielle
  'UCFMY_efikVHx385x_f0bnyQ', // ZeeKay Animals (Moomins des années 90)
  'UCsj_CYajUSQ2ca8bYCMan9g', // It's Anime powered by REMOW
  'UCzGf0DdUJVrsbcWL3e_tK1Q', // Anime! on TMS Official Channel
  'UCeFzTMpr7ik6oU5MT_YAYzg', // HIDIVE
]
/** Ces chaînes publient aussi autre chose : ce que le titre doit dire. */
const ANIME_MIXED: Record<string, RegExp> = { UCZuVXrpKTUn_KEzRQgFgMWg: /[ée]pisode/i, UCFMY_efikVHx385x_f0bnyQ: /moomin|moumin/i }
// Films : distributeurs français et chaînes de télévision.
const FILM = [
  'UCKqmnQFF2PgokPDdX-L2fwQ', // Stream TV
  'UCDEv1GHWqmyyinOSHf09__w', // Films & Séries
  'UCSBhm8415diORi1meGxF_Qw', // CINE PULSE
  'UC9vXcOHj-sknqn_UJMDcpPA', // CINE PRIME
  'UC83ULFMJ5TNEQ9Mt8ePgzbw', // CINE STREAM
  'UC5SJXTm7TFrU0-kUUrln89g', // 100% CINEMA
  'UCqWT6BzMgUOE0EwNUhiv9xQ', // Boxoffice | SCIENCE-FICTION
  'UCo4GrGKoYsBmlAQhXWgEU-w', // Boxoffice | ACTION
  'UCQltP9CZKGug5kTf6cppVgg', // Boxoffice | Nouveautés
  'UCBpk19sWkbTfN81KwnN96bQ', // Ciné Comédie
  'UCwIdNiqZoMq8rS4EFMuMPFQ', // Ciné Movies
  'UCciWaoz5_Q3YucpKZCUU0Fg', // Ciné Western
  'UCyjr0ofA2mpA7u_o8oIaBrg', // Ciné Club
  'UCpxmAvLDfN50ltQyb589O_w', // French TV Movies
  'UC_majyzBb8HZV0wCmU4Z4Ag', // imineo
  'UClo03hULFynpoX3w1Jv7fhw', // ARTE Cinema
  'UC5pDArVYJ9Rhz9yvkuyqthw', // ICON TV - Films & Séries
]
const SERIE_ONLY = [
  'UCXzt21wguxoJGo7TFBXNRgw', // Kaamelott
  'UCYS9w8hrXKvq9iSeAhSjDDA', // Un gars une fille | Officiel
  'UCye2vnvzJ0451SldydbNtIw', // SODA
  'UCdeoUybRrd5H0mtxamLT0zQ', // ICON TV - Polars
]
// Ces chaînes publient aussi autre chose : le titre doit annoncer un épisode ou une série.
const SERIE_MIXED = [
  'UCKqmnQFF2PgokPDdX-L2fwQ', // Stream TV
  'UCDEv1GHWqmyyinOSHf09__w', // Films & Séries
  'UC5pDArVYJ9Rhz9yvkuyqthw', // ICON TV - Films & Séries
  'UC_majyzBb8HZV0wCmU4Z4Ag', // imineo
  'UCguxKRCUwOq97ouGaBMtrQQ', // slash (France Télévisions)
  'UCb4UAZwZqS4a35FrBcLlMXA', // CANAL+
  'UCRvFRl36irR6CcQ5-DdgM-Q', // CANAL+ Afrique
  'UCdaG7B4QgeSeOrWisVDPSxw', // Marodi TV International
  'UCqe0sSESmaQbLFdTExctQLA', // Marodi TV Sénégal
  'UCw9DISZpNZGTSpg25DYzI5A', // Des Séries Turques
  'UCFzICtWcgbyOdIJf4BUBBbg', // Séries Bollywood
  'UC2OaK88imF9LalPCNSdKP1Q', // Passion Novelas
  'UC4FXEEtS6tLrqzazSv5lYZg', // Novelas Addict
  'UC6UIwbeXxm0xy7eSYWiKH6Q', // Novelas Avenue
  'UCtsYmleA8HLSwAP0sQa4G1w', // Afro Séries
]
// Dessins animés : sans les chaînes pour tout-petits (Peppa Pig, Bluey, Disney Junior…).
const CARTOON = [
  'UCqvIdlrnd4DCcqp2DZwaZYw', // WB Kids Français (Tom et Jerry, Looney Tunes, Scooby-Doo)
  'UC1N9FiELZZVt8WbRT3B4FAw', // Les Zinzins de l'espace
  'UCxXWlRjxoFzvH0akgeiTpcA', // GARFIELD ET CIE OFFICIEL
  'UCeGvSi1Tb8OV78ue3_tux1A', // Nickelodeon France
  'UCIpBLlcyR1W6oEji4_qdrQA', // MIRACULOUS
  'UCaLorRUjEFeIz8HQCXDTG6Q', // LUCKY LUKE OFFICIEL
  'UC9k6s1zbvtnIvF8eJcuVpzw', // Totally Spies! Français
  'UCQiZ4G8PHqUIji3c74jBiTA', // CODE LYOKO OFFICIEL
  'UCMsbW8TRs5i3R8K7Z9fUIXw', // Il était une fois... (Hello Maestro)
  'UCNEKMkg_DG8eAyR1BNWsSvw', // OGGY
  'UCE9VrBANitqz3xtjExJn3wQ', // Inspecteur Gadget - WildBrain
  'UCWUTvYOjng-iQBV7cH2L6tQ', // ZeeKay
  'UCunZysK4AQ45ewLs5OhSsrg', // XILAM TV
  'UCO-sJY43ksC5ir_Jf1YJDew', // Cartoon Network France
  'UCjSg0PDVShgNIfEC8FEdXzA', // Cartoonito France
  'UCJZ35DzvSPelEvLtFMQiOpw', // Boomerang France
  'UCZ_AAS3zQS53OOeeeY9lcJA', // Disney Kids FR
  'UCWeGmNiIrrqcDYdLh9sjVDg', // Marvel FR
  'UCuju5K7RVyqTZ0xVPbb3Zvg', // DC Kids Français
  'UCnZ3EBuzurcisrR8jPqIzrw', // Les Dalton
  'UC_irfxR-7yMgHkxA21PX14Q', // BLAKE & MORTIMER OFFICIEL
  'UCvYqgo9dGBPVvaa4paVIhwQ', // Lou! La Série
  'UCvEG-qnSIC4jJvhWD7zqTUw', // Marsupilami
  'UCtd8rTI1AuH_WnWovQhXB7A', // Lascars
  'UC0Wy5l5KuDCd7j4s27POrKw', // Les mystérieuses cités d'or - Officielle
  'UCi1tP-Yo8zQhS9Jm-eWU2Sw', // Titeuf Saison 4 [Officiel]
  'UCBHzdt-7DdLgyyQbyJigWsw', // Ankama Animations (Wakfu)
  'UCrCqUUNGJ_Wo0FBbho70SMg', // TITEUF SAISON 1 OFFICIEL
]
/** Vidéo publiée par deux chaînes ensemble : YouTube ne donne alors que les noms. */
const TOGETHER = /^(Anime Manga Official|Crunchyroll(?: FR)?) (?:et|and) /

/** Bandes-annonces, extraits, directs et émissions : jamais. */
const TALK = /\b(podcast|watch party|interview|r[ée]action|react|unboxing|gameplay|top \d+|best.of|r[ée]cap|trailer|teaser|bande.annonce|making.of|panel|awards|classement|quiz|conf[ée]rences?|festival|openings?|choses que|extraits?|bonus|coulisses|b[êe]tisier)\b/i
const EPISODE = /(?<![\p{L}\d])([ée]pisodes?|[ée]p ?\.? ?\d+|s\d+ ?e\d+|saison|s[ée]rie|int[ée]grale|tome)(?!\p{L})/iu

export type Aired = 'anime_yt' | 'film_yt' | 'serie_yt' | 'cartoon_yt'
type V = Pick<Video, 'title' | 'channelId' | 'channelTitle' | 'durationSec'>
const only = new Set(SERIE_ONLY)
/** Pour chaque catégorie : chaînes, durée minimum d'une œuvre entière (secondes), et ce que le titre doit dire. */
const KINDS: Record<Aired, { ids: Set<string>; min: number; ok: (v: V) => boolean }> = {
  anime_yt: { ids: new Set(ANIME), min: 900, ok: (v) => !/compilation|meilleurs moments|documentaires?/i.test(v.title) && (ANIME_MIXED[v.channelId]?.test(v.title) ?? true) },
  film_yt: { ids: new Set(FILM), min: 3600, ok: (v) => !EPISODE.test(v.title) && !/compilation|documentaire|concert|spectacle/i.test(v.title) },
  serie_yt: { ids: new Set([...SERIE_ONLY, ...SERIE_MIXED]), min: 900, ok: (v) => only.has(v.channelId) || EPISODE.test(v.title) },
  cartoon_yt: { ids: new Set(CARTOON), min: 600, ok: (v) => v.channelId !== 'UCBHzdt-7DdLgyyQbyJigWsw' || /wakfu.*(s\d+ ?e\d+|[ée]pisode|oav)/i.test(v.title) },
}
export const isAiredKey = (k?: string): k is Aired => !!k && k in KINDS
export const isAired = (v: V, kind: Aired) => {
  const k = KINDS[kind]
  return v.durationSec >= k.min && (k.ids.has(v.channelId) || (kind === 'anime_yt' && !v.channelId && TOGETHER.test(v.channelTitle ?? ''))) && !TALK.test(v.title) && k.ok(v)
}
/** Œuvre entière d'une chaîne retenue : son titre en majuscules n'est pas un putaclic. */
export const isWhole = (v: V) => (Object.keys(KINDS) as Aired[]).some((k) => isAired(v, k))

/** Boutons de la recherche. */
export const AIRED: [Aired, string][] = [
  ['film_yt', 'Films'],
  ['serie_yt', 'Séries'],
  ['cartoon_yt', 'Dessins animés'],
  ['anime_yt', 'Animés'],
]
/** Les chaînes de films, séries et dessins animés retenues sont en français. */
export const airedKinds = (lang: string) => (lang === 'fr' ? AIRED : AIRED.filter(([k]) => k === 'anime_yt'))

const EN = ['Crunchyroll full episode 1', "It's Anime REMOW full episodes multi-sub", 'Anime on TMS full episode english dub', 'Anime Manga Official Full Anime english dub', 'HIDIVE full episode 1']
/** Recherches qui font remonter ces chaînes : les premières toujours, et quelques-unes tirées au hasard. */
const ASK: Record<Aired, [string[], string[]]> = {
  anime_yt: [
    // Une recherche par chaîne : Crunchyroll, qui a de loin le plus de titres, ne prend pas toute la place.
    ['Anime Manga Official Full Anime French Dub', 'Rémi sans famille Nobody’s Boy Remi TMS', 'BAKUGAN Français chaîne officielle épisode', 'Crunchyroll FR épisode 1 VF', 'Yu-Gi-Oh! SEVENS saison 1 épisode complet', 'Olive et Tom officiel épisode', 'ADN Animation Digital Network épisode VF', 'BEYBLADE Français chaîne officielle Ép'],
    ['Les mystérieuses cités d’or officielle épisode', 'Les Moomins années 90 épisode ZeeKay Animals', 'Pokémon épisode complet saison POKÉMON TV français', 'It’s Anime REMOW marathon épisodes complets', 'Anime on TMS Official Channel épisode 1 français', 'Yu-Gi-Oh! Duel Monsters épisode VF ADN', 'Full Anime Fairy Tail Attack on Titan French Dub', 'Crunchyroll Extras FR épisode 1 vostfr', 'Crunchyroll épisode 1 VOSTFR', 'Crunchyroll FR film complet VF'],
  ],
  film_yt: [
    ['Stream TV téléfilm français complet comédie', 'Boxoffice film complet en français action', 'CINE PRIME film complet en français', '100% CINEMA film complet en français HD'],
    ['Films & Séries téléfilm complet avec', 'CINE STREAM film complet science fiction', 'CINE PULSE film complet horreur thriller', 'Ciné Western film complet en français', 'Ciné Comédie film complet', 'Ciné Movies film complet en français', 'Boxoffice science-fiction film complet', 'ARTE Cinema film complet', 'French TV Movies film romantique complet', 'Ciné Club film complet en français', 'imineo film complet', 'ICON TV téléfilm complet'],
  ],
  serie_yt: [
    ['Kaamelott Livre tome', 'Un gars une fille officiel 1 heure', 'Stream TV série française complète', 'Films & Séries série épisode 1 VF'],
    ['ICON TV Polars série policière épisode 01', 'slash SKAM France épisode 1 intégral', 'Marodi TV série épisode 1 VF', 'Des Séries Turques épisode 1 doublage en français', 'Passion Novelas épisode 1', 'Séries Bollywood épisode 1 série doublée', 'CANAL+ épisode 1 complet', 'Soda Kev Adams saison 1', 'Novelas Addict épisode 01', 'Afro Séries épisode 01'],
  ],
  cartoon_yt: [
    ['Tom et Jerry en Français WB Kids classiques', 'Oggy et les cafards épisode complet HD', 'Les Zinzins de l’espace épisode', 'Nickelodeon France Bob l’éponge épisode complet'],
    ['Lucky Luke officiel épisode complet', 'Code Lyoko officiel saison 1', 'Totally Spies français épisode complet', 'Garfield et cie officiel épisode complet', 'Il était une fois la Vie Hello Maestro', 'Inspecteur Gadget WildBrain épisode complet français', 'Titeuf officiel épisodes complets', 'Les mystérieuses cités d’or officielle épisode', 'Miraculous épisode entier', 'WAKFU S01E01 Ankama Animations', 'Cartoon Network France épisode complet Gumball', 'Blake et Mortimer officiel intégrale', 'Les Dalton épisodes entiers', 'Marsupilami épisode complet', 'Marvel FR épisode complet'],
  ],
}
const some = (l: string[], n: number) => [...l].sort(() => Math.random() - 0.5).slice(0, n)
export const airedQueries = (kind: Aired, lang: string) => {
  if (lang !== 'fr' && kind === 'anime_yt') return [...EN, ...some(SERIES, 2).map((s) => `${s} full episode Crunchyroll`)]
  const [always, more] = ASK[kind]
  return kind === 'anime_yt' ? [...always, ...some(more, 6), ...some(SERIES, 2).map((s) => `${s} épisode Crunchyroll FR`)] : [...always, ...some(more, 4)]
}
/** Une série connue sous plusieurs noms : les chaînes officielles n'utilisent pas toujours le nom français. */
export const SAME = [
  ['attaque des titans', 'attack on titan', 'shingeki no kyojin'],
  ['olive et tom', 'captain tsubasa'],
  ['demon slayer', 'kimetsu no yaiba'],
  ['chevaliers du zodiaque', 'saint seiya'],
  ['carnets de l apothicaire', 'apothecary diaries'],
  ['nicky larson', 'city hunter'],
  ['moi quand je me reincarne en slime', 'reincarnated as a slime', 'tensura'],
]
export const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim()
export const airedNames = (q: string) => [q, ...(SAME.find((l) => l.some((n) => plain(q).includes(n))) ?? []).filter((n) => !plain(q).includes(n))]
/** Recherche tapée, limitée aux chaînes officielles. */
export const airedSearch = (kind: Aired, q: string, lang: string) => {
  if (kind === 'film_yt') return [`${q} film complet en français`, `${q} film complet`, `${q} téléfilm complet français`, `${q} film complet HD Boxoffice`]
  if (kind === 'serie_yt') return [`${q} épisode complet`, `${q} série épisode 1 français`, `${q} série officiel intégrale`, `${q} saison 1`]
  if (kind === 'cartoon_yt') return [`${q} épisode complet officiel français`, `${q} dessin animé français`, `${q} compilation officiel`]
  const other = airedNames(q)[1]
  return [
    ...(lang === 'fr' ? [`${q} épisode Crunchyroll FR`, `${q} épisode VF ADN`, `${q} épisode complet chaîne officielle`] : [`${q} full episode Crunchyroll`, `${q} full episode official`]),
    `${q} Anime Manga Official full anime`,
    ...(other ? [`${other} full anime official`] : []),
  ]
}
