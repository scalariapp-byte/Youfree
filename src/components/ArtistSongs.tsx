import { useEffect, useRef, useState } from 'react'
import { onMobileData, saveAllOffline, useOffline } from '../lib/offline'
import { getPlaylists, getSettings, setPlaylistTracks, upsertPlaylist, usePlaylists } from '../lib/storage'
import { filterTracks } from '../lib/topics'
import { playTracks } from '../lib/music'
import { DEVICE, isNative } from '../lib/nativeFetch'
import { toast } from '../lib/toast'
import type { Track } from '../lib/innertube'
import { Icon } from './Icon'
import { Sheet } from './Sheet'

type Songs = { tracks: Track[]; missed: number }
/** Discographies déjà lues depuis l'ouverture de l'appli. */
const known = new Map<string, Songs>()
const secs = (d?: string) => (d ?? '').split(':').reduce((a, x) => a * 60 + (Number(x) || 0), 0)
const NEW = 'new'
const NONE = 'none'

/** Toutes les musiques d'un artiste : écouter, télécharger, ranger dans une playlist. */
export function ArtistSongs({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false)
  const [got, setGot] = useState<Songs | null>(known.get(id) ?? null)
  const [step, setStep] = useState('')
  const [error, setError] = useState('')
  const [save, setSave] = useState(true)
  const [into, setInto] = useState(NEW)
  const [data, setData] = useState(false)
  const alive = useRef(true)
  const lists = usePlaylists()
  const off = useOffline()
  useEffect(() => {
    alive.current = true
    return () => void (alive.current = false)
  }, [])
  const mine = lists.find((p) => p.src === `artist:${id}`)
  const tracks = filterTracks(got?.tracks ?? [])
  const todo = tracks.filter((t) => !off.saved[t.id])
  // Environ 1 Mo par minute (130 kbit/s).
  const mb = Math.max(1, Math.round((todo.reduce((a, t) => a + (secs(t.duration) || 210), 0) * 130) / 8 / 1000))
  const native = isNative()

  const load = async (): Promise<Track[]> => {
    if (got) return tracks
    setError('')
    setStep('Recherche des titres…')
    try {
      const r = await (await import('../lib/innertube')).artistSongs(id, { stop: () => !alive.current, onStep: (d, n, f) => alive.current && setStep(`${f} titres trouvés · disque ${d} / ${n}`) })
      if (!alive.current) return []
      if (!r.tracks.length) throw new Error('YouTube Music ne donne aucun titre pour cet artiste.')
      // Lecture incomplète : relue la prochaine fois.
      if (!r.missed) known.set(id, r)
      setGot(r)
      return filterTracks(r.tracks)
    } catch (e) {
      if (alive.current) setError((e as Error).message)
      return []
    } finally {
      if (alive.current) setStep('')
    }
  }
  const go = () => {
    // Beaucoup de données sur le forfait : demandé une fois, avec la taille.
    if (native && save && todo.length && onMobileData() && !data) return setData(true)
    setData(false)
    let where = ''
    if (into === NEW) where = upsertPlaylist(`artist:${id}`, name, tracks).name
    else if (into !== NONE) {
      const p = getPlaylists().find((x) => x.id === into)
      if (p) {
        const has = new Set(p.tracks.map((t) => t.id))
        setPlaylistTracks(p.id, [...p.tracks, ...tracks.filter((t) => !has.has(t.id))])
        where = p.name
      }
    }
    if (native && save) void saveAllOffline(tracks)
    toast([where && `${tracks.length} titres dans « ${where} »`, native && save && todo.length && `${todo.length} en téléchargement`].filter(Boolean).join(' · ') || 'Déjà tout enregistré')
    setOpen(false)
  }
  return (
    <>
      <div className="pl-main">
        <button className="btn" onClick={() => (setSave(false), into === NONE && setInto(NEW), setOpen(true), void load())}>
          <Icon name="plus" size={16} /> Tout ajouter à une playlist
        </button>
        <button className="btn ghost" onClick={() => (setSave(true), setOpen(true), void load())}>
          <Icon name="download" size={16} /> Tout télécharger
        </button>
        <button className="btn ghost" disabled={!!step} onClick={() => void load().then((l) => void (l.length && playTracks(l, 0)))}>
          <Icon name="play" size={16} fill /> Tout écouter
        </button>
      </div>
      {!open && (step || error) && <p className="muted">{step || error}</p>}
      <Sheet open={open} onClose={() => (setOpen(false), setData(false))} title={`Toutes les musiques de ${name}`}>
        {error ? (
          <div className="as-body">
            <p>{error}</p>
            <button className="btn" onClick={() => void load()}>
              Réessayer
            </button>
          </div>
        ) : !got ? (
          <div className="as-body">
            <span className="spinner" />
            <p className="muted">{step}</p>
          </div>
        ) : (
          <div className="as-body">
            <p>
              <strong>{tracks.length} titres</strong>
              <span className="muted"> · singles et albums, sans les doublons{got.missed ? ` · ${got.missed} disque(s) illisible(s), réessaie plus tard` : ''}</span>
            </p>
            {native && (
              <label className="as-row">
                <input type="checkbox" className="pl-check" checked={save} onChange={(e) => (setSave(e.target.checked), setData(false))} />
                <span>
                  Télécharger sur le {DEVICE}
                  <small>{todo.length ? `${todo.length} titres · environ ${mb >= 1000 ? `${(mb / 1000).toFixed(1).replace('.', ',')} Go` : `${mb} Mo`}${getSettings().musicFiles ? ' à télécharger, le double en place (copie dans tes fichiers)' : ''}` : 'Tout est déjà enregistré'}</small>
                </span>
              </label>
            )}
            <label className="as-row as-list">
              <span>Ranger dans</span>
              <select value={into} onChange={(e) => setInto(e.target.value)}>
                <option value={NEW}>{mine ? `« ${mine.name} » (compléter)` : `Nouvelle playlist « ${name} »`}</option>
                {lists.filter((p) => p !== mine).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                <option value={NONE}>Aucune playlist</option>
              </select>
            </label>
            {data && <p className="as-warn">Tu es sur ton forfait mobile : environ {mb} Mo seront utilisés. Touche encore pour confirmer.</p>}
            <button className="btn big" disabled={!tracks.length || (into === NONE && !(native && save && todo.length))} onClick={go}>
              {data ? 'Oui, utiliser mon forfait' : native && save && todo.length ? 'Télécharger' : 'Ajouter'}
            </button>
          </div>
        )}
      </Sheet>
    </>
  )
}
