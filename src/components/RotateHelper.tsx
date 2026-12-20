// Plein écran : barres du téléphone cachées, et bouton « tourner l'écran » quelques secondes
// quand on tourne le téléphone (utile avec la rotation automatique désactivée), ou rotation automatique.
import { useEffect, useRef, useState } from 'react'
import { setImmersive, setOrientation } from '../lib/device'
import { getSettings, useSettings } from '../lib/storage'

const fsEl = () => document.fullscreenElement ?? (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement ?? null

export function RotateHelper() {
  const { rotateMode, rotateSeconds, rotatePos } = useSettings()
  const [want, setWant] = useState<'landscape' | 'portrait' | null>(null)
  const pop = useRef<HTMLDivElement>(null)
  const hideAt = useRef<number | undefined>(undefined)
  const forced = useRef(false)

  // Entrée / sortie du plein écran.
  useEffect(() => {
    const on = () => {
      const fs = !!fsEl()
      setImmersive(fs)
      if (!fs) {
        setWant(null)
        if (forced.current) (setOrientation('auto'), (forced.current = false))
      }
    }
    document.addEventListener('fullscreenchange', on)
    document.addEventListener('webkitfullscreenchange', on)
    return () => (document.removeEventListener('fullscreenchange', on), document.removeEventListener('webkitfullscreenchange', on))
  }, [])

  // Position réelle du téléphone (gravité) comparée à celle de l'écran.
  useEffect(() => {
    if (rotateMode === 'off') return
    let since = 0
    let lastHeld: string | null = null
    const motion = (e: DeviceMotionEvent) => {
      const g = e.accelerationIncludingGravity
      if (!g || g.x == null || g.y == null || !fsEl()) return
      const ax = Math.abs(g.x)
      const ay = Math.abs(g.y)
      const held = ax > 6 && ax > ay + 2 ? 'landscape' : ay > 6 && ay > ax + 2 ? 'portrait' : null
      const screenIs = innerWidth > innerHeight ? 'landscape' : 'portrait'
      if (!held || held === screenIs) {
        since = 0
        lastHeld = null
        return
      }
      if (held !== lastHeld) ((lastHeld = held), (since = Date.now()))
      if (Date.now() - since < 350) return
      since = Number.MAX_SAFE_INTEGER // une seule proposition par mouvement
      if (getSettings().rotateMode === 'auto') return rotate(held)
      setWant(held)
    }
    window.addEventListener('devicemotion', motion)
    return () => window.removeEventListener('devicemotion', motion)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rotateMode])

  // Le bouton passe au premier plan (au-dessus de la vidéo en plein écran) puis disparaît.
  useEffect(() => {
    const el = pop.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null
    if (!el) return
    clearTimeout(hideAt.current)
    if (!want) return void (el.matches?.(':popover-open') && el.hidePopover?.())
    try {
      if (el.matches?.(':popover-open')) el.hidePopover?.()
      el.showPopover?.()
    } catch {
      /* navigateur sans « popover » : le bouton reste dans la page */
    }
    hideAt.current = window.setTimeout(() => setWant(null), (rotateSeconds || 3) * 1000)
    return () => clearTimeout(hideAt.current)
  }, [want, rotateSeconds])

  const rotate = (to: 'landscape' | 'portrait') => {
    forced.current = true
    setOrientation(to)
    setWant(null)
  }
  return (
    <div ref={pop} popover="manual" className={`rotate-pop ${rotatePos || 'br'} ${want ? 'show' : ''}`}>
      {want && (
        <button onClick={() => rotate(want)} aria-label={want === 'landscape' ? 'Passer en paysage' : 'Revenir en portrait'}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="7" y="3" width="10" height="18" rx="2" transform={want === 'landscape' ? 'rotate(-90 12 12)' : undefined} />
            <path d="M3 9a9 9 0 0 1 6-6M21 15a9 9 0 0 1-6 6" />
            <path d="M9 3H5.5M9 3v3.5M15 21h3.5M15 21v-3.5" />
          </svg>
          <span>{want === 'landscape' ? 'Paysage' : 'Portrait'}</span>
          <i style={{ animationDuration: `${rotateSeconds || 3}s` }} />
        </button>
      )}
    </div>
  )
}
