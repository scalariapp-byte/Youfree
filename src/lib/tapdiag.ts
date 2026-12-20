// Test de la pause des Shorts : enregistre chaque toucher, l'élément touché, les commandes
// lecture / pause et QUI relance la vidéo, pour comprendre « impossible de mettre pause ».
import { log } from './log'

const KEY = 'youfree:tapdiag'
const entries: string[] = []
let t0 = 0

export const tapDiagOn = () => sessionStorage.getItem(KEY) === '1'

export function tlog(msg: string) {
  if (!tapDiagOn()) return
  const line = `${((performance.now() - t0) / 1000).toFixed(2)}s ${msg}`
  entries.push(line)
  if (entries.length > 120) entries.splice(0, entries.length - 120)
  log('toucher', msg)
  window.dispatchEvent(new CustomEvent('youfree:tapdiag'))
}
export const tapEntries = () => entries.slice()

/** Description courte d'un élément : balise.classe > parent > grand-parent. */
export function describe(el: Element | null): string {
  const out: string[] = []
  for (let i = 0; el && i < 3; i++, el = el.parentElement) {
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
    out.push(el.tagName.toLowerCase() + (cls ? '.' + cls : ''))
  }
  return out.join(' < ') || '(rien)'
}

/** Qui a appelé play() / pause() : les 3 premières lignes utiles de la pile (fichier:ligne:colonne). */
const caller = () =>
  (new Error().stack ?? '')
    .split('\n')
    .slice(1)
    .filter((l) => !/tapdiag|HTMLMediaElement/.test(l))
    .slice(1, 4)
    .map((l) => l.trim().replace(/^at\s+/, '').replace(/https?:\/\/[^/]+\//, ''))
    .join(' ← ')

let installed = false
function install() {
  if (installed) return
  installed = true
  const P = HTMLMediaElement.prototype
  const play = P.play
  const pause = P.pause
  P.play = function (this: HTMLMediaElement) {
    if (tapDiagOn() && this.tagName === 'VIDEO' && this.closest('.short-slide')) tlog(`play() appelé par ${caller()}`)
    return play.call(this)
  }
  P.pause = function (this: HTMLMediaElement) {
    if (tapDiagOn() && this.tagName === 'VIDEO' && this.closest('.short-slide')) tlog(`pause() appelé par ${caller()}`)
    return pause.call(this)
  }
  // Chaque toucher sur la page des Shorts : où, et quel élément est vraiment au-dessus.
  const where = (e: PointerEvent) => `(${Math.round(e.clientX)},${Math.round(e.clientY)})`
  document.addEventListener(
    'pointerdown',
    (e) => tapDiagOn() && (e.target as Element)?.closest?.('.shorts-page') && tlog(`doigt posé ${where(e)} sur ${describe(document.elementFromPoint(e.clientX, e.clientY))}`),
    true,
  )
  document.addEventListener('pointerup', (e) => tapDiagOn() && (e.target as Element)?.closest?.('.shorts-page') && tlog(`doigt levé ${where(e)}`), true)
  document.addEventListener('pointercancel', (e) => tapDiagOn() && (e.target as Element)?.closest?.('.shorts-page') && tlog(`toucher annulé (pris par le défilement) ${where(e)}`), true)
  document.addEventListener('click', (e) => tapDiagOn() && (e.target as Element)?.closest?.('.shorts-page') && tlog(`clic sur ${describe(e.target as Element)}`), true)
  // Événements de la vidéo active.
  for (const ev of ['play', 'pause', 'playing', 'waiting']) document.addEventListener(ev, (e) => tapDiagOn() && (e.target as Element)?.closest?.('.short-slide') && tlog(`vidéo : ${ev}`), true)
}

export function startTapDiag() {
  sessionStorage.setItem(KEY, '1')
  entries.length = 0
  t0 = performance.now()
  install()
  tlog(`test démarré · ${navigator.userAgent.match(/Android [\d.]+|Chrome\/[\d.]+/g)?.join(' ') ?? ''}`)
}
export function stopTapDiag() {
  sessionStorage.removeItem(KEY)
  window.dispatchEvent(new CustomEvent('youfree:tapdiag'))
}
if (tapDiagOn()) ((t0 = performance.now()), install())

/** Lecture automatique du résultat. */
export function tapVerdict(lines = entries): string[] {
  const out: string[] = []
  const downs = lines.filter((l) => l.includes('doigt posé')).length
  const taps = lines.filter((l) => l.includes('toucher reçu')).length - lines.filter((l) => l.includes('doublon ignoré')).length
  const toggles = lines.filter((l) => l.includes('commande :')).length
  const cancels = lines.filter((l) => l.includes('toucher annulé')).length
  const blocked = lines.filter((l) => l.includes('relance bloquée')).length
  const stuck = lines.filter((l) => l.includes('commande ignorée')).length
  const covers = lines.filter((l) => l.includes('doigt posé') && !/short-tap|short-seek/.test(l))
  if (!downs) return ['Aucun toucher enregistré : va dans les Shorts et touche la vidéo 3 ou 4 fois, puis reviens ici.']
  out.push(`${downs} toucher(s) du doigt, ${taps} reçu(s) par la zone de pause, ${toggles} commande(s) envoyée(s).`)
  if (covers.length) out.push(`⚠ ${covers.length} toucher(s) tombé(s) sur un autre élément que la zone de pause : ${covers[0].split(' sur ')[1] ?? '?'}`)
  if (cancels) out.push(`⚠ ${cancels} toucher(s) annulé(s) par le défilement (le doigt a un peu bougé).`)
  if (taps > downs) out.push('⚠ Un seul toucher arrive plusieurs fois (doublon).')
  if (blocked) out.push(`✅ ${blocked} relance(s) automatique(s) bloquée(s) : la pause tient maintenant. Cause dans le journal (« play() appelé par »).`)
  if (stuck) out.push(`⚠ ${stuck} commande(s) ignorée(s) par le lecteur (souvent le lecteur YouTube intégré pas encore prêt).`)
  if (out.length === 1) out.push(taps ? '✅ Les touchers arrivent et la vidéo obéit.' : '⚠ Les touchers n’arrivent pas à la zone de pause.')
  return out
}
