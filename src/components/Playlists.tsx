import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from './Icon'
import { DragList } from './DragList'
import { SyncJob, Wipe } from './Sync'
import { Sheet } from './Sheet'
import { DownloadStatus } from './DownloadStatus'
import { ImportSheet, ImportStatus } from './ImportSheet'
import { OfflineBtn } from './OfflineBtn'
import { createPlaylist, deletePlaylist, orderPlaylists, renamePlaylist, sendTracks, setPlaylistTracks, updatePlaylist, usePlaylists, type LocalPlaylist, type PlaylistTrack } from '../lib/storage'
import { saveAllOffline, useOffline } from '../lib/offline'
import { playTracks, usePlayingId } from '../lib/music'
import { seconds } from '../lib/importer'
import { toast } from '../lib/toast'

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
const thumb = (t: PlaylistTrack) => t.thumbnail || `https://i.ytimg.com/vi/${t.id}/mqdefault.jpg`
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`
const longTime = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}` : `${Math.max(1, Math.round(s / 60))} min`)
/** Mélange équitable (Fisher-Yates) : `sort` au hasard favorisait les premiers titres. */
export function shuffled<T>(l: T[]) {
  const a = l.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
export const pinnedFirst = (l: LocalPlaylist[]) => [...l].sort((a, b) => Number(!!b.pin) - Number(!!a.pin))

export function Cover({ p }: { p: LocalPlaylist }) {
  const four = p.tracks.length >= 4 ? p.tracks.slice(0, 4) : p.tracks.slice(0, 1)
  return (
    <span className="pl-mosaic" data-n={four.length}>
      {four.map((t) => (
        <img key={t.id} src={thumb(t)} alt="" loading="lazy" />
      ))}
      {!four.length && <Icon name="music" size={32} />}
    </span>
  )
}

/** Petite fenêtre de saisie (la boîte « prompt » du système est laide, et bloquée sur certains téléphones). */
function Ask({ title, value, hint, choices = [], onOk, onClose }: { title: string; value: string; hint: string; choices?: string[]; onOk: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState(value)
  return (
    <Sheet open onClose={onClose} title={title}>
      <form className="music-search" onSubmit={(e) => (e.preventDefault(), onOk(v.trim()))}>
        <Icon name="music" size={18} />
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder={hint} enterKeyHint="done" />
        <button className="link">OK</button>
      </form>
      {choices.length > 0 && (
        <div className="chips-wrap">
          {choices.map((c) => (
            <button key={c} className="chip" onClick={() => onOk(c)}>
              {c}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  )
}

type Sort = 'mine' | 'name' | 'size' | 'new'

/** Toutes les playlists : chercher, trier, ranger en dossiers, épingler, importer. */
export function Playlists({ open, onOpen }: { open: string | null; onOpen: (id: string | null) => void }) {
  const lists = usePlaylists()
  const [q, setQ] = useState('')
  const [folder, setFolder] = useState('')
  const [sort, setSort] = useState<Sort>('mine')
  const [edit, setEdit] = useState(false)
  const [imp, setImp] = useState(false)
  const [naming, setNaming] = useState(false)
  const [filing, setFiling] = useState<LocalPlaylist | null>(null)
  const cur = lists.find((p) => p.id === open)
  if (cur) return <PlaylistView key={cur.id} p={cur} onBack={() => onOpen(null)} />
  const folders = [...new Set(lists.flatMap((p) => (p.folder ? [p.folder] : [])))].sort((a, b) => a.localeCompare(b))
  const inFolder = folders.includes(folder) ? folder : ''
  const found = lists.filter((p) => (!inFolder || p.folder === inFolder) && (!q.trim() || plain(p.name).includes(plain(q.trim()))))
  const sorted = sort === 'mine' ? found : [...found].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'size' ? b.tracks.length - a.tracks.length : lists.indexOf(b) - lists.indexOf(a)))
  return (
    <div className="pls">
      <div className="pl-top">
        <button className="btn" onClick={() => setNaming(true)}>
          <Icon name="plus" size={16} /> Nouvelle
        </button>
        <button className="btn ghost" onClick={() => setImp(true)}>
          <Icon name="download" size={16} /> Importer
        </button>
        {lists.length > 0 && (
          <button className={`btn ghost ${edit ? 'on' : ''}`} onClick={() => setEdit(!edit)}>
            <Icon name={edit ? 'check' : 'menu'} size={16} /> {edit ? 'Terminé' : 'Ranger'}
          </button>
        )}
      </div>
      <ImportStatus />
      <DownloadStatus />
      <SyncJob />
      <Wipe kind="lists" />
      {!edit && lists.length > 5 && (
        <label className="ms-search lib-search">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher une playlist" />
        </label>
      )}
      {!edit && folders.length > 0 && (
        <div className="chips-wrap">
          {['', ...folders].map((f) => (
            <button key={f} className={`chip ${inFolder === f ? 'on' : ''}`} onClick={() => setFolder(f)}>
              {f || 'Toutes'}
            </button>
          ))}
        </div>
      )}
      {!edit && lists.length > 2 && (
        <div className="segmented pl-sort">
          {([['mine', 'Mon ordre'], ['name', 'A → Z'], ['size', 'Taille'], ['new', 'Récentes']] as [Sort, string][]).map(([k, l]) => (
            <button key={k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>
              {l}
            </button>
          ))}
        </div>
      )}
      {!lists.length && <p className="muted">Aucune playlist. Crée-en une, ou récupère celles de Spotify et de YouTube avec « Importer ».</p>}
      {!!lists.length && !sorted.length && <p className="muted">Aucune playlist trouvée.</p>}
      {edit && lists.length > 0 ? (
        <>
          <p className="muted small-hint">Glisse ⠿ pour changer l’ordre. ★ épingle en tête, le dossier regroupe.</p>
          <DragList
            items={lists}
            keyOf={(p) => p.id}
            onChange={(l) => orderPlaylists(l.map((p) => p.id))}
            render={(p) => (
              <div className="pl-line">
                <Cover p={p} />
                <span className="sm-text">
                  <strong>{p.name}</strong>
                  <small>
                    {plural(p.tracks.length, 'titre')}
                    {p.folder ? ` · ${p.folder}` : ''}
                  </small>
                </span>
                <button className={`icon-btn small ${p.pin ? 'on' : ''}`} onClick={() => updatePlaylist(p.id, { pin: !p.pin })} aria-label={p.pin ? 'Ne plus épingler' : 'Épingler'}>
                  {p.pin ? '★' : '☆'}
                </button>
                <button className="btn ghost small" onClick={() => setFiling(p)}>
                  Dossier
                </button>
              </div>
            )}
          />
        </>
      ) : (
        <div className="pl-grid">
          {pinnedFirst(sorted).map((p) => (
            <button key={p.id} className="pl-card" onClick={() => onOpen(p.id)}>
              <Cover p={p} />
              <strong>
                {p.pin && '★ '}
                {p.name}
              </strong>
              <small>
                {plural(p.tracks.length, 'titre')}
                {p.folder ? ` · ${p.folder}` : ''}
              </small>
            </button>
          ))}
        </div>
      )}
      <ImportSheet open={imp} onClose={() => setImp(false)} />
      {naming && <Ask title="Nouvelle playlist" value="" hint="Nom de la playlist" onClose={() => setNaming(false)} onOk={(n) => n && (setNaming(false), onOpen(createPlaylist(n).id))} />}
      {filing && <Ask title={`Dossier de « ${filing.name} »`} value={filing.folder ?? ''} hint="Nom du dossier (vide : aucun)" choices={folders} onClose={() => setFiling(null)} onOk={(f) => (updatePlaylist(filing.id, { folder: f || undefined }), setFiling(null))} />}
    </div>
  )
}

/** Une playlist : écouter, chercher ; en mode « Modifier » : ordre, tri, sélection, déplacer, copier, retirer. */
export function PlaylistView({ p, onBack }: { p: LocalPlaylist; onBack: () => void }) {
  const lists = usePlaylists()
  const off = useOffline()
  const playing = usePlayingId()
  const nav = useNavigate()
  const [edit, setEdit] = useState(false)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [ask, setAsk] = useState<'' | 'delete' | 'name' | 'move' | 'copy' | 'missing'>('')
  const tracks = p.tracks
  const total = tracks.reduce((a, t) => a + seconds(t.duration), 0)
  const have = tracks.filter((t) => off.saved[t.id]).length
  const busy = tracks.some((t) => off.progress[t.id] !== undefined)
  const nq = plain(q.trim())
  const shown = nq ? tracks.filter((t) => plain(`${t.title} ${t.artist}`).includes(nq)) : tracks
  const allIn = shown.length > 0 && shown.every((t) => sel.has(t.id))
  const flip = (id: string) => setSel((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])))
  const sortBy = (f: (t: PlaylistTrack) => string) => setPlaylistTracks(p.id, [...tracks].sort((a, b) => f(a).localeCompare(f(b), undefined, { numeric: true })))
  const send = (to: LocalPlaylist, move: boolean) => {
    sendTracks(p.id, to.id, sel, move)
    toast(`${plural(sel.size, 'titre')} ${move ? 'déplacé' : 'copié'}${sel.size > 1 ? 's' : ''} dans « ${to.name} »`)
    setSel(new Set())
    setAsk('')
  }
  const row = (t: PlaylistTrack) => (
    <div className={`track ${playing === t.id ? 'on' : ''}`} key={t.id}>
      {edit && <input type="checkbox" className="pl-check" checked={sel.has(t.id)} onChange={() => flip(t.id)} aria-label={`Choisir ${t.title}`} />}
      <button className="track-main" onClick={() => (edit ? flip(t.id) : playTracks(tracks, tracks.indexOf(t)))}>
        <img src={thumb(t)} alt="" loading="lazy" />
        <span>
          <strong>{t.title}</strong>
          <small>{t.artist}</small>
        </span>
      </button>
      {!edit && t.artistId && (
        <Link to={`/artist/${t.artistId}`} className="icon-btn small" aria-label="Artiste">
          <Icon name="user" size={16} />
        </Link>
      )}
      {t.duration && <small className="muted">{t.duration}</small>}
      {!edit && <OfflineBtn t={t} />}
    </div>
  )
  return (
    <section className="pl-view">
      <button className="btn ghost small" onClick={onBack}>
        <Icon name="back" size={16} /> Playlists
      </button>
      <div className="pl-hero">
        <Cover p={p} />
        <div style={{ minWidth: 0 }}>
          <h2>{p.name}</h2>
          <span className="muted">
            {plural(tracks.length, 'titre')}
            {total > 0 ? ` · ${longTime(total)}` : ''}
            {tracks.length > 0 && have === tracks.length ? ' · hors ligne' : ''}
          </span>
        </div>
      </div>
      <div className="pl-main">
        <button className="btn" disabled={!tracks.length} onClick={() => playTracks(tracks, 0)}>
          <Icon name="play" size={16} fill /> Écouter
        </button>
        <button className="btn ghost" disabled={!tracks.length} onClick={() => playTracks(shuffled(tracks), 0)}>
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
        <button className={`icon-btn ${edit ? 'on' : ''}`} onClick={() => (setEdit(!edit), setSel(new Set()), setQ(''))} aria-label="Modifier la playlist">
          <Icon name={edit ? 'check' : 'menu'} size={18} />
        </button>
      </div>
      {!edit && tracks.length > 0 && (
        <button className="link pl-video" onClick={() => nav(`/watch/${tracks[0].id}?list=${p.id}&i=0`)}>
          Regarder les vidéos ›
        </button>
      )}
      <ImportStatus />
      <DownloadStatus />
      {!!p.missing?.length && (
        <button className="link pl-video" onClick={() => setAsk('missing')}>
          {plural(p.missing.length, 'titre')} introuvable{p.missing.length > 1 ? 's' : ''} ›
        </button>
      )}
      {edit && (
        <div className="pl-edit">
          <p>Glisse ⠿ pour l’ordre, coche des titres pour les déplacer. Touche ✓ pour terminer.</p>
          <button className="btn ghost small" onClick={() => setAsk('name')}>
            Renommer
          </button>
          <button className="btn ghost small" onClick={() => sortBy((t) => t.title)}>
            Trier par titre
          </button>
          <button className="btn ghost small" onClick={() => sortBy((t) => `${t.artist} ${t.title}`)}>
            Trier par artiste
          </button>
          <button className="btn ghost small" onClick={() => setPlaylistTracks(p.id, [...tracks].reverse())}>
            Inverser
          </button>
          <button className="btn ghost small danger" onClick={() => setAsk('delete')}>
            <Icon name="trash" size={16} /> Supprimer
          </button>
        </div>
      )}
      {tracks.length > 8 && (
        <label className="ms-search lib-search">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher dans la playlist" />
        </label>
      )}
      {!tracks.length && <p className="muted">Playlist vide : cherche un titre dans Musique et touche « + » pour l’ajouter.</p>}
      {!!tracks.length && !shown.length && <p className="muted">Aucun titre trouvé.</p>}
      {edit && !nq ? <DragList items={tracks} keyOf={(t) => t.id} onChange={(l) => setPlaylistTracks(p.id, l)} render={row} /> : <div className="track-list">{shown.map(row)}</div>}
      {edit && (
        <div className="pl-bar">
          <div className="pl-pick">
            <span>{sel.size ? `${sel.size} choisi${sel.size > 1 ? 's' : ''}` : 'Coche des titres'}</span>
            <button className="link" disabled={!shown.length} onClick={() => setSel(allIn ? new Set([...sel].filter((id) => !shown.some((t) => t.id === id))) : new Set([...sel, ...shown.map((t) => t.id)]))}>
              {allIn ? 'Tout décocher' : `Tout sélectionner (${shown.length})`}
            </button>
          </div>
          <button disabled={!sel.size} onClick={() => setPlaylistTracks(p.id, [...tracks.filter((t) => sel.has(t.id)), ...tracks.filter((t) => !sel.has(t.id))])}>
            En haut
          </button>
          <button disabled={!sel.size} onClick={() => setAsk('move')}>
            Déplacer
          </button>
          <button disabled={!sel.size} onClick={() => setAsk('copy')}>
            Copier
          </button>
          <button disabled={!sel.size} className="danger" onClick={() => (setPlaylistTracks(p.id, tracks.filter((t) => !sel.has(t.id))), setSel(new Set()))}>
            Retirer
          </button>
        </div>
      )}
      {ask === 'name' && <Ask title="Renommer la playlist" value={p.name} hint="Nom de la playlist" onClose={() => setAsk('')} onOk={(n) => n && (renamePlaylist(p.id, n), setAsk(''))} />}
      <Sheet open={ask === 'move' || ask === 'copy'} onClose={() => setAsk('')} title={ask === 'move' ? 'Déplacer vers…' : 'Copier vers…'}>
        <div className="sheet-list">
          <button onClick={() => send(createPlaylist(`${p.name} (suite)`), ask === 'move')}>
            <Icon name="plus" /> Nouvelle playlist
          </button>
          {lists.filter((x) => x.id !== p.id).map((x) => (
            <button key={x.id} onClick={() => send(x, ask === 'move')}>
              <Icon name="music" /> {x.name}
              <small>{plural(x.tracks.length, 'titre')}</small>
            </button>
          ))}
        </div>
      </Sheet>
      <Sheet open={ask === 'missing'} onClose={() => setAsk('')} title="Titres introuvables">
        <p className="muted">Absents de YouTube Music ou trop différents pour être sûrs. Ajoute-les à la main depuis la recherche.</p>
        <ul className="pl-missing">
          {p.missing?.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
        <button className="btn ghost" onClick={() => (updatePlaylist(p.id, { missing: undefined }), setAsk(''))}>
          Oublier cette liste
        </button>
      </Sheet>
      <Sheet open={ask === 'delete'} onClose={() => setAsk('')} title="Supprimer la playlist ?">
        <div className="confirm-box">
          <p>
            « {p.name} » et ses {plural(tracks.length, 'titre')} seront retirés. Les musiques téléchargées restent dans « Hors ligne ».
          </p>
          <div className="row">
            <button className="btn ghost" onClick={() => setAsk('')}>
              Annuler
            </button>
            <button className="btn danger-fill" onClick={() => (setAsk(''), deletePlaylist(p.id), onBack())}>
              Supprimer
            </button>
          </div>
        </div>
      </Sheet>
    </section>
  )
}
