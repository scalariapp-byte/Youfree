import { useEffect, useRef } from 'react'
import { getLyrics } from '../lib/lyrics'
import { useAsync } from '../lib/useAsync'
import { seek } from '../lib/music'

/** Paroles : ligne en cours surlignée et centrée ; toucher une ligne pour y aller. */
export function LyricsView({ title, artist, time, duration }: { title: string; artist: string; time: number; duration: number }) {
  const ly = useAsync(() => getLyrics(title, artist, duration), [title, artist])
  const box = useRef<HTMLDivElement>(null)
  const lines = ly.data?.lines ?? []
  const cur = lines.reduce((k, l, i) => (time + 0.3 >= l.t ? i : k), -1)
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('.ly-line.on')
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [cur])
  if (ly.error || (ly.data === null && !ly.loading)) return <p className="muted lyrics-none">Paroles introuvables pour ce titre.</p>
  if (!ly.data) return <span className="spinner" />
  return (
    <div className="lyrics" ref={box}>
      {lines.length
        ? lines.map((l, i) => (
            <p key={i} className={`ly-line ${i === cur ? 'on' : i < cur ? 'past' : ''}`} onClick={() => seek(l.t)}>
              {l.text || '♪'}
            </p>
          ))
        : ly.data.plain.split('\n').map((l, i) => <p key={i} className="ly-line">{l || ' '}</p>)}
      <small className="muted">Paroles : lrclib.net</small>
    </div>
  )
}
