// Préparer à l'avance ce que l'utilisateur va sans doute ouvrir, une fois l'accueil affiché et sans gêner les vidéos.
import { isSlow } from './net'
import { prefetch } from './useAsync'

export function startAhead() {
  setTimeout(() => {
    if (document.hidden || !navigator.onLine || isSlow()) return
    import('./social').then((m) => m.preloadNet()).catch(() => {})
    prefetch('music:home', async () => (await import('./innertube')).musicHome())
  }, 3500)
}
