// Préparer à l'avance ce que l'utilisateur va sans doute ouvrir, une fois l'accueil affiché et sans gêner les vidéos.
import { isSlow } from './net'
import { prefetch } from './useAsync'

export function startAhead() {
  // Le site d'un réseau met plusieurs secondes à s'ouvrir : il part le premier.
  setTimeout(() => {
    if (!document.hidden && navigator.onLine && !isSlow()) import('./social').then((m) => m.preloadNet()).catch(() => {})
  }, 1200)
  setTimeout(() => {
    if (document.hidden || !navigator.onLine || isSlow()) return
    prefetch('music:home', async () => (await import('./innertube')).musicHome())
  }, 3500)
}
