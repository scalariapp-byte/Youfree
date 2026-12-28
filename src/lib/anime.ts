// Reconnaît les vraies vidéos d'animés et de mangas japonais, à partir du titre et de la chaîne.
import type { Video } from './youtube'

const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Séries connues, aussi utilisées comme recherches pour varier le thème. */
export const SERIES = [
  'one piece', 'naruto', 'dragon ball', 'jujutsu kaisen', 'demon slayer', 'attaque des titans', 'my hero academia', 'bleach', 'hunter x hunter', 'solo leveling',
  'death note', 'blue lock', 'chainsaw man', 'black clover', 'fairy tail', 'one punch man', 'tokyo ghoul', 'fullmetal alchemist', 'spy x family', 'haikyuu',
  'frieren', 'vinland saga', 'tokyo revengers', 'mob psycho', 'code geass', 'dandadan', 'kaiju no 8', 'jojo bizarre adventure', 're zero', 'sword art online',
]
const NAMES = [
  'boruto', 'dbz', 'dbs', 'goku', 'vegeta', 'jjk', 'gojo', 'sukuna', 'kimetsu no yaiba', 'tanjiro', 'shingeki no kyojin', 'attack on titan', 'snk', 'boku no hero', 'mha', 'hxh',
  'luffy', 'zoro', 'sasuke', 'itachi', 'kakashi', 'madara', 'ichigo kurosaki', 'jojo s bizarre', 'fire force', 'hell s paradise', 'konosuba', 'mushoku tensei', 'overlord anime',
  'kakegurui', 'horimiya', 'oshi no ko', 'evangelion', 'ghibli', 'cowboy bebop', 'berserk', 'gintama', 'inuyasha', 'sailor moon', 'saint seiya', 'chevaliers du zodiaque', 'nicky larson',
  'detective conan', 'kagurabachi', 'sakamoto days', 'wind breaker', 'dr stone', 'seven deadly sins', 'nanatsu no taizai', 'black butler', 'assassination classroom', 'made in abyss',
  'carnets de l apothicaire', 'apothecary diaries', 'mashle', 'gachiakuta', 'eren', 'levi ackerman', 'parasyte', 'steins gate', 'yu yu hakusho', 'initial d', 'baki', 'kuroko', 'slam dunk',
]
const YES = new RegExp(
  `(?<![a-z0-9])(?:${[...SERIES, ...NAMES].map((n) => n.replace(/ /g, "[^a-z0-9]*")).join('|')}|animes?|animeedits?|mangas?|mangaka|manhwas?|vostfr|shonen|shojo|shoujo|seinen|isekai|otaku|crunchyroll|amv|japanimation)(?![a-z0-9])|アニメ|漫画`,
)
/** Le mot « animé » employé autrement : dessin animé, « j'ai animé une soirée », débat animé. */
const VERB = /\b(dessins?|films?|gifs?|images?|debats?|fonds? d.ecran|personnages?|textes?|logos?|decors?|tableaux?|stickers?|j.ai|a|ont|avons|avez|avoir|bien|tres) animee?s?\b(?! (japonais|vf|vostfr|manga))/g
const NO = new RegExp(
  [
    '\\b(minecraft|roblox|fortnite|brawl stars|among us|gta|garry.?s mod|gacha (life|club)|toca|lego|brain ?rots?|skibidi|speakerman|tv ?man)\\b',
    '\\b(peppa|pat.?patrouille|paw patrol|miraculous|comptines?|pour (les )?enfants|for kids)\\b',
    '\\b(jlpt|(apprendre|apprenez|learn|learning|progresse[rz]?) (en |le |to speak )?(japonais|japanese)|japanese (listening|podcast)|ecoute en japonais)\\b',
    '\\b(avec|with|par|by|l) ?.?(ia|ai|claude|chatgpt|sora|midjourney)\\b|\\bpar ia\\b',
    '\\b(cosplay|asmr|in real life|irl|dans la vraie vie|ishowspeed)\\b',
    '\\bdj (song|remix|gana)\\b',
  ].join('|'),
)
export const isAnime = (v: Pick<Video, 'title' | 'channelTitle'>) => {
  const t = fold(`${v.title} ${v.channelTitle ?? ''}`)
  return !NO.test(t) && YES.test(t.replace(VERB, ' '))
}

/** Thèmes à garder stricts : tout ce qui n'est pas un animé ou un manga est retiré. */
export const ANIME_THEMES = ['anime', 'cine_manga']
/** Recherches du jour : le thème, et deux séries tirées au hasard. */
export const animeQueries = (vf: boolean) => [...SERIES].sort(() => Math.random() - 0.5).slice(0, 2).map((s) => `${s} ${vf ? 'animé vf' : 'anime'}`)
