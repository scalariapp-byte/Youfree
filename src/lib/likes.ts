// « J'aime » envoyés à YouTube : une file d'attente enregistrée sur le téléphone.
// - un seul envoi à la fois, toujours le dernier choix (plus de croisement si on touche deux fois vite) ;
// - hors connexion ou session expirée : rien n'est perdu, l'envoi repart tout seul.
import { DEVICE } from './nativeFetch'
import { getLiked, setLikedLocal, type StoredVideo } from './storage'
import { accountReady, isConnected, rate, YtError } from './google'

const QUEUE = 'youfree:likeQueue'
const SYNCED = 'youfree:likeSynced'
const load = <T,>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) || 'null') as T) ?? d
  } catch {
    return d
  }
}
const save = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* stockage indisponible : l'envoi se fait quand même */
  }
}
let queue: Record<string, boolean> = load(QUEUE, {})
/** Vidéos dont le « J'aime » est confirmé sur YouTube. */
let synced: string[] = load(SYNCED, [])
const toast = (detail: string) => window.dispatchEvent(new CustomEvent('youfree:toast', { detail }))
const mark = (id: string, on: boolean) => {
  synced = synced.filter((x) => x !== id)
  if (on) synced = [id, ...synced].slice(0, 5000)
  save(SYNCED, synced)
}

let running = false
/** Envoie ce qui attend. `tapped` : l'utilisateur vient d'appuyer, on lui dit ce qui se passe. */
export async function flushLikes(tapped = false) {
  if (running || !isConnected() || !Object.keys(queue).length) return
  running = true
  try {
    if (!(await accountReady(tapped))) return
    for (let id = Object.keys(queue)[0]; id; id = Object.keys(queue)[0]) {
      const on = queue[id]
      try {
        await rate(id, on)
        mark(id, on)
      } catch (e) {
        const st = e instanceof YtError ? e.status : 0
        // Réseau coupé, session expirée, YouTube débordé : on garde et on réessaiera.
        if (st === 0 || st === 401 || st === 409 || st === 429 || st >= 500) {
          if (tapped) toast(st === 401 || st === 409 ? (e as Error).message : 'YouTube injoignable : ton J’aime sera envoyé dès que possible.')
          return
        }
        toast(`J’aime refusé par YouTube : ${(e as Error).message}`)
      }
      // Choix changé pendant l'envoi : on renvoie le nouveau.
      if (queue[id] === on) delete queue[id]
      save(QUEUE, queue)
    }
  } catch (e) {
    if (tapped) toast(`J’aime en attente : ${(e as Error).message}`)
  } finally {
    running = false
  }
}

let told = false
export function sendLike(id: string, on: boolean) {
  if (!isConnected()) {
    if (on && !told) toast(`J’aime gardé sur ton ${DEVICE}. Pour l’envoyer à YouTube : Réglages › Compte Google.`)
    told = true
    return
  }
  queue[id] = on
  save(QUEUE, queue)
  void flushLikes(true)
}

/** État lu sur YouTube : la vidéo déjà aimée ailleurs (site, autre appli) s'affiche aimée ici. */
export function likeFromYouTube(v: StoredVideo, on: boolean) {
  if (v.id in queue) return // choix fait ici, pas encore envoyé : il l'emporte
  const here = getLiked().some((x) => x.id === v.id)
  if (on && !here) setLikedLocal(v, true)
  // Retiré sur YouTube : seulement si ce J'aime y avait vraiment été envoyé (les J'aime du téléphone restent).
  if (!on && here && synced.includes(v.id)) setLikedLocal(v, false)
  if (on !== synced.includes(v.id)) mark(v.id, on)
}

/** J'aime connus de YouTube, et ceux qui attendent d'être envoyés. */
export const likeBase = () => synced
export const setLikeBase = (l: string[]) => save(SYNCED, (synced = l.slice(0, 5000)))
export const likesWaiting = () => Object.keys(queue)
/** « Tout supprimer » : les J'aime pas encore partis ne partent plus (les retraits, si). */
export const cancelLikes = () => save(QUEUE, (queue = Object.fromEntries(Object.entries(queue).filter(([, on]) => !on))))

/** Changement de compte : les envois en attente et les confirmations ne valent plus. */
export function forgetLikes() {
  queue = {}
  synced = []
  localStorage.removeItem(QUEUE)
  localStorage.removeItem(SYNCED)
}

export function startLikes() {
  void flushLikes()
  window.addEventListener('online', () => void flushLikes())
  document.addEventListener('visibilitychange', () => !document.hidden && void flushLikes())
}
