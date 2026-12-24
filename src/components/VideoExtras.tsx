import { useEffect, useMemo, useState } from 'react'
import { SB_CATEGORIES, parseChapters, seekTo, skipCats, sponsorSegments, type Segment } from '../lib/extras'
import { duration } from '../lib/format'

/** Sous le lecteur : barre des passages SponsorBlock + chapitres (toucher pour y aller). */
export function VideoExtras({ id, description }: { id: string; description: string }) {
  const chapters = useMemo(() => parseChapters(description), [description])
  const [segs, setSegs] = useState<Segment[]>([])
  const [time, setTime] = useState({ t: 0, d: 0 })
  useEffect(() => {
    let ok = true
    setSegs([])
    setTime({ t: 0, d: 0 })
    sponsorSegments(id).then((l) => ok && setSegs(l), () => {})
    const f = (e: Event) => {
      const x = (e as CustomEvent<{ id: string; t: number; d: number }>).detail
      if (x.id === id) setTime({ t: x.t, d: x.d })
    }
    window.addEventListener('youfree:time', f)
    return () => ((ok = false), window.removeEventListener('youfree:time', f))
  }, [id])
  const d = time.d
  const cats = skipCats()
  const shown = segs.filter((g) => cats.includes(g.category))
  const cur = chapters.reduce((k, c, i) => (time.t >= c.start ? i : k), -1)
  if (!chapters.length && !shown.length) return null
  return (
    <div className="video-extras">
      {d > 0 && (
        <div className="seg-bar" aria-hidden>
          {shown.map((g, i) => (
            <span key={i} style={{ left: `${(g.start / d) * 100}%`, width: `${Math.max(0.6, ((g.end - g.start) / d) * 100)}%`, background: SB_CATEGORIES.find((c) => c[0] === g.category)?.[2] }} />
          ))}
          {chapters.slice(1).map((c) => (
            <i key={c.start} style={{ left: `${(c.start / d) * 100}%` }} />
          ))}
          <b style={{ width: `${(time.t / d) * 100}%` }} />
        </div>
      )}
      {shown.length > 0 && (
        <p className="muted seg-note">
          SponsorBlock : {shown.length} passage(s) sauté(s) automatiquement ({[...new Set(shown.map((g) => SB_CATEGORIES.find((c) => c[0] === g.category)?.[1]))].join(', ')})
        </p>
      )}
      {chapters.length > 0 && (
        <div className="chapters">
          {chapters.map((c, i) => (
            <button key={c.start} className={`chapter ${i === cur ? 'on' : ''}`} onClick={() => seekTo(c.start)}>
              <small>{duration(c.start) || '0:00'}</small>
              <span>{c.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
