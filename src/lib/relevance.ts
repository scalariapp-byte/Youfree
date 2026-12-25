// Précision de la recherche : YouTube mélange les vidéos demandées et des vidéos « du même genre ».
// Ici on vérifie que chaque partie de la recherche est bien présente, et on met ces vidéos en premier.
import type { Video } from './youtube'

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/œ/g, 'oe')
    .replace(/🆚/gu, ' vs ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
// Mots qui ne disent rien du sujet (gardés à l'intérieur d'un nom : « all for one », « le roi lion »).
const EMPTY = new Set('le la les l un une des de du d et en au aux a the of and to in on for pour par avec sur dans ce cet cette ces mon ma mes ton ta tes son sa ses que qui est video videos short shorts youtube vf vostfr hd'.split(' '))
const VS = /\s+(?:vs\.?|versus|contre)\s+/i

export interface Wanted {
  /** Chaque partie doit être présente. Plusieurs mots = un nom (« all for one »). */
  parts: string[][]
  versus: boolean
  /** Duel ou guillemets : tout doit y être. */
  strict: boolean
}
export function parseQuery(q: string): Wanted {
  const quoted = [...q.matchAll(/"([^"]+)"/g)].map((m) => plain(m[1]).split(' ')).filter((w) => w[0])
  const rest = q.replace(/"[^"]*"/g, ' ').replace(/#/g, ' ').trim()
  const sides = rest.split(VS).map(plain).filter(Boolean)
  if (sides.length > 1) return { parts: [...quoted, ...sides.map((s) => s.split(' '))], versus: true, strict: true }
  const words = plain(rest).split(' ').filter(Boolean)
  const key = words.filter((w) => !EMPTY.has(w))
  return { parts: [...quoted, ...(key.length ? key : words).map((w) => [w])], versus: false, strict: quoted.length > 0 }
}

/** Au plus une faute de frappe (lettre ajoutée, oubliée, changée ou inversée). */
export function near(a: string, b: string) {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 4 || Math.max(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1 || /^\d+$/.test(a)) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1)
}
const ROMAN: Record<string, string> = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' }
const same = (w: string, t: string) => near(w, t) || (ROMAN[t] ?? t) === (ROMAN[w] ?? w) || (w.length > 3 && (t === w + 's' || w === t + 's' || t === w + 'x'))

/** Part présente : 1 = le nom complet à la suite, moins si les mots sont éparpillés. */
function partScore(part: string[], words: string[], glued: string) {
  for (let i = 0; i + part.length <= words.length; i++) if (part.every((w, k) => same(w, words[i + k]))) return 1
  const one = part.join('')
  // Mots collés : « #allforone », « OnePiece ».
  if (one.length > 3 && glued.includes(one) && (part.length > 1 || words.some((w) => w.includes(one) && w.length > one.length + 1))) return part.length > 1 ? 1 : 0.9
  if (part.length < 2) {
    // Sigle : « gta » = « Grand Theft Auto ».
    if (one.length < 3 || one.length > 5 || !/^[a-z]+$/.test(one)) return 0
    const first = words.map((w) => w[0]).join('')
    return first.includes(one) ? 0.95 : 0
  }
  const got = part.filter((w) => !EMPTY.has(w) && words.some((t) => same(w, t))).length
  return (0.5 * got) / part.filter((w) => !EMPTY.has(w)).length || 0
}

/** De 0 à 1 : ce que la vidéo contient de la recherche. 1 = tout y est. */
export function relevance(q: Wanted, v: Pick<Video, 'title' | 'channelTitle' | 'description'>) {
  if (!q.parts.length) return 1
  const read = (s: string) => {
    const w = plain(s).split(' ')
    return [w, w.join('')] as const
  }
  const [title, tg] = read(v.title)
  const [all, ag] = read(`${v.title} ${v.channelTitle} ${v.description?.slice(0, 300) ?? ''}`)
  let sum = 0
  for (const p of q.parts) sum += Math.max(partScore(p, title, tg), 0.9 * partScore(p, all, ag))
  return sum / q.parts.length
}
/** Toutes les parties présentes (recherche longue, 5 mots et plus : une peut manquer). */
export const isExact = (q: Wanted, score: number) => score >= (!q.versus && q.parts.length >= 5 ? 0.7 : 0.89)

/** « A vs B » écrit tel quel dans le titre (dans un sens ou dans l'autre). */
function duel(q: Wanted, title: string) {
  const sides = plain(title).split(/ (?:vs|versus|contre) /)
  const has = (p: string[], s: string) => partScore(p, s.split(' '), s.replace(/ /g, '')) >= 0.9
  const [a, b] = q.parts.slice(-2)
  return sides.some((s, i) => i + 1 < sides.length && ((has(a, s) && has(b, sides[i + 1])) || (has(b, s) && has(a, sides[i + 1]))))
}
/**
 * Duel ou mots entre guillemets : vidéos exactes d'abord, le duel écrit tel quel tout en haut.
 * Autres recherches : l'ordre de YouTube compte, une vidéo hors sujet descend de quelques places.
 */
export function rank(q: Wanted, list: Video[]) {
  return list
    .map((v) => ({ v, s: relevance(q, v) }))
    .map((x, i) => {
      const exact = isExact(q, x.s)
      return { ...x, exact, k: q.strict ? (exact ? (q.versus && duel(q, x.v.title) ? -3 : -2) : -x.s) * 1e4 + i : i + (1 - x.s) * 8 }
    })
    .sort((a, b) => a.k - b.k)
    .map((x) => ({ ...x.v, exact: x.exact }))
}

/** Autres façons de demander la même chose, pour aller chercher les vidéos exactes que YouTube cache plus loin. */
export function rephrase(q: string): string[] {
  const w = parseQuery(q)
  if (w.parts.length < 2 || /"/.test(q)) return []
  if (w.versus) {
    const s = w.parts.map((p) => p.join(' '))
    return [s.map((x) => `"${x}"`).join(' '), `"${s.join(' vs ')}"`, [...s].reverse().join(' vs ')]
  }
  return w.parts.length <= 4 ? [w.parts.map((p) => `"${p[0]}"`).join(' ')] : []
}
