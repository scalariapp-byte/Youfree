import type { Video } from './youtube'

/** Filtres « vidéos IA » et « putaclic », à partir du titre, de la chaîne et du début de la description. */

const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const AI = new RegExp(
  [
    '\\bai[ -]?(generated|art|music|song|cover|voice|video|animation|movie|film|story|stories|slop|avatar|influencer|singer|band)\\b',
    '\\b(generated|made|created) (with|by|using) (ai|sora|veo|midjourney|runway|kling|suno|udio|pika|luma|chatgpt|dall.?e|stable diffusion)\\b',
    '\\b(genere|generee|cree|creee|fait|faite|realise|realisee)s? (par|avec) (l.)?(ia|ai|intelligence artificielle|sora|veo|midjourney|suno|chatgpt)\\b',
    '\\b(video|musique|chanson|voix|image|film|clip|histoire)s? (ia|ai)\\b',
    '\\b(sora|veo ?3|midjourney|kling ai|runway ?ml|suno ai|udio|hailuo|pika labs|leonardo ai)\\b',
    '#(ai|ia|aiart|aigenerated|aivideo|aimusic|sora|veo3|midjourney|aiartwork|ai_generated|iagenerative)\\b',
    '\\b100 ?% ?ai\\b',
    '\\b(but|mais) (it.?s|c.?est) (ai|ia)\\b',
    '\\bif .* (were|was) (a|an) .* \\(ai\\)',
    '\\bdeep ?fake\\b',
    '\\b(text|texte) (to|en) (video|speech)\\b',
  ].join('|'),
  'i',
)
const AI_CHANNEL = /\b(ai|ia)\b|\b(sora|veo|midjourney|suno)\b|\bai(studio|art|music|tales|stories|films?|toons?|vids?)\b/i

export function isAI(v: Pick<Video, 'title' | 'channelTitle' | 'description'>): boolean {
  const text = fold(`${v.title} ${(v.description ?? '').slice(0, 400)}`)
  if (AI.test(text)) return true
  return AI_CHANNEL.test(v.channelTitle ?? '')
}

const BAIT = new RegExp(
  [
    'vous (n.allez|ne (allez|devinerez)) (pas|jamais) (croire|deviner)',
    'you (won.?t|will never) (believe|guess)',
    '(personne|nobody|no one) (ne )?(s.?attendai|expected|saw this)',
    'ce qui (s.?est passe|se passe|est arrive) (ensuite|apres|va vous)',
    'what happen(s|ed) next',
    'la fin (va|vous)',
    'wait (for|till|until) (the|it)',
    'attend(s|ez) la fin',
    'regarde(z)? jusqu.?a la fin',
    'gone (wrong|sexual)',
    'not clickbait|pas (un )?putaclic',
    '\\b3 ?h(eure)?s? du matin\\b|\\b3 ?am\\b',
    'ne (faites|fais) jamais (ca|cela)',
    '(c.?est|it.?s) (choquant|incroyable|insane|crazy)',
    '(incroyable|choquant|hallucinant|dingue|fou)\\s*[!?]{2,}',
    '(shocking|insane|unbelievable|crazy|omg)\\s*[!?]{1,}',
    'vous allez (halluciner|pleurer|etre choque)',
    'le secret (que|qu.?on|de)',
    '(only|seulement) \\d+% (of people|des gens)',
    '\\b(ils|on) (nous )?(cache|ment)nt?\\b',
  ].join('|'),
  'i',
)
const BAIT_EMOJI = /[😱🤯😳😨🚨⚠️💀😮‼️⁉️]/gu

/** Score putaclic : mots typiques, MAJUSCULES, !!!, emojis choc. */
export function baitScore(title: string): number {
  let n = 0
  const t = fold(title)
  if (BAIT.test(t)) n += 2
  const words = title.match(/\p{L}{3,}/gu) ?? []
  const caps = words.filter((w) => w.length >= 4 && w === w.toUpperCase() && /\p{Lu}/u.test(w))
  if (words.length >= 3 && caps.length / words.length >= 0.5) n += 2
  else if (caps.length >= 2) n += 1
  if (/[!?]{3,}|!{2,}/.test(title)) n += 1
  n += Math.min(2, (title.match(BAIT_EMOJI) ?? []).length)
  if (/\(\s*(choc|choquant|incroyable|shocking|emotional|emotion|omg)\s*\)/i.test(title)) n += 1
  return n
}

export const isClickbait = (v: Pick<Video, 'title'>) => baitScore(v.title) >= 3

/** Contenus réservés aux adultes (filtre « Famille » et profil enfant). */
export const MATURE = /\b(18\+|\+18|nsfw|gore|horreur|horror|violence|violent|choquant|shocking|sexy|hot|bikini|lingerie|alcool|drunk|ivre|crime|meurtre|murder|true crime|drogue|drugs?|weed|cannabis|insultes?|clash|fight|bagarre|uncensored|non censur[ée])\b/i
