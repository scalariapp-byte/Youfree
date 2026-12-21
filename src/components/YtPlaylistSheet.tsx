import { useEffect, useState } from 'react'
import { Sheet } from './Sheet'
import { Icon } from './Icon'
import { addToYtPlaylist, createYtPlaylist, ytPlaylists, type YtPlaylist } from '../lib/google'

const toast = (detail: string) => window.dispatchEvent(new CustomEvent('youfree:toast', { detail }))

/** Enregistrer une vidéo ou un Short dans une playlist de ma chaîne YouTube. */
export function YtPlaylistSheet({ videoId, open, onClose }: { videoId: string; open: boolean; onClose: () => void }) {
  const [lists, setLists] = useState<YtPlaylist[] | null>(null)
  const [err, setErr] = useState('')
  const [name, setName] = useState('')
  const [privacy, setPrivacy] = useState<'PRIVATE' | 'UNLISTED' | 'PUBLIC'>('PRIVATE')
  const [busy, setBusy] = useState('')
  const [done, setDone] = useState<string[]>([])
  useEffect(() => {
    if (!open) return
    setErr('')
    setDone([])
    ytPlaylists().then(setLists, (e) => setErr((e as Error).message))
  }, [open])
  const add = async (p: YtPlaylist) => {
    setBusy(p.id)
    try {
      await addToYtPlaylist(p.id, videoId)
      setDone((d) => [...d, p.id])
      toast(`Ajouté à « ${p.title} » sur YouTube`)
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Enregistrer sur YouTube">
      <form
        className="music-search"
        onSubmit={async (e) => {
          e.preventDefault()
          const n = name.trim()
          if (!n) return
          setBusy('new')
          try {
            await createYtPlaylist(n, videoId, privacy)
            toast(`Playlist « ${n} » créée sur ta chaîne`)
            setName('')
            setLists(await ytPlaylists())
          } catch (er) {
            toast((er as Error).message)
          } finally {
            setBusy('')
          }
        }}
      >
        <Icon name="plus" size={18} />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nouvelle playlist YouTube" />
        {name.trim() && (
          <button className="link" type="submit" disabled={busy === 'new'}>
            {busy === 'new' ? '…' : 'Créer'}
          </button>
        )}
      </form>
      {name.trim() && (
        <div className="segmented yt-privacy">
          {(
            [
              ['PRIVATE', 'Privée'],
              ['UNLISTED', 'Non répertoriée'],
              ['PUBLIC', 'Publique'],
            ] as const
          ).map(([v, l]) => (
            <button key={v} type="button" className={privacy === v ? 'on' : ''} onClick={() => setPrivacy(v)}>
              {l}
            </button>
          ))}
        </div>
      )}
      {err && <p className="cloud-err">{err}</p>}
      {!lists && !err && <span className="spinner" />}
      <div className="sheet-list">
        {lists?.map((p) => (
          <button key={p.id} disabled={!!busy || done.includes(p.id)} onClick={() => add(p)}>
            {p.thumbnail ? <img className="ytpl-thumb" src={p.thumbnail} alt="" /> : <Icon name={p.id === 'WL' ? 'clock' : 'menu'} />}
            <span className="ytpl-txt">
              {p.title}
              {p.count && <small> · {p.count}</small>}
            </span>
            {done.includes(p.id) ? <Icon name="check" size={18} /> : busy === p.id ? '…' : null}
          </button>
        ))}
      </div>
    </Sheet>
  )
}
