import { useZone } from '../lib/layout'
import { Fragment, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAsync } from '../lib/useAsync'
import { ErrorBox } from '../components/ErrorBox'
import { Icon } from '../components/Icon'
import { playTracks, usePlayingId } from '../lib/music'
import { AddToPlaylist } from '../components/AddToPlaylist'
import { filterTracks } from '../lib/topics'
import { useBlocked, usePlaylists } from '../lib/storage'
import { useOffline } from '../lib/offline'
import { OfflineBtn } from '../components/OfflineBtn'
import { BatteryRow } from '../components/BatteryRow'
import { RobotCheck } from '../components/RobotCheck'
import { Cover, PlaylistView, pinnedFirst } from '../components/Playlists'
import { DownloadStatus } from '../components/DownloadStatus'
import { ImportSheet, ImportStatus } from '../components/ImportSheet'
import type { Track } from '../lib/innertube'

const music = () => import('../lib/innertube')

function TrackRow({ t, list, i, onAdd }: { t: Track; list: Track[]; i: number; onAdd?: (t: Track) => void }) {
  const cur = usePlayingId()
  return (
    <div className={`track ${cur === t.id ? 'on' : ''}`}>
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
      <OfflineBtn t={t} />
      {onAdd && (
        <button className="icon-btn small" onClick={() => onAdd(t)} aria-label="Ajouter à une playlist">
          <Icon name="plus" size={18} />
        </button>
      )}
    </div>
  )
}

export function Music() {
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState<Track | null>(null)
  const [openList, setOpenList] = useState<string | null>(null)
  const [imp, setImp] = useState(false)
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
  const who = useAsync(async () => (q ? (await music()).musicArtists(q) : null), [q], q ? `music:a:${q}` : undefined)
  useBlocked() // la page suit la liste noire
  const found = filterTracks(res.data ?? [])
  const artists = (who.data ?? []).filter((a) => filterTracks([{ title: '', artist: a.name, artistId: a.id }]).length)
  const shelves = [...(home.data ?? []), ...(explore.data ?? [])].map((s) => ({ ...s, items: filterTracks(s.items) })).filter((s) => s.items.length)
  return (
    <div className="page music">
      <h1 className="page-title">Musique</h1>
      <form className="music-search" onSubmit={(e) => (e.preventDefault(), setQ((e.currentTarget.elements[0] as HTMLInputElement).value.trim()))}>
        <Icon name="search" size={18} />
        <input placeholder="Titres, artistes, albums…" enterKeyHint="search" />
      </form>
      <ImportSheet open={imp} onClose={() => setImp(false)} />
      <AddToPlaylist track={adding} open={!!adding} onClose={() => setAdding(null)} />
      {pl ? (
        <PlaylistView key={pl.id} p={pl} onBack={() => setOpenList(null)} />
      ) : q ? (
        res.error ? <ErrorBox error={res.error} /> : !res.data ? <span className="spinner" /> : (
          <div className="track-list">
            {artists.length > 0 && (
              <div className="artist-hits">
                {artists.map((a) => (
                  <Link key={a.id} to={`/artist/${a.id}`}>
                    <img src={a.thumbnail || undefined} alt="" />
                    <span>
                      <strong>{a.name}</strong>
                      <small>Artiste · toutes ses musiques</small>
                    </span>
                  </Link>
                ))}
              </div>
            )}
            {!found.length && <p className="muted">Aucun titre (ou artiste exclu dans Réglages → Filtres et langue).</p>}
            {found.map((t, i) => (
              <TrackRow key={t.id + i} t={t} list={found} i={i} onAdd={setAdding} />
            ))}
          </div>
        )
      ) : (
        <>
        <RobotCheck compact />
        <BatteryRow closable />
        {mz.keys.map((k) => (
          <Fragment key={k}>
            {k === 'playlists' ? (
              <>
        <section>
          <div className="section-head">
            <h2>Mes playlists</h2>
            <Link to="/library?tab=playlists" className="link">
              Tout gérer
            </Link>
          </div>
          <ImportStatus />
          <DownloadStatus />
          <div className="album-row">
            <button className="album" onClick={() => setImp(true)}>
              <span className="pl-cover new"><Icon name="download" size={36} /></span>
              <strong>Récupérer</strong>
              <small>Spotify, YouTube</small>
            </button>
            {pinnedFirst(lists).map((p) => (
              <button key={p.id} className="album" onClick={() => setOpenList(p.id)}>
                <Cover p={p} />
                <strong>{p.name}</strong>
                <small>
                  {p.tracks.length} titre{p.tracks.length > 1 ? 's' : ''}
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
