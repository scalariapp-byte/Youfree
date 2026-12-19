import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from './Icon'
import { DragList } from './DragList'
import { deletePlaylist, importPlaylist, renamePlaylist, setPlaylistTracks, usePlaylists, type LocalPlaylist } from '../lib/storage'
import { getPlaylistFull } from '../lib/youtube'
import { playTracks } from '../lib/music'

const toast = (m: string) => window.dispatchEvent(new CustomEvent('youfree:toast', { detail: m }))

/** Bibliothèque › Playlists : mes playlists (vidéos et musique), import depuis YouTube. */
export function VideoPlaylists() {
  const lists = usePlaylists()
  const [open, setOpen] = useState<string | null>(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const cur = lists.find((p) => p.id === open)
  const importIt = async () => {
    const id = url.match(/[?&]list=([\w-]+)/)?.[1] ?? (/^(PL|OL|UU|FL|RD)[\w-]+$/.test(url.trim()) ? url.trim() : '')
    if (!id) return toast('Colle le lien d’une playlist YouTube (il contient « list= »)')
    setBusy(true)
    try {
      const r = await getPlaylistFull(id)
      const p = importPlaylist(r.title, r.videos.map((v) => ({ id: v.id, title: v.title, artist: v.channelTitle, thumbnail: v.thumbnail })))
      toast(`« ${r.title} » importée (${r.videos.length} vidéos)`)
      setUrl('')
      setOpen(p.id)
    } catch (e) {
      toast(`Import impossible : ${(e as Error).message}`)
    }
    setBusy(false)
  }
  if (cur) return <PlaylistDetail p={cur} onBack={() => setOpen(null)} />
  return (
    <div className="vpl">
      <form
        className="my-search"
        onSubmit={(e) => {
          e.preventDefault()
          importIt()
        }}
      >
        <Icon name="link" size={16} />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Importer : coller le lien d’une playlist YouTube" />
        <button className="btn" disabled={busy || !url.trim()}>
          {busy ? '…' : 'Importer'}
        </button>
      </form>
      {!lists.length && <p className="muted">Aucune playlist. Ajoute une vidéo avec ⋮ → « Ajouter à une playlist », ou importe-en une.</p>}
      <div className="vpl-grid">
        {lists.map((p) => (
          <button key={p.id} className="vpl-card" onClick={() => setOpen(p.id)}>
            <span className="vpl-cover">
              {p.tracks.slice(0, 4).map((t) => (
                <img key={t.id} src={t.thumbnail || `https://i.ytimg.com/vi/${t.id}/mqdefault.jpg`} alt="" loading="lazy" />
              ))}
              {!p.tracks.length && <Icon name="music" size={30} />}
            </span>
            <strong>{p.name}</strong>
            <small>{p.tracks.length} élément(s)</small>
          </button>
        ))}
      </div>
    </div>
  )
}

function PlaylistDetail({ p, onBack }: { p: LocalPlaylist; onBack: () => void }) {
  const nav = useNavigate()
  const play = (i: number) => p.tracks[i] && nav(`/watch/${p.tracks[i].id}?list=${p.id}&i=${i}`)
  return (
    <div className="vpl-detail">
      <button className="link" onClick={onBack}>
        ‹ Playlists
      </button>
      <h2>{p.name}</h2>
      <div className="pl-actions">
        <button className="btn" disabled={!p.tracks.length} onClick={() => play(0)}>
          <Icon name="play" size={16} fill /> Lire les vidéos
        </button>
        <button className="btn ghost" disabled={!p.tracks.length} onClick={() => playTracks(p.tracks)}>
          <Icon name="music" size={16} /> Écouter (son seul)
        </button>
        <button className="btn ghost" disabled={p.tracks.length < 2} onClick={() => setPlaylistTracks(p.id, [...p.tracks].sort(() => Math.random() - 0.5))}>
          Mélanger
        </button>
        <button
          className="btn ghost"
          onClick={() => {
            const n = prompt('Nouveau nom', p.name)?.trim()
            if (n) renamePlaylist(p.id, n)
          }}
        >
          Renommer
        </button>
        <button className="btn ghost danger" onClick={() => confirm(`Supprimer « ${p.name} » ?`) && (deletePlaylist(p.id), onBack())}>
          Supprimer
        </button>
      </div>
      <p className="muted small-hint">Glisse ⠿ pour changer l’ordre.</p>
      <DragList
        items={p.tracks}
        keyOf={(t) => t.id}
        onChange={(l) => setPlaylistTracks(p.id, l)}
        render={(t) => (
          <div className="vpl-row">
            <button className="vpl-item" onClick={() => play(p.tracks.indexOf(t))}>
              <img src={t.thumbnail || `https://i.ytimg.com/vi/${t.id}/mqdefault.jpg`} alt="" loading="lazy" />
              <span className="sm-text">
                <strong>{t.title}</strong>
                <small>{t.artist}</small>
              </span>
            </button>
            <button className="icon-btn small" onClick={() => setPlaylistTracks(p.id, p.tracks.filter((x) => x.id !== t.id))} aria-label="Retirer">
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
      />
    </div>
  )
}
