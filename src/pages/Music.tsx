import { useZone } from '../lib/layout'
import { Fragment, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAsync } from '../lib/useAsync'
import { ErrorBox } from '../components/ErrorBox'
import { Icon } from '../components/Icon'
import { playTracks, useMusic } from '../lib/music'
import { AddToPlaylist } from '../components/AddToPlaylist'
import { filterTracks } from '../lib/topics'
import { useBlocked, createPlaylist, deletePlaylist, renamePlaylist, setPlaylistTracks, toggleInPlaylist, usePlaylists, type LocalPlaylist } from '../lib/storage'
import { saveAllOffline, useOffline } from '../lib/offline'
import { OfflineBtn } from '../components/OfflineBtn'
import { RobotCheck } from '../components/RobotCheck'
import { Sheet } from '../components/Sheet'
import type { Track } from '../lib/innertube'

const music = () => import('../lib/innertube')

function TrackRow({ t, list, i, onAdd, onRemove, onMove, num }: { t: Track; list: Track[]; i: number; onAdd?: (t: Track) => void; onRemove?: () => void; onMove?: (d: -1 | 1) => void; num?: boolean }) {
  const m = useMusic()
  return (
    <div className={`track ${m.track?.id === t.id ? 'on' : ''}`}>
      {num && <span className="t-num">{i + 1}</span>}
      <button className="track-main" onClick={() => playTracks(list, i)}>
        <img src={t.thumbnail || undefined} alt="" loading="lazy" />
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
      {!onMove && <OfflineBtn t={t} />}
      {onAdd && (
        <button className="icon-btn small" onClick={() => onAdd(t)} aria-label="Ajouter à une playlist">
          <Icon name="plus" size={18} />
        </button>
      )}
      {onMove && (
        <span className="t-move">
          <button onClick={() => onMove(-1)} disabled={i === 0} aria-label="Monter">▲</button>
          <button onClick={() => onMove(1)} disabled={i === list.length - 1} aria-label="Descendre">▼</button>
        </span>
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
  useBlocked() // la page suit la liste noire
  const found = filterTracks(res.data ?? [])
  const shelves = [...(home.data ?? []), ...(explore.data ?? [])].map((s) => ({ ...s, items: filterTracks(s.items) })).filter((s) => s.items.length)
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
        <PlaylistView pl={pl} off={off} onBack={() => setOpenList(null)} onRename={() => setNaming({ id: pl.id, name: pl.name })} />
      ) : q ? (
        res.error ? <ErrorBox error={res.error} /> : !res.data ? <span className="spinner" /> : (
          <div className="track-list">
            {!found.length && <p className="muted">Aucun titre (ou artiste exclu dans Réglages → Filtres et langue).</p>}
            {found.map((t, i) => (
              <TrackRow key={t.id + i} t={t} list={found} i={i} onAdd={setAdding} />
            ))}
          </div>
        )
      ) : (
        <>
        <RobotCheck compact />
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
                {p.tracks[0] ? <img src={p.tracks[0].thumbnail || undefined} alt="" /> : <span className="pl-cover"><Icon name="music" size={36} /></span>}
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
        {home.error ? <ErrorBox error={home.error} /> : !home.data ? <span className="spinner" /> : shelves.map((s, n) => (
          <section key={n + s.title}>
            <h2>{s.title}</h2>
            <div className="album-row">
              {s.items.map((t, i) => (
                <div key={t.id + i} className="album">
                  <button className="album-play" onClick={() => playTracks(s.items, i)}>
                    <img src={t.thumbnail || undefined} alt="" loading="lazy" />
                  </button>
                  <strong>{t.title}</strong>
                  <small onClick={() => t.artistId && nav(`/artist/${t.artistId}`)} className={t.artistId ? 'artist-link' : ''}>
                    {t.artist}
                    <button className="link" onClick={() => setAdding(t)} aria-label="Ajouter à une playlist">
                      {' '}
                      +
                    </button>
                  </small>
                  <OfflineBtn t={t} />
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

const clockSec = (d?: string) => (d && /^\d+(:\d+)+$/.test(d) ? d.split(':').reduce((a, x) => a * 60 + Number(x), 0) : 0)
const longTime = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}` : `${Math.max(1, Math.round(s / 60))} min`)

/** Une playlist : lecture en haut ; renommer, supprimer et retirer des titres seulement en mode « Modifier ». */
function PlaylistView({ pl, off, onBack, onRename }: { pl: LocalPlaylist; off: ReturnType<typeof useOffline>; onBack: () => void; onRename: () => void }) {
  const [edit, setEdit] = useState(false)
  const [ask, setAsk] = useState(false)
  const tracks = pl.tracks as Track[]
  const total = tracks.reduce((a, t) => a + clockSec(t.duration), 0)
  const have = tracks.filter((t) => off.saved[t.id]).length
  const busy = tracks.some((t) => off.progress[t.id] !== undefined)
  const move = (i: number, d: -1 | 1) => {
    const next = tracks.slice()
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    setPlaylistTracks(pl.id, next)
  }
  return (
    <section>
      <button className="btn ghost small" onClick={onBack}>
        <Icon name="back" size={16} /> Playlists
      </button>
      <div className="pl-hero">
        {tracks[0] ? <img src={tracks[0].thumbnail || undefined} alt="" /> : <span className="pl-cover"><Icon name="music" size={36} /></span>}
        <div style={{ minWidth: 0 }}>
          <h2>{pl.name}</h2>
          <span className="muted">
            {tracks.length} titre{tracks.length > 1 ? 's' : ''}
            {total > 0 ? ` · ${longTime(total)}` : ''}
            {tracks.length > 0 && have === tracks.length ? ' · hors ligne' : ''}
          </span>
        </div>
      </div>
      <div className="pl-main">
        <button className="btn" disabled={!tracks.length} onClick={() => playTracks(tracks, 0)}>
          <Icon name="play" size={16} fill /> Lire
        </button>
        <button className="btn ghost" disabled={!tracks.length} onClick={() => playTracks([...tracks].sort(() => Math.random() - 0.5), 0)}>
          <Icon name="refresh" size={16} /> Aléatoire
        </button>
        <button
          className="icon-btn"
          disabled={!tracks.length || busy || have === tracks.length}
          onClick={() => saveAllOffline(tracks)}
          aria-label={busy ? `Téléchargement ${have}/${tracks.length}` : 'Télécharger tout'}
          title={`Hors ligne : ${have}/${tracks.length}`}
        >
          {busy ? <small>{have}/{tracks.length}</small> : <Icon name={have === tracks.length && tracks.length ? 'check' : 'download'} size={18} />}
        </button>
        <button className={`icon-btn ${edit ? 'on' : ''}`} onClick={() => setEdit(!edit)} aria-label="Modifier la playlist">
          {edit ? <Icon name="check" size={18} /> : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>}
        </button>
      </div>
      {edit && (
        <div className="pl-edit">
          <p>Mode modification : range les titres avec ▲ ▼, retire-les avec ✕. Touche ✓ pour terminer.</p>
          <button className="btn ghost small" onClick={onRename}>
            <Icon name="settings" size={16} /> Renommer
          </button>
          <button className="btn ghost small danger" onClick={() => setAsk(true)}>
            <Icon name="trash" size={16} /> Supprimer la playlist
          </button>
        </div>
      )}
      {tracks.length === 0 && <p className="muted">Playlist vide : cherche un titre et touche « + » pour l’ajouter.</p>}
      <div className="track-list">
        {tracks.map((t, i) => (
          <TrackRow key={t.id} t={t} list={tracks} i={i} num onRemove={edit ? () => toggleInPlaylist(pl.id, t) : undefined} onMove={edit ? (d) => move(i, d) : undefined} />
        ))}
      </div>
      <Sheet open={ask} onClose={() => setAsk(false)} title="Supprimer la playlist ?">
        <div className="confirm-box">
          <p>
            « {pl.name} » et ses {tracks.length} titres seront retirés. Les musiques téléchargées restent dans « Hors ligne ».
          </p>
          <div className="row">
            <button className="btn ghost" onClick={() => setAsk(false)}>
              Annuler
            </button>
            <button className="btn danger-fill" onClick={() => (setAsk(false), deletePlaylist(pl.id), onBack())}>
              Supprimer
            </button>
          </div>
        </div>
      </Sheet>
    </section>
  )
}
