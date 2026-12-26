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
import { offlineBlob, removeAllOffline, useOffline, useQueue } from '../lib/offline'
import { copyAll, dropAllFiles, stopCopy, useMusicFiles } from '../lib/musicFiles'
import { isNative } from '../lib/nativeFetch'
import { OfflineBtn } from '../components/OfflineBtn'
import { BatteryRow } from '../components/BatteryRow'
import { RobotCheck } from '../components/RobotCheck'
import { Cover, PlaylistView, pinnedFirst } from '../components/Playlists'
import { DownloadStatus } from '../components/DownloadStatus'
import { ImportSheet, ImportStatus } from '../components/ImportSheet'
import { Sheet } from '../components/Sheet'
import { toast } from '../lib/toast'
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

/** Titres écoutables seulement dans l'appli : les copier dans les fichiers du téléphone. */
function FilesRow({ tracks, sizes }: { tracks: Track[]; sizes: Record<string, { size: number }> }) {
  const f = useMusicFiles()
  if (f.busy)
    return (
      <div className="imp-status">
        <div>
          <strong>
            Copie dans Musique/Ecrin : {f.busy.done} / {f.busy.total}
          </strong>
          <i>
            <b style={{ width: `${(f.busy.done / (f.busy.total || 1)) * 100}%` }} />
          </i>
        </div>
        <button className="btn small" onClick={stopCopy}>
          Arrêter
        </button>
      </div>
    )
  const todo = tracks.filter((t) => !f.files[t.id])
  if (!todo.length) return <p className="muted">Dans tes fichiers : Musique › Ecrin</p>
  const mb = Math.max(1, Math.round(todo.reduce((a, t) => a + (sizes[t.id]?.size ?? 0), 0) / 1e6))
  return (
    <button className="btn ghost files-btn" onClick={() => void copyAll(tracks, offlineBlob)}>
      <Icon name="download" size={16} /> Copier {todo.length} titre{todo.length > 1 ? 's' : ''} dans mes fichiers · {mb} Mo
    </button>
  )
}

const weight = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace('.', ',')} Go` : `${Math.max(1, Math.round(b / 1e6))} Mo`)
/** Tout supprimer d'un coup, ou seulement les copies faites dans les fichiers. */
function DeleteAll({ tracks, sizes }: { tracks: Track[]; sizes: Record<string, { size: number }> }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const { files } = useMusicFiles()
  const queue = useQueue()
  const inApp = tracks.reduce((a, t) => a + (sizes[t.id]?.size ?? 0), 0)
  const copies = Object.keys(files)
  const inFiles = copies.reduce((a, id) => a + (sizes[id]?.size ?? 0), 0)
  const run = async (f: () => Promise<number>, ok: string) => {
    setBusy(true)
    try {
      const left = await f()
      toast(left ? `${left} fichier(s) refusé(s) par Android : supprime-les dans Mes fichiers › Musique › Ecrin` : ok)
    } catch (e) {
      toast(`Suppression incomplète : ${(e as Error).message}`)
    } finally {
      setBusy(false)
      setOpen(false)
    }
  }
  return (
    <>
      <button className="btn ghost small danger-text del-all" onClick={() => setOpen(true)}>
        <Icon name="trash" size={16} /> Tout supprimer
      </button>
      <Sheet open={open} onClose={() => !busy && setOpen(false)} title="Supprimer les musiques téléchargées">
        <div className="as-body">
          <p className="muted">
            Tes playlists restent : les titres s’écouteront avec internet.
            {queue ? ` Les ${queue.left} téléchargements en attente seront annulés si tu supprimes tout.` : ''}
          </p>
          <button className="btn big danger" disabled={busy} onClick={() => void run(removeAllOffline, 'Musiques supprimées du téléphone')}>
            {busy ? 'Suppression…' : `Supprimer les ${tracks.length} titres · libère ${weight(inApp + inFiles)}`}
          </button>
          {copies.length > 0 && (
            <button className="btn ghost" disabled={busy} onClick={() => void run(dropAllFiles, 'Copies supprimées, les titres restent dans l’appli')}>
              Seulement les copies dans mes fichiers · {weight(inFiles)}
            </button>
          )}
          <button className="btn ghost" disabled={busy} onClick={() => setOpen(false)}>
            Annuler
          </button>
        </div>
      </Sheet>
    </>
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
            <DeleteAll tracks={savedTracks} sizes={off.saved} />
            {isNative() && <FilesRow tracks={savedTracks} sizes={off.saved} />}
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
