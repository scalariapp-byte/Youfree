import { INTERESTS } from './interests'
import { getSettings } from './storage'
// Langue des vidéos : région YouTube, mots-clés des thèmes, et priorité aux vidéos dans cette langue.
export const LANGS: { code: string; label: string; flag: string; region: string }[] = [
  { code: 'fr', label: 'Français', flag: '🇫🇷', region: 'FR' },
  { code: 'en', label: 'English', flag: '🇺🇸', region: 'US' },
  { code: 'es', label: 'Español', flag: '🇪🇸', region: 'ES' },
  { code: 'de', label: 'Deutsch', flag: '🇩🇪', region: 'DE' },
  { code: 'it', label: 'Italiano', flag: '🇮🇹', region: 'IT' },
  { code: 'pt', label: 'Português', flag: '🇧🇷', region: 'BR' },
  { code: 'ar', label: 'العربية', flag: '🇲🇦', region: 'MA' },
]

// Thèmes : [clé, libellé, mots-clés fr | en | es | de | it | pt | ar]
const T: [string, string, string][] = [
  ['all', 'Tout', 'vidéo|video|video|video|video|vídeo|فيديو'],
  ['music', 'Musique', 'musique clip officiel|music official video|música videoclip oficial|musik offizielles video|musica video ufficiale|música clipe oficial|فيديو كليب'],
  ['news', 'Actualités', 'actualités|news|noticias|nachrichten|notizie|notícias|أخبار'],
  ['science', 'Science & tech', 'science technologie|science technology|ciencia tecnología|wissenschaft technik|scienza tecnologia|ciência tecnologia|علوم تكنولوجيا'],
  ['edu', 'Éducation', 'apprendre culture générale|education documentary|documental educativo|doku bildung|documentario|documentário|وثائقي'],
  ['sport', 'Sport', 'sport résumé|sports highlights|deportes resumen|sport highlights|sport highlights|esporte melhores momentos|ملخص مباراة'],
  ['football', 'Football', 'football résumé match|soccer highlights|fútbol resumen|fußball highlights|calcio highlights|futebol gols|كرة القدم'],
  ['fun', 'Divertissement', 'divertissement|entertainment|entretenimiento|unterhaltung|intrattenimento|entretenimento|ترفيه'],
  ['humor', 'Humour', 'humour sketch|comedy sketch|humor sketch|comedy sketch|comicità sketch|humor esquete|كوميدي'],
  ['movies', 'Films & séries', 'film bande annonce|movie trailer|película tráiler|film trailer|film trailer|filme trailer|فيلم إعلان'],
  ['anime', 'Animés', 'animé japonais|anime|anime|anime|anime|anime|أنمي'],
  ['cooking', 'Cuisine', 'recette cuisine|cooking recipe|receta cocina|rezept kochen|ricetta cucina|receita culinária|وصفة طبخ'],
  ['travel', 'Voyage', 'voyage vlog|travel vlog|viaje vlog|reise vlog|viaggio vlog|viagem vlog|سفر'],
  ['animals', 'Animaux', 'animaux|animals|animales|tiere|animali|animais|حيوانات'],
  ['fitness', 'Fitness', 'musculation entraînement|workout fitness|entrenamiento fitness|training fitness|allenamento fitness|treino fitness|تمارين رياضية'],
  ['beauty', 'Mode & beauté', 'mode beauté|fashion beauty|moda belleza|mode beauty|moda bellezza|moda beleza|موضة'],
  ['diy', 'Bricolage & DIY', 'bricolage diy|diy how to|bricolaje diy|heimwerken diy|fai da te|faça você mesmo|اصنعها بنفسك'],
  ['business', 'Business & finance', 'créer son entreprise business|business finance|negocios finanzas|business finanzen|business finanza|negócios finanças|مال وأعمال'],
  ['history', 'Histoire', 'documentaire histoire|history|historia|geschichte|storia|história|تاريخ'],
  ['podcast', 'Podcasts', 'podcast français|podcast|podcast|podcast|podcast|podcast|بودكاست'],
  ['art', 'Art & dessin', 'dessin art|drawing art|dibujo arte|zeichnen kunst|disegno arte|desenho arte|رسم'],
  ['cars', 'Auto & moto', 'essai voiture|car review|prueba coche|auto test|prova auto|carro avaliação|مراجعة سيارة'],
  ['kids', 'Enfants', 'dessin animé enfants|kids cartoons|dibujos animados|kinder zeichentrick|cartoni animati|desenho infantil|رسوم متحركة'],
]
export const THEMES: [string, string][] = T.map(([k, l]) => [l, k])
const IDX: Record<string, number> = { fr: 0, en: 1, es: 2, de: 3, it: 4, pt: 5, ar: 6 }
// Anciennes clés (catégories YouTube) des versions précédentes.
const OLD: Record<string, string> = { '10': 'music', '25': 'news', '28': 'science', '27': 'edu', '17': 'sport', '24': 'fun', '23': 'humor', '1': 'movies', '26': 'cooking', '2': 'cars' }
export const themeKey = (k?: string) => (k ? OLD[k] ?? k : 'all')

export function themeQuery(lang: string, key?: string, shorts = false) {
  const k = themeKey(key)
  const row = T.find((t) => t[0] === k)
  const x = row ? undefined : INTERESTS.find((i) => i.key === k)
  const w = row ? row[2].split('|')[IDX[lang] ?? 0] : x ? (lang === 'fr' ? x.fr : x.en) : T[0][2].split('|')[IDX[lang] ?? 0]
  if (!row && !x) return shorts ? 'shorts' : w
  return shorts ? (k === 'all' ? 'shorts' : `${w} shorts`) : w
}

// Détection rapide de langue par mots fréquents. Toutes les langues sont comparées : « que » et « la »
// existent aussi en portugais et en espagnol, un mot trouvé ne suffit donc pas à dire « c'est du français ».
const WORDS: Record<string, Set<string>> = Object.fromEntries(
  Object.entries({
    fr: 'le la les des une un est et pour pas que qui dans sur avec je tu il elle on nous vous ils mon ma mes ton son sa ses ce cette ces du de au aux en ne plus mais ou où quand comment pourquoi vraiment meilleur meilleure voici sans chez tout tous toute fait faire être avoir ai suis sont deux trois jour jours premier première nouveau nouvelle contre après avant entre sous très trop bien',
    en: 'the and you is for with this how what why my your best of in to on i a an it we he she they his her are was be from at by not no but if when who all new first day days vs into out up get got make made most ever',
    es: 'el la los las un una es y por para con que cómo qué mejor del muy esto en de no mi tu su sus al se lo le pero más como si yo este esta estos hay fue ser hacer día días primer primera nuevo nueva entre sin cuando donde todo todos nunca hoy soy son está jugando escuela contra',
    de: 'der die das und ist nicht mit ich du wie was ein eine für auf den dem von zu im am sie er es wir ihr mein dein sich auch aber wenn warum mehr beste neue neuer erste tag tage gegen ohne nach vor',
    it: 'il lo gli la i le un una è per con che come perché della delle degli del di nel nella questo questa sono molto non più mio mia ma da al ho hai abbiamo primo prima giorno giorni nuovo nuova tutti contro quando senza',
    pt: 'o a os as um uma é para com que como por não muito isso melhor você eu no na nos nas do da dos das em mas meu minha seu sua ele ela acho foi ser ter mais dia dias primeiro primeira novo nova sem quando onde todo todos nunca hoje sou são está jogando contra escola pra ao',
  }).map(([k, v]) => [k, new Set(v.split(' '))]),
)
// Lettres propres à une langue, ou presque.
const LETTERS: Record<string, RegExp> = { fr: /[èêàçùœûîëï]|é/, es: /[ñáíóú]|é/, de: /[äöüß]/, it: /[àèìòù]/, pt: /[ãõçáíóúâê]|é/ }
function scores(text: string): Record<string, number> {
  const t = text.normalize('NFC').toLowerCase()
  const n: Record<string, number> = { fr: 0, en: 0, es: 0, de: 0, it: 0, pt: 0, ar: (t.match(/[\u0600-\u06ff]/g) ?? []).length }
  for (const w of t.match(/\p{L}+/gu) ?? []) {
    for (const k in WORDS) if (WORDS[k].has(w)) n[k]++
    for (const k in LETTERS) if (LETTERS[k].test(w)) n[k] += /é/.test(w) && k !== 'fr' ? 0.5 : 1
  }
  // « j'ai », « l'école », « qu'il » ; « l'uomo », « c'è ».
  n.fr += (t.match(/(?<!\p{L})(?:[cjdlnsmt]|qu|jusqu)['’]\p{L}/gu) ?? []).length
  n.it += (t.match(/(?<!\p{L})(?:[cl]|dell|all|nell|un)['’]\p{L}/gu) ?? []).length
  // « en la » et « en el » n'existent pas en français.
  n.es += (t.match(/(?<!\p{L})en (?:la|el|los|las)(?!\p{L})/gu) ?? []).length + (/[¿¡]/.test(t) ? 2 : 0)
  return n
}
/** Au-dessus de 0 : le texte est dans cette langue. */
export function langScore(text: string, lang: string) {
  if (VIET.test(text.normalize('NFC'))) return 0
  const n = scores(text)
  const mine = n[lang] ?? 0
  if (!mine) return 0
  // L'anglais compte moins : beaucoup de titres français contiennent des mots anglais.
  const other = Math.max(...Object.keys(n).filter((k) => k !== lang).map((k) => (k === 'en' ? n[k] * 0.6 : n[k])))
  // À égalité, la langue choisie l'emporte.
  return mine - other + 0.1
}
/** Rien n'indique une langue (« Minecraft Hardcore #3 »), et l'alphabet est le nôtre. */
/** Lettres du vietnamien : l'alphabet latin seul ne suffit pas à dire « sans langue ». */
const VIET = /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i
const neutral = (text: string) => !VIET.test(text.normalize('NFC')) && !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text) && Object.values(scores(text)).every((x) => x < 1)

/** Remonte les vidéos dans la langue choisie, sans casser l'ordre de pertinence entre elles. */
export function prioritize<T extends { title: string; channelTitle?: string }>(list: T[], lang: string): T[] {
  return list
    .map((v, i) => ({ v, i, s: langScore(`${v.title} ${v.channelTitle ?? ''}`, lang) > 0 ? 0 : 1 }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.v)
}

/** Accueil : uniquement les vidéos détectées dans la langue choisie (s'il en reste assez). */
export function onlyLang<T extends { title: string; channelTitle?: string }>(list: T[], lang: string, min = 3): T[] {
  if (!getSettings().strictLang) return prioritize(list, lang)
  const text = (v: T) => `${v.title} ${v.channelTitle ?? ''}`
  const mine = list.filter((v) => langScore(text(v), lang) > 0)
  if (mine.length >= min) return mine
  // Trop peu : on complète avec les titres sans langue reconnaissable, avant toute autre langue.
  const near = [...mine, ...list.filter((v) => !mine.includes(v) && lang !== 'ar' && neutral(text(v)))]
  return near.length ? near : list
}
