// Thèmes des films, séries et animés entiers. YouTube ne donne pas le genre :
// films → mots du titre et de la chaîne ; séries et animés → listes tenues à la main.
import { plain, type Aired } from './aired'
import { showOf } from './shows'
import type { Video } from './youtube'

interface Genre {
  key: string
  label: string
  /** Mots du titre ou de la chaîne. */
  words?: RegExp
  /** Mots ajoutés aux recherches. */
  ask?: string[]
}
const w = (s: string) => new RegExp(`(?<![\\p{L}\\d])(?:${s})(?![\\p{L}\\d])`, 'iu')

/** Une œuvre par ligne, avec tous ses thèmes. Noms sans accents ni ponctuation (comme `plain`). */
const ANIME_LIST = `
mysterieuses cites d or: retro fantasy sf
moomins: retro quotidien fantasy
remi sans famille: retro quotidien
cobra: retro
nicky larson: retro
city hunter: retro
ushio tora: retro
olive et tom: retro
yu gi oh duel monsters: retro
sonic x: retro
bakugan battle brawlers: retro
beyblade metal: retro
cardcaptor sakura: retro
bakugan: action sf
beyblade: sport action
blue lock: shonen sport
my hero academia: shonen action sf
jujutsu kaisen: shonen action horreur fantasy
black clover: shonen action fantasy comedie
dr stone: shonen sf comedie
gachiakuta: shonen action fantasy
black torch: shonen action fantasy
tokyo revengers: shonen action mystere
attaque des titans: shonen action horreur fantasy mystere
attack on titan: shonen action horreur fantasy mystere
fairy tail: shonen action fantasy comedie
jojo s bizarre: shonen action mystere
beelzebub: shonen action comedie
ushio tora: shonen action horreur fantasy
nicky larson: shonen action comedie
city hunter: shonen action comedie
food wars: shonen comedie quotidien
mob psycho: shonen action comedie
orient: shonen action fantasy
tougen anki: shonen action fantasy
kill blue: shonen action comedie
marriagetoxin: shonen action romance comedie
yu gi oh: shonen fantasy
olive et tom: shonen sport
captain tsubasa: shonen sport
psyren: shonen action sf mystere
days: shonen sport
wistoria: shonen action fantasy
hanako kun: shonen comedie horreur mystere
to your eternity: shonen fantasy
reincarne en slime: shonen isekai fantasy action
blood blockade: shonen action fantasy comedie
demon slayer: shonen action horreur fantasy
kimetsu: shonen action horreur fantasy
one piece: shonen action comedie fantasy
naruto: shonen action
bleach: shonen action fantasy
hunter x hunter: shonen action fantasy
detective conan: shonen mystere
kuroko: shonen sport
slam dunk: shonen sport comedie
haikyu: shonen sport
fire force: shonen action fantasy
rent a girlfriend: shonen romance comedie
my dress up darling: romance comedie quotidien
shikimori: shonen romance comedie quotidien
darling in the franxx: romance sf action
masamune kun: shonen romance comedie
couple of cuckoos: shonen romance comedie
hana kimi: romance comedie
my stepmom s daughter: romance comedie
firefly wedding: romance
love you till your dying day: romance fantasy action
end this love game: romance comedie
barbaric king: romance fantasy comedie
shirayuki: romance fantasy
twilight out of focus: romance quotidien
date a live: romance action sf comedie
just because: romance quotidien
quintessential quintuplets: shonen romance comedie
yamada kun: shonen romance comedie fantasy
yakuza fiance: romance action
medaka kuroiwa: shonen romance comedie
alya sometimes: romance comedie
nakamura kun: romance comedie quotidien
no freaking way i ll be your lover: romance comedie
watari kun: romance comedie
cute girl in the hero s party: romance fantasy comedie
villainess is adored: romance isekai fantasy
mmo junkie: romance comedie quotidien
girlfriend girlfriend: shonen romance comedie
nagatoro: romance comedie quotidien
kaiju girl: romance comedie fantasy
ancient magus bride: romance fantasy
love of kill: romance action mystere
dark moon: romance horreur fantasy
requiem of the rose king: romance fantasy
let s play: romance comedie
please excuse my younger brothers: romance comedie quotidien
goodbye lara: romance fantasy
god of high school: action fantasy
noblesse: action fantasy
vinland saga: action
sentenced to be a hero: action fantasy
god eater: action sf fantasy
terraformars: action sf horreur
terra formars: action sf horreur
k return of kings: action fantasy
ragna crimson: shonen action fantasy
lycoris recoil: action comedie quotidien
gleipnir: action horreur mystere
world s finest assassin: isekai action fantasy
tomb raider king: action fantasy
sabikui bisco: action fantasy sf
onyx equinox: action fantasy
meiji gekken: action mystere
bucchigiri: action comedie fantasy
cobra: action sf comedie
death march: isekai fantasy comedie
moonlit fantasy: isekai fantasy comedie action
seirei gensouki: isekai fantasy action romance
tueuse de slime: isekai fantasy comedie quotidien
re zero: isekai fantasy mystere horreur
7th prince: isekai fantasy comedie
strongest sage: isekai fantasy action
reborn to master: isekai fantasy action
adventurer s daily grind: isekai fantasy quotidien
villainess who goes down: isekai fantasy comedie romance
in the land of leadale: isekai fantasy quotidien
next life as a villainess: isekai romance comedie fantasy
shield hero: isekai fantasy action
konosuba: isekai fantasy comedie
greatest demon lord: isekai fantasy comedie
beginning after the end: isekai fantasy action
exiled heavy knight: isekai fantasy action
one final thing: fantasy action comedie romance
banished court magician: fantasy action
atelier des sorciers: fantasy
pirate princess: fantasy action mystere
raven of the inner palace: fantasy mystere
dragon maid: comedie fantasy quotidien
agents of the four: fantasy romance
magic knight rayearth: isekai fantasy action
sukasuka: fantasy romance
new saga: fantasy action
monster meat: fantasy romance comedie
a rank party: fantasy action
black cat and a witch: fantasy comedie
laid off cheat: fantasy comedie
overgeared: fantasy action comedie
dragon emperor: fantasy romance comedie
bye bye earth: fantasy action
famille excentrique: fantasy comedie quotidien
gods games we play: fantasy comedie
tales of luminaria: fantasy action
kino s journey: fantasy quotidien
junji ito: horreur mystere
kaya chan: horreur comedie
mirai nikki: shonen horreur mystere action
death parade: horreur mystere
tricornered window: horreur mystere
looking for a zombie: horreur comedie
tomodachi game: shonen horreur mystere
in spectre: mystere romance fantasy horreur
yurei deco: sf mystere
dropkick on my devil: comedie fantasy quotidien
nanbaka: comedie action
shimoseka: comedie sf
koizumi: comedie quotidien
magical girl boy: comedie fantasy
magical girl ore: comedie fantasy romance
yakuza s guide: comedie quotidien
poco s udon: comedie quotidien fantasy
kemono friends: comedie fantasy quotidien
yatta: comedie sf action
bean counter: isekai comedie fantasy romance
free: sport comedie quotidien
aoashi: sport
yuri on ice: sport romance comedie
salaryman s club: sport quotidien
umamusume: sport comedie
bodacious space pirates: sf comedie action
blade runner: sf action mystere
muv luv: sf action
gundam: sf action romance
to be hero x: sf action comedie
the fable: action comedie
oddtaxi: mystere comedie
sonic x: sf action comedie
girly air force: sf action
battle game in 5 seconds: action mystere
classroom of the elite: mystere quotidien
carnets de l apothicaire: mystere comedie
apothecary diaries: mystere comedie
holmes of kyoto: mystere romance quotidien
laid back camp: quotidien comedie
island: romance mystere sf`
const SERIE_LIST = `
kaamelott: comedie historique
un gars une fille: comedie romance
soda: comedie ado
benny hill: comedie
famille katz: comedie drame
des soucis et des hommes: comedie drame romance
pod et marichou: comedie romance
marie momo: comedie
lea parker: policier aventure
police de caracteres: policier comedie
antigone 34: policier drame
colonel rossi: policier
samira allem: policier
ines garcia: policier
marion lecoq: policier
francois pernelle: policier
duval: policier drame
laviolette: policier
dolmen: policier drame aventure
72 heures: policier drame
signature: policier drame
nicolas le floch: policier historique aventure
b r i: policier aventure drame
disparitions: policier drame
meurtres en: policier drame
central nuit: policier drame
deux flics: policier drame
crime justice: policier drame
commissaire: policier
dominici: policier historique drame
4 garcons dans la nuit: policier drame
artemisia sanchez: romance historique drame
scorpion: romance drame
mon cote gauche: romance drame
perle noire: romance drame
ecoute moi: romance drame
destins croises: romance drame
eva luna: romance drame
secret des roldan: romance drame
meryem: romance drame policier
impardonnable: romance drame
lien sacre: romance drame
kumkum bhagya: romance drame
ivresse de l amour: romance drame
sauvee par l amour: romance drame
eclats de vie: romance drame
oeuvre du destin: romance drame
main dans la main: romance drame
marimar: romance drame
barbarita: romance drame
jeux de dames: romance drame
abismo de pasion: romance drame
la diva: romance drame
choix de l amour: romance drame
gangaa: drame romance
krishi: drame romance
ombre du passe: drame romance
des filles dans le vent: drame ado romance
heritieres: drame historique
sos 18: drame
l accident: drame
port cook: drame
karma: drame romance
impact: drame
apparences: drame
kakatar: drame
sous le masque: drame
the queen: drame policier
baabel: drame
niabla: drame
ker nafy: drame
obatanga: drame policier
belle famille: drame comedie
emprises: drame
virginie: drame
promesses: drame
mere et mensonges: drame
coups de la vie: drame
secret des bagayoko: drame
riviere esperance: historique drame aventure romance
terre violente: historique drame aventure
cinq soeurs: drame historique romance
skam: ado drame romance
madame la proviseur: ado drame
spinners: ado drame
playgame: ado drame
robocop: aventure policier
conan: aventure
tarzan: aventure
aventures des mers du sud: aventure historique`
const table = (s: string) =>
  s.trim().split('\n').map((l) => {
    const [name, genres] = l.split(': ')
    return { name, genres: genres.split(' ') }
  })
const LISTS: Partial<Record<Aired, ReturnType<typeof table>>> = { anime_yt: table(ANIME_LIST), serie_yt: table(SERIE_LIST) }

/** Vieux animés publiés en entier par une chaîne officielle. */
const RETRO = ['Les mystérieuses cités d’or officielle épisode', 'Rémi sans famille Nobody’s Boy Remi TMS', 'Olive et Tom officiel épisode', 'Les Moomins années 90 épisode ZeeKay Animals', 'Nicky Larson épisode 1 Crunchyroll Extras FR', 'Cobra épisode 1 Crunchyroll Extras FR', 'Yu-Gi-Oh! Duel Monsters épisode VF ADN', 'BEYBLADE METAL FUSION chaîne officielle', 'BAKUGAN Battle Brawlers chaîne officielle épisode', 'Sonic X TMS épisode', 'Ushio et Tora Crunchyroll épisode 1']
const ANIME: Genre[] = (
  [
    ['shonen', 'Shonen'],
    ['romance', 'Romance'],
    ['action', 'Action'],
    ['isekai', 'Isekai'],
    ['fantasy', 'Fantasy'],
    ['horreur', 'Horreur'],
    ['comedie', 'Comédie'],
    ['mystere', 'Mystère'],
    ['sport', 'Sport'],
    ['sf', 'Science-fiction'],
    ['quotidien', 'Tranche de vie'],
    ['retro', 'Classiques'],
  ] as const
).map(([key, label]) => ({ key, label, ...(key === 'retro' && { ask: RETRO }) }))
const FILM: Genre[] = [
  { key: 'action', label: 'Action', words: w('action|arts martiaux|mafia|combats?|seagal|van damme|vengeance|mercenaires?|commandos?|braquage|gangs?|cartel'), ask: ['action'] },
  { key: 'comedie', label: 'Comédie', words: w('com[ée]dies?|humour'), ask: ['comédie'] },
  { key: 'romance', label: 'Romance', words: w("romance|romantiques?|amour|amoureux|amoureuse"), ask: ['romantique', 'romance amour'] },
  { key: 'horreur', label: 'Horreur', words: w('horreur|horror|[ée]pouvante|zombies?|d[ée]mons?|d[ée]moniaques?|exorcis\\w+|vampires?|possession|satani\\w+|mal[ée]fique|fant[ôo]mes?|hant[ée]e?s?|hanter'), ask: ['horreur', 'épouvante'] },
  { key: 'thriller', label: 'Thriller', words: w('thrillers?|suspense|tueurs?|tueuse|kidnapp\\w+|enl[èe]vement|otages?|meurtri[èe]re?s?|traqu[ée]e?s?|psychopathe'), ask: ['thriller', 'suspense'] },
  { key: 'sf', label: 'Science-fiction', words: w('science[ -]?fiction|sci-?fi|sf|robots?|extraterrestres?|aliens?|futuriste|apocalypse|post-apo\\w*'), ask: ['science fiction'] },
  { key: 'policier', label: 'Policier', words: w('policiers?|polar|crimes?|criminel\\w*|enqu[êe]tes?|fbi|flics?|inspecteur|d[ée]tective|meurtres?'), ask: ['policier', 'crime enquête'] },
  { key: 'western', label: 'Western', words: w('westerns?|far west'), ask: ['western'] },
  { key: 'aventure', label: 'Aventure', words: w('aventures?|fantastique|fantasy|fantaisie|l[ée]gendes?|dragons?|tr[ée]sors?|pirates?|survie'), ask: ['aventure', 'fantastique'] },
  { key: 'drame', label: 'Drame', words: w('drames?|dramatique|biopic|histoire vraie|faits r[ée]els'), ask: ['drame'] },
  { key: 'guerre', label: 'Guerre', words: w('guerres?|soldats?|militaires?|nazis?|bataille'), ask: ['guerre'] },
]
const SERIE: Genre[] = [
  { key: 'comedie', label: 'Comédie', words: w('com[ée]die|sitcom|humour'), ask: ['comédie'] },
  { key: 'policier', label: 'Policier', words: w('polici[èe]res?|policiers?|polars?|enqu[êe]tes?'), ask: ['policière'] },
  { key: 'romance', label: 'Romance', words: w('romance|romantique|amour|passions?|novelas?'), ask: ['amour romance'] },
  { key: 'drame', label: 'Drame', words: w('drames?|drama|dramatique'), ask: ['drame'] },
  { key: 'historique', label: 'Historique', words: w('historique|[ée]poque'), ask: ['historique'] },
  { key: 'ado', label: 'Ados', words: w('lyc[ée]e|ados?'), ask: ['ado lycée'] },
  { key: 'aventure', label: 'Aventure', words: w('aventures?|fantastique|action'), ask: ['aventure', 'action'] },
]
const ALL: Partial<Record<Aired, Genre[]>> = { anime_yt: ANIME, film_yt: FILM, serie_yt: SERIE }
export const genresOf = (kind: Aired | '') => (kind ? (ALL[kind] ?? []) : []).map(({ key, label }) => [key, label] as const)
const find = (kind: Aired, key: string) => ALL[kind]?.find((g) => g.key === key)

/** Tous les thèmes d'une vidéo (souvent plusieurs), dans l'ordre des boutons. */
export function genreKeys(kind: Aired, v: Pick<Video, 'title' | 'channelId' | 'channelTitle'>): string[] {
  const text = `${v.title} ${v.channelTitle}`
  const list = LISTS[kind]
  const name = list ? ` ${plain(showOf(v))} ` : ''
  const title = ` ${plain(v.title)} `
  // Un nom d'un seul mot (« Days », « Impact ») doit être celui de la série ; plus long, il peut être n'importe où dans le titre.
  const of = new Set(list?.filter((x) => name.includes(` ${x.name} `) || (x.name.includes(' ') && title.includes(` ${x.name} `))).flatMap((x) => x.genres))
  return (ALL[kind] ?? []).filter((g) => of.has(g.key) || g.words?.test(text)).map((g) => g.key)
}
export const hasGenre = (kind: Aired, key: string, v: Pick<Video, 'title' | 'channelId' | 'channelTitle'>) => !find(kind, key) || genreKeys(kind, v).includes(key)
/** « Shonen, Action, Horreur » pour une vidéo ou tous les épisodes d'une série. */
export function genreText(kind: Aired, videos: Video[]) {
  const has = new Set(videos.flatMap((v) => genreKeys(kind, v)))
  return (ALL[kind] ?? []).filter((g) => has.has(g.key)).map((g) => g.label).join(', ')
}

const mix = <T,>(l: T[]) => [...l].sort(() => Math.random() - 0.5)
const CINE = ['Boxoffice', 'CINE PRIME', 'CINE PULSE', 'CINE STREAM', '100% CINEMA', 'Ciné Movies', 'ARTE Cinema']
/** Recherches d'un thème. Les noms de séries sont tirés dans un ordre différent à chaque fois. */
export function genreQueries(kind: Aired, key: string): string[] | undefined {
  const g = find(kind, key)
  if (!g) return undefined
  const ask = g.ask ?? []
  if (kind === 'film_yt') return ask.flatMap((a) => [`film complet en français ${a}`, `film ${a} complet vf`, `téléfilm français complet ${a} Stream TV`, `Films & Séries ${a} film complet`, ...mix(CINE).slice(0, 5).map((c) => `${c} film complet ${a}`)])
  const names = mix((LISTS[kind] ?? []).filter((x) => x.genres.includes(key)).map((x) => x.name))
  if (kind === 'serie_yt') return [...ask.flatMap((a) => [`série ${a} épisode 1 en français`, `série ${a} française complète`]), ...names.map((n) => `${n} épisode 1 série`)]
  if (key === 'retro') return ask
  // Nom d'un seul mot (« Free », « Days ») : trop vague sans préciser la chaîne et la version.
  return names.flatMap((n) => (n.includes(' ') ? [`${n} épisode 1 Crunchyroll`] : [`${n} épisode 1 Crunchyroll`, `${n} Épisode 1 vostfr Crunchyroll Extras FR`]))
}
