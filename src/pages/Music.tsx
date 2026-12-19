import { useZone } from '../lib/layout'
import { Fragment, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAsync } from '../lib/useAsync'
import { ErrorBox } from '../components/ErrorBox'
import { Icon } from '../components/Icon'
import { playTracks, useMusic } from '../lib/music'
import { AddToPlaylist } from '../components/AddToPlaylist'
import { createPlaylist, deletePlaylist, renamePlaylist, toggleInPlaylist, usePlaylists } from '../lib/storage'
import { removeOffline, saveAllOffline, saveOffline, useOffline } from '../lib/offline'
import { Sheet } from '../components/Sheet'
import type { Track } from '../lib/innertube'

const music = () => import('../lib/innertube')

/** Bouton hors ligne d'un titre : télécharger, progression, ou enregistré (toucher pour retirer). */
function OfflineBtn({ t }: { t: Track }) {
  const off = useOffline()
  const p = off.progress[t.id]
  const [err, setErr] = useState('')
  if (p !== undefined) return <span className="dl-pct">{p}%</span>
  if (off.saved[t.id])
    return (
      <button className="icon-btn small on" onClick={() => confirm('Retirer ce titre du téléphone ?') && removeOffline(t.id)} aria-label="Enregistré hors ligne">
        <Icon name="check" size={18} />
      </button>
    )
  return (
    <button className="icon-btn small" title={err} onClick={() => saveOffline(t).catch((e) => (setErr(e.message), alert(e.message)))} aria-label="Télécharger pour écouter hors ligne">
      <Icon name="download" size={18} />
    </button>
  )
}

function TrackRow({ t, list, i, onAdd, onRemove }: { t: Track; list: Track[]; i: number; onAdd?: (t: Track) => void; onRemove?: () => void }) {
  const m = useMusic()
  return (
    <div className={`track ${m.track?.id === t.id ? 'on' : ''}`}>
      <button className="track-main" onClick={() => playTracks(list, i)}>
        <img src={t.thumbnail} alt="" loading="lazy" />
        <span>
          <strong>{t.title}</strong>
          <small>{t.artist}</small>
        </span>
      </button>
      {t.artistId && (
        <Link to={`/artist/${t.artistId}`} className="icon-btn small" aria-label="Artiste">
          <Icon name="user" size={16} />
        </Link>
      )}
      {t.duration && <small className="muted">{t.duration}</small>}
      <OfflineBtn t={t} />
      {onAdd && (
        <button className="icon-btn small" onClick={() => onAdd(t)} aria-label="Ajouter à une playlist">
          <Icon name="plus" size={18} />
        </button>
      )}
      {onRemove && (
        <button className="icon-btn small" onClick={onRemove} aria-label="Retirer">
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  )
}

export function Music() {
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState<Track | null>(null)
  const [openList, setOpenList] = useState<string | null>(null)
  const [naming, setNaming] = useState<{ id?: string; name: string } | null>(null)
  const mz = useZone('music')
  const off = useOffline()
  const savedTracks = Object.values(off.saved).map((x) => x.track as Track)
  const mb = Math.round(Object.values(off.saved).reduce((a, x) => a + x.size, 0) / 1e6)
  const lists = usePlaylists()
  const pl = lists.find((p) => p.id === openList)
  const home = useAsync(async () => (await music()).musicHome(), [], 'music:home')
  const explore = useAsync(async () => (await music()).musicExplore(), [], 'music:explore')
  const nav = useNavigate()
  const res = useAsync(async () => (q ? (await music()).musicSearch(q) : null), [q], q ? `music:s:${q}` : undefined)
  return (
    <div className="page music">
      <h1 className="page-title">Musique</h1>
      <form className="music-search" onSubmit={(e) => (e.preventDefault(), setQ((e.currentTarget.elements[0] as HTMLInputElement).value.trim()))}>
        <Icon name="search" size={18} />
        <input placeholder="Titres, artistes, albums…" enterKeyHint="search" />
      </form>
      <AddToPlaylist track={adding} open={!!adding} onClose={() => setAdding(null)} />
      <Sheet open={!!naming} onClose={() => setNaming(null)} title={naming?.id ? 'Renommer la playlist' : 'Nouvelle playlist'}>
        <form
          className="music-search"
          onSubmit={(e) => {
            e.preventDefault()
            const n = naming?.name.trim()
            if (!n) return
            if (naming?.id) renamePlaylist(naming.id, n)
            else setOpenList(createPlaylist(n).id)
            setNaming(null)
          }}
        >
          <Icon name="music" size={18} />
          <input autoFocus value={naming?.name ?? ''} onChange={(e) => setNaming((x) => ({ ...x, name: e.target.value }))} placeholder="Nom de la playlist" enterKeyHint="done" />
          <button className="link" type="submit">OK</button>
        </form>
      </Sheet>
      {pl ? (
        <section>
          <button className="btn ghost small" onClick={() => setOpenList(null)}>
            <Icon name="back" size={16} /> Playlists
          </button>
          <div className="pl-head">
            <h2>{pl.name}</h2>
            <span className="muted">{pl.tracks.length} titres</span>
          </div>
          <div className="pl-actions">
            {pl.tracks.length > 0 && (
              <>
                <button className="btn" onClick={() => playTracks(pl.tracks, 0)}>
                  <Icon name="play" size={16} fill /> Lire
                </button>
                <button className="btn ghost" onClick={() => playTracks([...pl.tracks].sort(() => Math.random() - 0.5), 0)}>
                  <Icon name="refresh" size={16} /> Aléatoire
                </button>
                {(() => {
                  const have = pl.tracks.filter((t) => off.saved[t.id]).length
                  const busy = pl.tracks.some((t) => off.progress[t.id] !== undefined)
                  return (
                    <button className="btn ghost" disabled={busy || have === pl.tracks.length} onClick={() => saveAllOffline(pl.tracks)}>
                      <Icon name={have === pl.tracks.length ? 'check' : 'download'} size={16} />{' '}
                      {have === pl.tracks.length ? 'Hors ligne' : busy ? `Téléchargement… ${have}/${pl.tracks.length}` : `Télécharger (${have}/${pl.tracks.length})`}
                    </button>
                  )
                })()}
              </>
            )}
            <button className="btn ghost" onClick={() => setNaming({ id: pl.id, name: pl.name })}>
              <Icon name="settings" size={16} /> Renommer
            </button>
            <button className="btn ghost" onClick={() => confirm(`Supprimer « ${pl.name} » ?`) && (deletePlaylist(pl.id), setOpenList(null))}>
              <Icon name="trash" size={16} /> Supprimer
            </button>
          </div>
          {pl.tracks.length === 0 && <p className="muted">Playlist vide : cherche un titre et touche « + » pour l’ajouter.</p>}
          <div className="track-list">
            {pl.tracks.map((t, i) => (
              <TrackRow key={t.id} t={t} list={pl.tracks} i={i} onRemove={() => toggleInPlaylist(pl.id, t)} />
            ))}
          </div>
        </section>
      ) : q ? (
        res.error ? <ErrorBox error={res.error} /> : !res.data ? <span className="spinner" /> : (
          <div className="track-list">
            {res.data.map((t, i) => (
              <TrackRow key={t.id} t={t} list={res.data!} i={i} onAdd={setAdding} />
            ))}
          </div>
        )
      ) : (
        <>
        {mz.keys.map((k) => (
          <Fragment key={k}>
            {k === 'playlists' ? (
              <>
        <section>
          <h2>Mes playlists</h2>
          <div className="album-row">
            <button className="album" onClick={() => setNaming({ name: '' })}>
              <span className="pl-cover new"><Icon name="plus" size={36} /></span>
              <strong>Nouvelle playlist</strong>
            </button>
            {lists.map((p) => (
              <button key={p.id} className="album" onClick={() => setOpenList(p.id)}>
                {p.tracks[0] ? <img src={p.tracks[0].thumbnail} alt="" /> : <span className="pl-cover"><Icon name="music" size={36} /></span>}
                <strong>{p.name}</strong>
                <small>
                  {p.tracks.length} titres
                  {p.tracks.length > 0 && p.tracks.every((t) => off.saved[t.id]) ? ' · hors ligne' : ''}
                </small>
              </button>
            ))}
          </div>
        </section>
              </>
            ) : k === 'offline' ? (
              <>
        {savedTracks.length > 0 && (
          <section>
            <div className="section-head">
              <h2>
                <Icon name="download" /> Hors ligne
              </h2>
              <span className="muted">
                {savedTracks.length} titres · {mb} Mo
              </span>
            </div>
            <div className="track-list">
              {savedTracks.map((t, i) => (
                <TrackRow key={t.id} t={t} list={savedTracks} i={i} onAdd={setAdding} />
              ))}
            </div>
          </section>
        )}
              </>
            ) : (
              <>
        {home.error ? <ErrorBox error={home.error} /> : !home.data ? <span className="spinner" /> : [...home.data, ...(explore.data ?? [])].map((s) => (
          <section key={s.title}>
            <h2>{s.title}</h2>
            <div className="album-row">
              {s.items.map((t, i) => (
                <div key={t.id} className="album">
                  <button className="album-play" onClick={() => playTracks(s.items, i)}>
                    <img src={t.thumbnail} alt="" loading="lazy" />
                  </button>
                  <strong>{t.title}</strong>
                  <small onClick={() => t.artistId && nav(`/artist/${t.artistId}`)} className={t.artistId ? 'artist-link' : ''}>
                    {t.artist}
                    <button className="link" onClick={() => setAdding(t)} aria-label="Ajouter à une playlist">
                      {' '}
                      +
                    </button>
                  </small>
                </div>
              ))}
            </div>
          </section>
        ))}
              </>
            )}
          </Fragment>
        ))}
        </>
      )}
    </div>
  )
}
