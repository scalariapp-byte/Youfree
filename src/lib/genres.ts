// Thèmes des films, séries et animés entiers. YouTube ne donne pas le genre :
// films → mots du titre et de la chaîne ; séries et animés → listes tenues à la main.
import { plain, type Aired } from './aired'
import type { Video } from './youtube'

interface Genre {
  key: string
  label: string
  /** Séries de ce thème (nom sans accents ni ponctuation, comme `plain`). */
  names?: string
  /** Mots du titre ou de la chaîne. */
  words?: RegExp
  /** Mots ajoutés aux recherches. */
  ask?: string[]
}
const w = (s: string) => new RegExp(`(?<![\\p{L}\\d])(?:${s})(?![\\p{L}\\d])`, 'iu')

const ANIME: Genre[] = [
  { key: 'shonen', label: 'Shonen', names: 'blue lock;my hero academia;jujutsu kaisen;black clover;dr stone;gachiakuta;black torch;tokyo revengers;attaque des titans;attack on titan;fairy tail;jojo s bizarre;beelzebub;ushio tora;nicky larson;city hunter;food wars;mob psycho;orient;tougen anki;kill blue;marriagetoxin;yu gi oh;olive et tom;captain tsubasa;psyren;days;wistoria;hanako kun;to your eternity;reincarne en slime;blood blockade' },
  { key: 'romance', label: 'Romance', names: 'rent a girlfriend;my dress up darling;shikimori;darling in the franxx;masamune kun;couple of cuckoos;hana kimi;my stepmom s daughter;firefly wedding;love you till your dying day;end this love game;warrior princess and the barbaric king;shirayuki;twilight out of focus;date a live;just because;quintessential quintuplets;yamada kun;yakuza fiance;medaka kuroiwa;alya sometimes;nakamura kun;no freaking way i ll be your lover;watari kun;cute girl in the hero s party;villainess is adored;mmo junkie;girlfriend girlfriend;nagatoro;kaiju girl;ancient magus bride;love of kill;dark moon;requiem of the rose king' },
  { key: 'action', label: 'Action', names: 'jujutsu kaisen;god of high school;noblesse;black torch;gachiakuta;tokyo revengers;attaque des titans;attack on titan;vinland saga;sentenced to be a hero;blood blockade;god eater;terraformars;terra formars;k return of kings;ragna crimson;lycoris recoil;gleipnir;tougen anki;kill blue;marriagetoxin;world s finest assassin;tomb raider king;sabikui bisco;onyx equinox;meiji gekken;my hero academia;black clover;mob psycho;jojo s bizarre;bucchigiri;cobra;orient' },
  { key: 'isekai', label: 'Isekai', names: 'death march;moonlit fantasy;seirei gensouki;tueuse de slime;re zero;reincarne en slime;7th prince;strongest sage;reborn to master;adventurer s daily grind;villainess who goes down;in the land of leadale;next life as a villainess;shield hero;konosuba;world s finest assassin;greatest demon lord;beginning after the end;exiled heavy knight' },
  { key: 'fantasy', label: 'Fantasy', names: 'wistoria;atelier des sorciers;black clover;fairy tail;ancient magus bride;to your eternity;sentenced to be a hero;ragna crimson;fena;pirate princess;raven of the inner palace;dragon maid;agents of the four;magic knight rayearth;sukasuka;new saga;monster meat;a rank party;black cat and a witch;laid off cheat;overgeared;dragon emperor;bye bye earth;famille excentrique;gods games we play;tales of luminaria;kino s journey;sabikui bisco;shield hero;re zero' },
  { key: 'horreur', label: 'Horreur', names: 'junji ito;kaya chan;mirai nikki;death parade;tricornered window;gleipnir;looking for a zombie;hanako kun;terraformars;terra formars;attaque des titans;attack on titan;tomodachi game;in spectre;dark moon;yurei deco' },
  { key: 'comedie', label: 'Comédie', names: 'konosuba;beelzebub;dropkick on my devil;dragon maid;nanbaka;shimoseka;koizumi;tueuse de slime;magical girl boy;yakuza s guide;poco s udon;famille excentrique;kemono friends;yatta;girlfriend girlfriend;nagatoro;bean counter;villainess who goes down;bucchigiri;hanako kun;food wars;nicky larson;city hunter;kill blue' },
  { key: 'sport', label: 'Sport', names: 'blue lock;days;free;free iwatobi;aoashi;yuri on ice;olive et tom;captain tsubasa;kuroko;slam dunk;haikyu' },
  { key: 'sf', label: 'Science-fiction', names: 'dr stone;darling in the franxx;cobra;bodacious space pirates;terraformars;terra formars;blade runner;muv luv;gundam;to be hero x;psyren;god eater;oddtaxi;vanguard;sonic x;akira;yurei deco' },
]
const FILM: Genre[] = [
  { key: 'action', label: 'Action', words: w('action|arts martiaux|mafia|combat|seagal|van damme'), ask: ['action'] },
  { key: 'comedie', label: 'Comédie', words: w('com[ée]dies?|humour'), ask: ['comédie'] },
  { key: 'romance', label: 'Romance', words: w("romance|romantiques?|amour|amoureux|amoureuse"), ask: ['romantique', 'romance amour'] },
  { key: 'horreur', label: 'Horreur', words: w('horreur|horror|[ée]pouvante|zombies?|d[ée]moniaque|hant[ée]e?s?|hanter'), ask: ['horreur', 'épouvante'] },
  { key: 'thriller', label: 'Thriller', words: w('thrillers?|suspense'), ask: ['thriller', 'suspense'] },
  { key: 'sf', label: 'Science-fiction', words: w('science[ -]?fiction|sci-?fi|sf|robots?|extraterrestres?'), ask: ['science fiction'] },
  { key: 'policier', label: 'Policier', words: w('policiers?|polar|crimes?|enqu[êe]te|fbi'), ask: ['policier', 'crime enquête'] },
  { key: 'western', label: 'Western', words: w('westerns?|far west'), ask: ['western'] },
  { key: 'aventure', label: 'Aventure', words: w('aventures?|fantastique|fantasy|fantaisie'), ask: ['aventure', 'fantastique'] },
  { key: 'drame', label: 'Drame', words: w('drames?|dramatique|biopic'), ask: ['drame'] },
  { key: 'guerre', label: 'Guerre', words: w('guerre|soldats?|militaire'), ask: ['guerre'] },
]
const SERIE: Genre[] = [
  { key: 'comedie', label: 'Comédie', names: 'kaamelott;un gars une fille;soda;benny hill;famille katz;des soucis et des hommes;pod et marichou;marie momo', words: w('com[ée]die|sitcom|humour'), ask: ['comédie'] },
  { key: 'policier', label: 'Policier', names: 'lea parker;police de caracteres;colonel rossi;marion lecoq;samira allem;ines garcia;antigone 34;duval;francois pernelle;laviolette;dolmen;72 heures;signature;nicolas le floch;b r i;disparitions;meurtres en;central nuit;deux flics;crime justice;commissaire;dominici;4 garcons dans la nuit', words: w('polici[èe]res?|policiers?|polars?|enqu[êe]tes?'), ask: ['policière'] },
  { key: 'romance', label: 'Romance', names: 'artemisia sanchez;scorpion;mon cote gauche;perle noire;ecoute moi;destins croises;eva luna;secret des roldan;meryem;impardonnable;lien sacre;kumkum bhagya;main dans la main;marimar;barbarita;jeux de dames;abismo de pasion;la diva', words: w('romance|romantique|amour|passions?|novelas?'), ask: ['amour romance'] },
  { key: 'drame', label: 'Drame', names: 'heritieres;sos 18;l accident;port cook;karma;impact;apparences;kakatar;sous le masque;the queen;baabel;niabla;ker nafy;obatanga;belle famille;emprises;virginie;promesses;mere et mensonges;gangaa;krishi;des filles dans le vent;ombre du passe', words: w('drames?|drama|dramatique'), ask: ['drame'] },
  { key: 'historique', label: 'Historique', names: 'riviere esperance;terre violente;cinq soeurs;nicolas le floch;artemisia sanchez;dominici;kaamelott', words: w('historique|[ée]poque'), ask: ['historique'] },
  { key: 'ado', label: 'Ados', names: 'skam;soda;madame la proviseur;spinners;playgame;des filles dans le vent', words: w('lyc[ée]e|ados?'), ask: ['ado lycée'] },
  { key: 'aventure', label: 'Aventure', names: 'robocop;conan;tarzan;aventures des mers du sud;riviere esperance;b r i', words: w('aventures?|fantastique|action'), ask: ['aventure', 'action'] },
]
const ALL: Partial<Record<Aired, Genre[]>> = { anime_yt: ANIME, film_yt: FILM, serie_yt: SERIE }
export const genresOf = (kind: Aired | '') => (kind ? (ALL[kind] ?? []) : []).map(({ key, label }) => [key, label] as const)
const find = (kind: Aired, key: string) => ALL[kind]?.find((g) => g.key === key)

export function hasGenre(kind: Aired, key: string, v: Pick<Video, 'title' | 'channelTitle'>) {
  const g = find(kind, key)
  if (!g) return true
  if (g.words?.test(`${v.title} ${v.channelTitle}`)) return true
  const t = ` ${plain(`${v.title} ${v.channelTitle}`)} `
  return !!g.names?.split(';').some((n) => t.includes(` ${n.trim()} `))
}

const mix = <T,>(l: T[]) => [...l].sort(() => Math.random() - 0.5)
const CINE = ['Boxoffice', 'CINE PRIME', 'CINE PULSE', 'CINE STREAM', '100% CINEMA', 'Ciné Movies', 'ARTE Cinema']
/** Recherches d'un thème. Les noms de séries sont tirés dans un ordre différent à chaque fois. */
export function genreQueries(kind: Aired, key: string): string[] | undefined {
  const g = find(kind, key)
  if (!g) return undefined
  const ask = g.ask ?? []
  if (kind === 'film_yt') return ask.flatMap((a) => [`film complet en français ${a}`, `film ${a} complet vf`, `téléfilm français complet ${a} Stream TV`, `Films & Séries ${a} film complet`, ...mix(CINE).slice(0, 5).map((c) => `${c} film complet ${a}`)])
  const names = mix((g.names ?? '').split(';').map((n) => n.trim()))
  if (kind === 'serie_yt') return [...ask.flatMap((a) => [`série ${a} épisode 1 en français`, `série ${a} française complète`]), ...names.map((n) => `${n} épisode 1 série`)]
  return names.map((n) => `${n} épisode 1 Crunchyroll`)
}
