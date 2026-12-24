// Traduction automatique (service public de Google Traduction, appelé par le téléphone).
// Textes regroupés par lots (peu de requêtes), cache persistant, pause automatique si Google limite (429).
import { localFetch } from './nativeFetch'
import { log } from './log'

const KEY = 'youfree:trc'
const cache: Record<string, string> = (() => {
  try {
    const c: Record<string, string> = JSON.parse(localStorage.getItem(KEY) || '{}')
    // Anciennes versions : des échecs étaient gardés comme des traductions (texte identique) ; on les oublie une fois.
    if (!localStorage.getItem('youfree:trv')) {
      for (const k of Object.keys(c)) if (k.endsWith(c[k])) delete c[k]
      localStorage.removeItem('youfree:tr')
      localStorage.setItem('youfree:trv', '2')
    }
    return c
  } catch {
    return {}
  }
})()
let pausedUntil = 0
let saveT: number | undefined
const persist = () => {
  clearTimeout(saveT)
  saveT = window.setTimeout(() => {
    try {
      const k = Object.keys(cache)
      if (k.length > 4000) k.slice(0, 1500).forEach((x) => delete cache[x])
      // Descriptions longues : gardées en mémoire seulement (le stockage du téléphone est limité à 5 Mo).
      localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(cache).filter(([x]) => x.length < 600))))
    } catch {
      /* ignore */
    }
  }, 1000)
}

const SEP = '\n¶¶\n'
async function batch(texts: string[], lang: string): Promise<string[]> {
  const r = await localFetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${lang}&dt=t`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: `q=${encodeURIComponent(texts.join(SEP))}`,
  })
  if (r.status === 429) {
    pausedUntil = Date.now() + 3 * 60_000
    throw new Error('HTTP 429 (pause 3 min)')
  }
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const data = JSON.parse(await r.text())
  const full: string = (data[0] ?? []).map((x: unknown[]) => x[0]).join('')
  if (texts.length === 1) return [full.trim() || texts[0]]
  const parts = full.split(/\s*¶¶\s*/)
  if (parts.length === texts.length) return parts.map((p, i) => p.trim() || texts[i])
  // Séparateurs abîmés par la traduction : on recommence en deux moitiés.
  const half = texts.length >> 1
  return [...(await batch(texts.slice(0, half), lang)), ...(await batch(texts.slice(half), lang))]
}

/** Traduction déjà connue (affichage immédiat). */
export const cachedTr = (text: string, lang: string): string | undefined => cache[lang + text]

const MAX = 1800
/** Texte long (description) découpé entre deux lignes : rien n'est coupé. */
export function splitText(text: string): { t: string; glue: string }[] {
  const out: { t: string; glue: string }[] = []
  let cur = ''
  text.split('\n').forEach((line, n) => {
    if (!n) cur = line
    else if (cur.length + line.length + 1 > MAX) {
      out.push({ t: cur, glue: '\n' })
      cur = line
    } else cur += '\n' + line
    while (cur.length > MAX) {
      const cut = cur.lastIndexOf(' ', MAX)
      const at = cut > MAX / 2 ? cut : MAX
      out.push({ t: cur.slice(0, at), glue: cut === at ? ' ' : '' })
      cur = cur.slice(cut === at ? at + 1 : at)
    }
  })
  out.push({ t: cur, glue: '' })
  return out
}

/** Traduit une liste de textes vers `lang` ; `undefined` pour ceux qui ont échoué (à retenter plus tard). */
export async function translateSome(texts: string[], lang: string): Promise<(string | undefined)[]> {
  const out = texts.map((t) => (t.trim() ? cache[lang + t] : t))
  const todo = texts.flatMap((_t, i) => (out[i] === undefined ? [i] : []))
  if (!todo.length || Date.now() < pausedUntil) return out
  // Lots d'environ 3 500 caractères, 2 en parallèle au plus.
  interface Piece { text: string; glue: string; k: number; part: number }
  const pieces: Piece[] = todo.flatMap((k) => splitText(texts[k]).map((p, part) => ({ text: p.t, glue: p.glue, k, part })))
  const done = new Map<number, (string | undefined)[]>()
  const total = new Map<number, number>()
  pieces.forEach((p) => total.set(p.k, (total.get(p.k) ?? 0) + 1))
  const lots: Piece[][] = []
  let cur: Piece[] = []
  let len = 0
  for (const x of pieces) {
    if (cur.length && len + x.text.length > 3500) (lots.push(cur), (cur = []), (len = 0))
    cur.push(x)
    len += x.text.length + 4
  }
  if (cur.length) lots.push(cur)
  let i = 0
  const worker = async () => {
    while (i < lots.length && Date.now() >= pausedUntil) {
      const lot = lots[i++]
      try {
        const tr = await batch(
          lot.map((p) => p.text),
          lang,
        )
        lot.forEach((p, j) => {
          const parts = done.get(p.k) ?? []
          parts[p.part] = tr[j] + p.glue
          done.set(p.k, parts)
          if (parts.filter((x) => x !== undefined).length === total.get(p.k)) out[p.k] = cache[lang + texts[p.k]] = parts.join('')
        })
        persist()
      } catch (e) {
        log('traduction', `échec : ${(e as Error).message}`)
        return
      }
    }
  }
  await Promise.all([worker(), worker()])
  return out
}

/** Comme `translateSome`, avec l'original à la place des échecs. */
export const translateAll = (texts: string[], lang: string) => translateSome(texts, lang).then((l) => l.map((t, i) => t ?? texts[i]))
