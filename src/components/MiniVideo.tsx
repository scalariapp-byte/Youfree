import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Player } from './Player'
import { Icon } from './Icon'

/** Mini-lecteur : la vidéo continue en petit quand on quitte sa page. */
export interface Mini {
  id: string
  title: string
  channel: string
  t: number
}
let mini: Mini | null = null
const subs = new Set<() => void>()
export const setMini = (m: Mini | null) => ((mini = m), subs.forEach((f) => f()))
export const getMini = () => mini
const useMini = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => mini)

export function MiniVideo() {
  const m = useMini()
  const loc = useLocation()
  const nav = useNavigate()
  const [paused, setPaused] = useState(false)
  const t = useRef(0)
  useEffect(() => {
    if (!m) return
    t.current = m.t
    setPaused(false)
    const f = (e: Event) => {
      const x = (e as CustomEvent<{ id: string; t: number }>).detail
      if (x.id === m.id) t.current = x.t
    }
    const stop = () => setPaused(true)
    window.addEventListener('youfree:time', f)
    window.addEventListener('youfree:music', stop)
    return () => {
      window.removeEventListener('youfree:time', f)
      window.removeEventListener('youfree:music', stop)
    }
  }, [m])
  const hidden = loc.pathname.startsWith('/watch') || loc.pathname.startsWith('/shorts')
  if (!m || hidden) return null
  const expand = () => {
    const id = m.id
    const at = Math.floor(t.current)
    setMini(null)
    nav(`/watch/${id}?t=${at}`)
  }
  return (
    <div className="mini-video">
      <div className="mini-screen">
        <Player key={m.id} id={m.id} start={m.t} mini paused={paused} title={m.title} artist={m.channel} onEnded={() => setMini(null)} />
        <button className="mini-tap" onClick={expand} aria-label="Agrandir" />
      </div>
      <div className="mini-info" onClick={expand}>
        <strong>{m.title}</strong>
        <small>{m.channel}</small>
      </div>
      <button className="icon-btn" onClick={() => setPaused(!paused)} aria-label={paused ? 'Lecture' : 'Pause'}>
        <Icon name={paused ? 'play' : 'pause'} fill />
      </button>
      <button className="icon-btn" onClick={() => setMini(null)} aria-label="Fermer">
        <Icon name="close" />
      </button>
    </div>
  )
}
