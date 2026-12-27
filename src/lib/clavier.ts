// Raccourcis clavier de l'appli macOS (le lecteur du téléphone se pilote au doigt).
import { getMusicState, toggle as toggleMusic } from './music'

const video = () => [...document.querySelectorAll<HTMLVideoElement>('video')].find((v) => v.currentSrc && v.getClientRects().length) ?? null
const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
/** Volume d'avant la coupure du son. Le son est parfois une piste à part, qui suit le volume de la vidéo. */
let before = 1

export function startKeys() {
  addEventListener(
    'keydown',
    (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return
      const k = e.key.toLowerCase()
      if (k === 'escape') {
        // Le navigateur sort lui-même du plein écran ; sinon on ferme la feuille ouverte.
        if (!document.fullscreenElement) document.querySelector<HTMLElement>('.sheet-back')?.click()
        return
      }
      // Espace sur un bouton : le bouton est pressé, comme partout.
      if (k === ' ' && e.target instanceof HTMLButtonElement) return
      const v = video()
      // Dans les Shorts, haut et bas passent d'une vidéo à l'autre.
      const watching = location.hash.startsWith('#/watch')
      if (!v) {
        if (k !== ' ' || !getMusicState()) return
        toggleMusic()
      } else if (k === ' ') {
        if (v.paused) void v.play().catch(() => {})
        else v.pause()
      } else if (k === 'arrowleft') v.currentTime = Math.max(0, v.currentTime - 10)
      else if (k === 'arrowright') v.currentTime += 10
      else if (k === 'arrowup' && watching) v.volume = Math.min(1, v.volume + 0.05)
      else if (k === 'arrowdown' && watching) v.volume = Math.max(0, v.volume - 0.05)
      else if (k === 'm') {
        if (v.volume) before = v.volume
        v.volume = v.volume ? 0 : before
      } else if (k === 'f') {
        if (document.fullscreenElement) void document.exitFullscreen()
        else void (v.closest('.player') ?? v).requestFullscreen().catch(() => {})
      } else return
      e.preventDefault()
      e.stopPropagation()
    },
    true,
  )
}
