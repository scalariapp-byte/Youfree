import { useEffect, useRef, useState, type RefObject } from 'react'
import { getSettings, saveSettings } from '../lib/storage'

/**
 * Gestes du lecteur :
 * - double toucher à gauche / à droite : −10 s / +10 s
 * - glisser verticalement à gauche : luminosité ; à droite : volume
 * - appui long : vitesse 2× tant que le doigt reste posé
 * - pincer : remplir l'écran / ajuster
 * La zone du bas (barre de progression) est laissée aux commandes du lecteur.
 */
export function useGestures(video: RefObject<HTMLVideoElement | null>, box: RefObject<HTMLDivElement | null>, off: boolean | undefined, ready: boolean) {
  const [hud, setHud] = useState<{ text: string; side?: 'l' | 'r' | 'c'; key: number } | null>(null)
  const [bright, setBright] = useState(1)
  const hudTimer = useRef<number | undefined>(undefined)
  const show = (text: string, side: 'l' | 'r' | 'c' = 'c') => {
    setHud({ text, side, key: Date.now() })
    clearTimeout(hudTimer.current)
    hudTimer.current = window.setTimeout(() => setHud(null), 700)
  }
  const brightRef = useRef(1)
  brightRef.current = bright

  useEffect(() => {
    const el = box.current
    if (!el || off) return
    let sx = 0
    let sy = 0
    let st = 0
    let mode: '' | 'vol' | 'bright' | 'pinch' | 'none' = ''
    let base = 0
    let pinch0 = 0
    let lastTap = { t: 0, side: '' }
    let longTimer: number | undefined
    let fast = false
    const inControls = (y: number) => {
      const r = el.getBoundingClientRect()
      return y > r.bottom - 64 || y < r.top + 44
    }
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    const start = (e: TouchEvent) => {
      const v = video.current
      if (!v) return
      if (e.touches.length === 2) {
        mode = 'pinch'
        pinch0 = dist(e.touches)
        clearTimeout(longTimer)
        return
      }
      const t = e.touches[0]
      sx = t.clientX
      sy = t.clientY
      st = Date.now()
      mode = inControls(sy) ? 'none' : ''
      if (mode === 'none') return
      longTimer = window.setTimeout(() => {
        if (mode || v.paused) return
        fast = true
        v.playbackRate = 2
        show('2× ▶▶')
      }, 550)
    }
    const move = (e: TouchEvent) => {
      const v = video.current
      if (!v || mode === 'none') return
      if (mode === 'pinch') {
        if (e.touches.length < 2) return
        const k = dist(e.touches) / pinch0
        if (k > 1.18) (saveSettings({ fit: 'cover' }), show('Remplir'), (mode = 'none'))
        else if (k < 0.85) (saveSettings({ fit: 'contain' }), show('Ajuster'), (mode = 'none'))
        e.preventDefault()
        return
      }
      const t = e.touches[0]
      const dx = t.clientX - sx
      const dy = t.clientY - sy
      if (!mode) {
        if (Math.abs(dy) < 14 || Math.abs(dy) < Math.abs(dx) * 1.3) return
        clearTimeout(longTimer)
        const r = el.getBoundingClientRect()
        mode = sx < r.left + r.width / 2 ? 'bright' : 'vol'
        base = mode === 'vol' ? v.volume : brightRef.current
        sy = t.clientY
      }
      e.preventDefault()
      const h = el.getBoundingClientRect().height
      const delta = -(t.clientY - sy) / (h * 0.75)
      if (mode === 'vol') {
        const nv = Math.min(1, Math.max(0, base + delta))
        v.volume = nv
        document.querySelectorAll<HTMLAudioElement>('.player audio').forEach((a) => (a.volume = nv))
        show(`🔊 ${Math.round(nv * 100)} %`, 'r')
      } else {
        const nb = Math.min(1.4, Math.max(0.25, base + delta))
        setBright(nb)
        show(`☀︎ ${Math.round(nb * 100)} %`, 'l')
      }
    }
    const end = (e: TouchEvent) => {
      clearTimeout(longTimer)
      const v = video.current
      if (fast && v) {
        fast = false
        v.playbackRate = Number(localStorage.getItem('youfree:speedNow')) || getSettings().speed || 1
        setHud(null)
        mode = 'none'
        return
      }
      if (!v || mode || e.touches.length) {
        if (!e.touches.length) mode = ''
        return
      }
      const quick = Date.now() - st < 250
      if (!quick) return
      const r = el.getBoundingClientRect()
      const side = sx < r.left + r.width * 0.38 ? 'l' : sx > r.left + r.width * 0.62 ? 'r' : ''
      const now = Date.now()
      if (side && lastTap.side === side && now - lastTap.t < 320) {
        const target = Math.max(0, Math.min((v.duration || Infinity) - 0.5, v.currentTime + (side === 'r' ? 10 : -10)))
        v.currentTime = target
        show(side === 'r' ? '+10 s ▶▶' : '◀◀ −10 s', side)
        // Si le lecteur du téléphone a aussi avancé de son côté, on corrige (pas de double saut).
        setTimeout(() => Math.abs(v.currentTime - target) > 6 && Math.abs(v.currentTime - target) < 14 && (v.currentTime = target), 350)
        lastTap = { t: 0, side: '' }
      } else lastTap = { t: now, side }
    }
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end, { passive: true })
    el.addEventListener('touchcancel', end, { passive: true })
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', end)
      clearTimeout(longTimer)
    }
  }, [video, box, off, ready])

  useEffect(() => {
    if (video.current) video.current.style.filter = bright === 1 ? '' : `brightness(${bright})`
  }, [bright, video])

  return hud ? (
    <div key={hud.key} className={`gest-hud ${hud.side ?? 'c'}`}>
      {hud.text}
    </div>
  ) : null
}
