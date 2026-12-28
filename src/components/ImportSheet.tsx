import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sheet } from './Sheet'
import { Icon } from './Icon'
import { cancelImport, importLists, importYoutube, readFiles, runImport, spotifyLink, spotifyPublic, spotifyWindow, useImport, type ListIn } from '../lib/importer'
import { useAccount } from '../lib/google'
import { importPlaylist } from '../lib/storage'
import { getPlaylistFull } from '../lib/youtube'
import { isNative } from '../lib/nativeFetch'
import { toast } from '../lib/toast'

/** Récupérer ses playlists : Spotify (compte, lien, fichier) et YouTube (compte, lien). */
export function ImportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [picked, setPicked] = useState<{ list: ListIn; on: boolean }[] | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const nav = useNavigate()
  const web = useAccount()?.mode === 'web'
  const close = () => (setPicked(null), setErr(''), onClose())
  const run = async (label: string, f: () => Promise<void>) => {
    setBusy(label)
    setErr('')
    try {
      await f()
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy('')
  }
  // Une seule liste : import direct. Plusieurs : on choisit.
  const got = (l: ListIn[]) => {
    if (!l.length) return
    if (l.length === 1) return (importLists(l), toast(`Import de « ${l[0].name} » : ${l[0].tracks.length} titres`), close())
    setPicked(l.map((list) => ({ list, on: true })))
  }
  const link = () =>
    run('Lecture du lien…', async () => {
      const sp = spotifyLink(url)
      const yt = url.match(/[?&]list=([\w-]+)/)?.[1] ?? (/^(PL|OL|UU|FL|RD)[\w-]+$/.test(url.trim()) ? url.trim() : '')
      if (sp) {
        const l = await spotifyPublic(sp.kind, sp.id)
        // Le lecteur public s'arrête à 100 titres : au-delà, lecture de la page entière.
        const all = l.tracks.length >= 100 && isNative() ? await spotifyWindow(`https://open.spotify.com/${sp.kind}/${sp.id}`).catch(() => []) : []
        got(all[0]?.tracks.length > l.tracks.length ? all.slice(0, 1) : [l])
      } else if (yt) {
        const r = await getPlaylistFull(yt)
        if (!r.videos.length) throw new Error('Cette playlist est vide')
        importPlaylist(r.title, r.videos.map((v) => ({ id: v.id, title: v.title, artist: v.channelTitle, thumbnail: v.thumbnail })))
        toast(`« ${r.title} » importée (${r.videos.length} vidéos)`)
        close()
      } else throw new Error('Colle le lien d’une playlist Spotify ou YouTube')
      setUrl('')
    })
  const n = picked?.filter((p) => p.on).length ?? 0
  return (
    <Sheet open={open} onClose={close} title={picked ? 'Que veux-tu importer ?' : 'Récupérer mes playlists'}>
      {picked ? (
        <div className="imp">
          <button className="link" onClick={() => setPicked(picked.map((p) => ({ ...p, on: n < picked.length })))}>
            {n < picked.length ? 'Tout cocher' : 'Tout décocher'}
          </button>
          {picked.map((p, i) => (
            <label key={p.list.src + i} className="imp-pick">
              <input type="checkbox" checked={p.on} onChange={() => setPicked(picked.map((x, k) => (k === i ? { ...x, on: !x.on } : x)))} />
              <span>
                <strong>{p.list.name}</strong>
                <small>{p.list.tracks.length} titre{p.list.tracks.length > 1 ? 's' : ''}</small>
              </span>
            </label>
          ))}
          <button className="btn" disabled={!n} onClick={() => (toast(`Import de ${importLists(picked.filter((p) => p.on).map((p) => p.list))} playlists lancé`), close())}>
            Importer {n} playlist{n > 1 ? 's' : ''}
          </button>
        </div>
      ) : (
        <div className="imp">
          <form className="music-search" onSubmit={(e) => (e.preventDefault(), void link())}>
            <Icon name="link" size={18} />
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Lien Spotify ou YouTube" enterKeyHint="go" />
            <button className="link" disabled={!url.trim() || !!busy}>
              Importer
            </button>
          </form>
          <button className="imp-way" disabled={!!busy} onClick={() => run('Spotify ouvert…', async () => got(await spotifyWindow()))}>
            <span className="imp-ico" style={{ background: '#1ed760', color: '#000' }}>
              <Icon name="music" size={20} />
            </span>
            <span>
              <strong>Se connecter à Spotify</strong>
              <small>Toutes tes playlists et tes titres likés. Tu te connectes sur le site de Spotify ; Youfree ne voit pas ton mot de passe.</small>
            </span>
          </button>
          <button
            className="imp-way"
            disabled={!!busy}
            onClick={() =>
              web
                ? run('Playlists YouTube…', async () => {
                    const r = await importYoutube(setBusy)
                    toast(`${r.done} playlists YouTube récupérées${r.failed.length ? `, ${r.failed.length} illisibles` : ''}`)
                    close()
                  })
                : (close(), nav('/settings?pane=google'))
            }
          >
            <span className="imp-ico" style={{ background: '#ff3b30', color: '#fff' }}>
              <Icon name="play" size={20} fill />
            </span>
            <span>
              <strong>{web ? 'Toutes mes playlists YouTube' : 'Connecter mon compte YouTube'}</strong>
              <small>{web ? 'Copiées dans l’appli. Relance pour ajouter les nouveautés.' : 'Pour récupérer les playlists de ton compte'}</small>
            </span>
          </button>
          <button className="imp-way" disabled={!!busy} onClick={() => file.current?.click()}>
            <span className="imp-ico" style={{ background: 'var(--surface-3)' }}>
              <Icon name="download" size={20} />
            </span>
            <span>
              <strong>Fichier Spotify ou tableau</strong>
              <small>Le .zip reçu de Spotify (Compte › Confidentialité › Télécharger tes données), .json ou .csv</small>
            </span>
          </button>
          <input ref={file} type="file" multiple hidden accept=".zip,.json,.csv,.tsv,application/zip,application/json,text/csv" onChange={(e) => {
            const f = [...(e.target.files ?? [])]
            e.target.value = ''
            if (f.length) void run('Lecture du fichier…', async () => got(await readFiles(f)))
          }} />
          {busy && <p className="muted">{busy}</p>}
          {err && <p className="err">{err}</p>}
        </div>
      )}
    </Sheet>
  )
}

/** Avancement de l'import en cours. */
export function ImportStatus() {
  const s = useImport()
  const j = s.jobs[0]
  if (!j) return null
  return (
    <div className="imp-status">
      <div>
        <strong>
          {j.name} : {j.at} / {j.tracks.length}
        </strong>
        <small>{s.error || `Recherche des titres sur YouTube Music${s.jobs.length > 1 ? ` · encore ${s.jobs.length - 1} playlist${s.jobs.length > 2 ? 's' : ''} après` : ''}`}</small>
        <i>
          <b style={{ width: `${(j.at / j.tracks.length) * 100}%` }} />
        </i>
      </div>
      {s.error && (
        <button className="btn small" onClick={() => void runImport()}>
          Reprendre
        </button>
      )}
      <button className="icon-btn small" onClick={() => cancelImport(j.pid)} aria-label="Arrêter cet import">
        <Icon name="close" size={16} />
      </button>
    </div>
  )
}
