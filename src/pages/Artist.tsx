import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useAsync } from '../lib/useAsync'
import { ErrorBox } from '../components/ErrorBox'
import { playTracks } from '../lib/music'
import { ArtistSongs } from '../components/ArtistSongs'
import { DownloadStatus } from '../components/DownloadStatus'
import { filterTracks } from '../lib/topics'

/** Page artiste : photo, bio, statistiques, titres et albums. */
export function Artist() {
  const { id = '' } = useParams()
  const [more, setMore] = useState(false)
  const a = useAsync(async () => (await import('../lib/innertube')).musicArtist(id), [id], `artist:${id}`)
  if (a.error) return <div className="page"><ErrorBox error={a.error} /></div>
  if (!a.data) return <div className="page"><span className="spinner" /></div>
  // Réponse incomplète de YouTube : la page s'affiche avec ce qu'il y a.
  const d = { ...a.data, stats: a.data.stats ?? [], sections: (a.data.sections ?? []).map((s) => ({ ...s, items: filterTracks(s.items ?? []) })).filter((s) => s.items.length) }
  return (
    <div className="page artist">
      <div className="artist-hero" style={d.thumbnail ? { backgroundImage: `url(${d.thumbnail})` } : undefined}>
        <h1>{d.name}</h1>
        <div className="artist-stats">
          {[...new Set(d.stats)].map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
      </div>
      <ArtistSongs id={id} name={d.name} />
      <DownloadStatus />
      {d.bio && (
        <p className={`artist-bio ${more ? 'open' : ''}`} onClick={() => setMore(!more)}>
          {d.bio}
        </p>
      )}
      {d.sections.map((s, n) => (
        <section key={n}>
          <h2>{s.title}</h2>
          <div className="album-row">
            {s.items.map((t, i) => (
              <button key={t.id + i} className="album" onClick={() => playTracks(s.items, i)}>
                <img src={t.thumbnail || undefined} alt="" loading="lazy" />
                <strong>{t.title}</strong>
                <small>{t.artist}</small>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
