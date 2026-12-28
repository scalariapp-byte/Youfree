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
    // « (AI ANIME BATTLE) », « [IA] » ; « j'ai animé » n'en est pas.
    "(?<![a-z0-9'’])ai (anime|battle|fight|versus|vs|edit|trailer|remake|version|recreat\\w+|made|short|clip)s?\\b",
    "[(\\[][^)\\]]*(?<![a-z0-9'’-])(ai|ia)(?![a-z0-9'’-])[^)\\]]*[)\\]]",
    // Faux morceaux et fausses bandes-annonces : presque toujours faits par IA.
    '\\bfan.?made\\b|\\bfaite? par (un|des) fans?\\b|\\b(concept|fake) (trailer|song)\\b',
    '\\b(ai|ia) (generated|genere|cover|version|remix|fan)|\\b(cover|reprise|version|voix|remix) (par |by )?(ia|ai)\\b',
    '\\b(text|texte) (to|en) (video|speech)\\b',
  ].join('|'),
  'i',
)
// « J'ai testé » n'est pas une chaîne IA.
const AI_CHANNEL = /(?<![\p{L}\p{N}_'’])(ai|ia)(?![\p{L}\p{N}_])|\b(sora|veo|midjourney|suno)\b|\bai(studio|art|music|tales|stories|films?|toons?|vids?)\b/iu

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
// Sans le caractère invisible U+FE0F : il comptait chaque ❤️ comme un emoji choc.
const BAIT_EMOJI = /[😱🤯😳😨🚨\u26A0💀😮\u203C\u2049]/gu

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

/**
 * Vidéos qui humilient, insultent ou rabaissent quelqu'un, harcèlement, discrimination
 * (racisme, sexisme, homophobie…), y compris les « clashs » et compilations de moqueries.
 */
const HATE = new RegExp(
  [
    '\\bhumili(e|ee|es|ees|er|ant|ante|ation|ations|ated|ating|ates|ate)\\b',
    '\\bse (fait|font|faire) (humilier|detruire|demonter|ridiculiser|clasher|recadrer|lyncher|insulter|afficher)\\b',
    '\\b(ridiculise|ridiculisee|demonte|detruit|clashe|recadre|lynche)s? (en direct|en live|par|devant)\\b',
    '\\bremis(e|es)? a (sa|leur) place\\b',
    '\\b(gets?|got|getting) (owned|destroyed|humiliated|roasted|clowned|ratioed|exposed|bullied)\\b',
    '\\b(owns?|destroys?|humiliates?|roasts?|clowns?|mocks?|bull(y|ies)|insults?) (a |an |this |the )?(karen|feminist|liberal|conservative|woke|vegan|fat|ugly|girl|woman|man|kid|student|homeless|beggar)\\b',
    '\\b(se moque(nt)? de|moquerie|moqueries|harcele|harcelee|harcelement|cyberharcelement|bullying|cyberbullying|body ?shaming|fat ?shaming|slut ?shaming)\\b',
    '\\b(cringe|fail|loser|karen|idiot|stupid|clochard|cassos|beauf)s? (compilation|compil|du jour|of the day)\\b',
    '\\b(les gens|people) (les plus|the most) (betes|stupides|cons|debiles|moches|dumb|stupid|ugly)\\b',
    '\\b(pathetique|pitoyable|minable|debile|abruti|attarde|clochard)s? (en|se|qui|devant)\\b',
    '\\b(insulte|insultes|insulting|clash|clashs|clashes) (un|une|des|le|la|les|son|sa|ses|a|the|his|her)\\b',
    '\\b(raciste|racisme|racist|racism|sexiste|sexisme|sexist|homophobe|homophobie|homophobic|transphobe|transphobie|transphobic|misogyne|misogynie|misogyn(y|ist)|misandre|islamophobe|islamophobie|antisemite|antisemitisme|antisemitic|xenophobe|xenophobie|xenophobic|suprematiste|supremacist|white power|nazi|neo.?nazi)\\b',
    '\\bles (arabes|noirs|blancs|juifs|musulmans|chretiens|femmes|hommes|gays|homos|trans|migrants|immigres|roms|gitans|asiatiques|chinois|africains|feministes) (sont|c.?est|ne (sont|savent|peuvent)|doivent|devraient|nous)\\b',
    '\\b(women|blacks|whites|jews|muslims|gays|immigrants|migrants|feminists) (are|should|can.?t|don.?t deserve)\\b',
    '\\b(pranks?|cameras? cachees?) (humiliant|mechant|degueulasse|qui tourne mal sur un sdf)\\b',
  ].join('|'),
  'i',
)

/** Politique, élections, propagande, complotisme, guerres et chaînes d'opinion. */
const POLITICS = new RegExp(
  [
    '\\b(politique|politiques|politicien|politiciens|politics|political|politician|geopolitique|geopolitics)\\b',
    '\\b(election|elections|presidentielle|presidentielles|legislatives|municipales|europeennes|referendum|primaires? (a|de) (la |l.)?(gauche|droite|socialiste|ecologiste|democrate|republicaine)|campagne electorale|electoral|midterms?|ballot)\\b',
    '\\b(gouvernement|ministre|premier ministre|depute|deputes|deputee|senat|senateur|assemblee nationale|elysee|matignon|parlement|congress|congressman|senator|parliament|white house|maison blanche|kremlin)\\b',
    '\\b(macron|le pen|bardella|melenchon|zemmour|marion marechal|attal|retailleau|darmanin|ciotti|glucksmann|hollande|sarkozy|trump|biden|kamala|harris|obama|vance|desantis|poutine|putin|zelensky|netanyahou|netanyahu|erdogan|xi jinping|orban|milei|meloni)\\b',
    '\\b(rassemblement national|front national|la france insoumise|lfi|nupes|nouveau front populaire|reconquete|les republicains|eelv|maga|gop|democrats?|republicans?|democrates|tories|labour party)\\b',
    '\\b(la gauche|la droite) (francaise|radicale|republicaine|au pouvoir|identitaire)\\b',
    '\\b(gauche contre droite|droite contre gauche|gauche et droite|droite et gauche)\\b',
    '\\b(extreme droite|extreme gauche|gauchiste|gauchistes|facho|fachos|fasciste|fascistes|fascism|communiste|communism|islamo.?gauchiste|wokisme|woke|anti.?woke|liberals?|conservatives?|leftists?|right.?wing|left.?wing)\\b',
    '\\b(propagande|propaganda|desinformation|disinformation|complot|complotiste|conspiration|conspiracy|grand remplacement|great replacement|nouvel ordre mondial|new world order|deep state|etat profond|illuminati|reptiliens?|plandemi[ce]|qanon)\\b',
    '\\b(manifestation|manifestations|manif|greve generale|gilets jaunes|emeutes|riots?|protest(ers)?) (contre|against|a paris|en france|police)\\b',
    '\\b(guerre en ukraine|ukraine war|guerre israel|israel.?hamas|gaza|hamas|hezbollah|palestine|conflit israelo|cisjordanie|west bank)\\b',
    '\\b(reforme des retraites|loi immigration|immigration massive|mass immigration|avortement|abortion|pro.?life|pro.?choice|gun control)\\b',
    '\\b(debat|debate) (presidentiel|presidential|politique|televise)\\b',
    '#(politique|politics|election|trump|macron|maga|propagande|gaza|woke)\\b',
  ].join('|'),
  'i',
)
/** Chaînes d'info en continu et médias d'opinion. */
const POLITICS_CHANNEL = /\b(cnews|bfm ?tv|bfm|lci|franceinfo|france info|france 24|fox news|msnbc|cnn|rt france|russia today|sputnik|valeurs actuelles|sud radio|livre noir|frontieres|le media|blast|europe 1|public senat|lcp|politico|the young turks|daily wire|breitbart|newsmax|ben shapiro|tucker carlson|alex jones|infowars)\b/i

const textOf = (v: Pick<Video, 'title' | 'channelTitle' | 'description'>) => fold(` ${v.title} ${v.channelTitle ?? ''} ${(v.description ?? '').slice(0, 300)} `)

export const isHateful = (v: Pick<Video, 'title' | 'channelTitle' | 'description'>) => HATE.test(textOf(v))
export const isPolitical = (v: Pick<Video, 'title' | 'channelTitle' | 'description'>) => POLITICS.test(textOf(v)) || POLITICS_CHANNEL.test(fold(v.channelTitle ?? ''))

// Minecraft et Roblox : le jeu lui-même (survie, constructions, tutos) n'est pas réservé aux enfants.
// Seules les petites histoires jouées avec ses personnages le sont : « 1er jour à l'école des monstres », « 100 jours en tant que bébé requin ».
const GAME = '\\b(minecraft|roblox)\\b'
const STORY = [
  '\\b(jours?|days?|dias?) (en tant que|dans la peau d|as an? |como (un|una|uma?) )',
  '\\b(ecole|creche|maternelle|school|escuela|escola|kindergarten|daycare|preschool)\\b',
  '\\b(bebes?|baby|babies|maman|papa|mommy|daddy|ma famille|famille de|family|familia|enceinte|pregnant|embarazada|gravida|orphelin|adopted?|adoptee?s?|petite? copine?|girlfriend|boyfriend|novia|amoureu(x|se)|crush|princesses?|sirenes?|mermaids?|licornes?|unicorns?)\\b',
  '\\b(noobs? (vs|contre)|(riche|rich|rico) (vs|contre|ou|or|o) (pauvre|poor|pobre)|(garcon|boy|fille|girl)s? (vs|contre))\\b',
  '\\b(transformee?s? en|turned into|convertid[oa] en|je me transforme|monstres? (marins?|mignons?|gentils?)|monster school)\\b',
].join('|')
const gameRe = new RegExp(GAME, 'i')
const storyRe = new RegExp(STORY, 'i')
const ROBLOX = /\broblox\b/i

/** Jeux et univers des vidéos pour enfants : reconnus aussi dans le début de la description. */
const KIDS_WORLD = new RegExp(
  [
    '\\b(brookhaven|grow a garden|adopt me|toca (boca|life|world)|gacha (life|club)|among us)\\b',
    '\\b(brain ?rots?|skibidi|tralalero|tung tung|bombardi[rl]o|speakerman|tv ?man|titan (tv|speaker|camera))\\b',
    '\\b(poppy playtime|huggy wuggy|garten of banban|rainbow friends|digital circus|sprunki|catnap)\\b',
    '\\b(peppa pig|paw patrol|pat.?patrouille|cocomelon|baby shark|bluey|pyjamasques|pj masks|t.?choupi|masha (et|and)|miraculous ladybug|babybus|pinkfong|blippi|vlad (and|et|y) niki|like nastya|diana and roma|ryan.?s world|swan the voice|kids diana show)\\b',
  ].join('|'),
  'i',
)
const KIDS = /\b(pour (les )?(enfants?|petits|bebes?|tout.?petits)|for (kids|children|toddlers)|para (ninos|criancas)|per bambini|fur kinder|kids|toddlers?|comptines?|nursery rhymes?|canciones infantiles|jouets|toys|juguetes|brinquedos|poupees?|pate a modeler|play.?doh|squishy|squishies|dessins? animes? (enfants?|pour))\b/i
export const isKids = (v: Pick<Video, 'title' | 'channelTitle' | 'description'>, roblox = false) =>
  KIDS_WORLD.test(textOf(v)) ||
  (gameRe.test(textOf(v)) && storyRe.test(fold(v.title))) ||
  // Roblox : gardé seulement s'il est dans les centres d'intérêt.
  (!roblox && ROBLOX.test(textOf(v))) ||
  // « WB Kids », « Disney Kids » : Tom et Jerry ou Lilo et Stitch, pas des comptines.
  KIDS.test(fold(`${v.title} ${v.channelTitle ?? ''}`).replace(/\b(wb|disney|dc) kids\b/g, ' '))

/** Les mêmes filtres pour les pages de TikTok, Instagram et Facebook (voir social.js) : une seule liste de mots pour toute l'appli. */
export function filterSources(s: { hideAI?: boolean; hideClickbait?: boolean; hideHate?: boolean; hidePolitics?: boolean; hideKids?: boolean; interests?: string[] }) {
  const words: string[] = []
  if (s.hideAI) words.push(AI.source)
  if (s.hideHate) words.push(HATE.source)
  if (s.hidePolitics) words.push(POLITICS.source, POLITICS_CHANNEL.source)
  if (s.hideKids) words.push(KIDS_WORLD.source, KIDS.source, `(?=[\\s\\S]*(?:${GAME}))[\\s\\S]*(?:${STORY})`, ...(s.interests?.includes('g_roblox') ? [] : [ROBLOX.source]))
  return { words, bait: s.hideClickbait ? BAIT.source : '', ai: !!s.hideAI }
}
