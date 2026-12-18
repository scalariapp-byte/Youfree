import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from './Layout'
import { Icon } from './Icon'
import { ErrorBox } from './ErrorBox'
import { Infinite } from './Infinite'
import { ShortCard, Skeletons, VideoCard, VideoGrid } from './VideoCard'
import { findChannels, getChannel, getChannelShorts, getPlaylistVideos, type Video } from '../lib/youtube'
import { saveSettings, useSettings, type LocalChannel } from '../lib/storage'
import { useAccount } from '../lib/google'
import { useAsync } from '../lib/useAsync'
import { compact } from '../lib/format'

type Found = { id: string; title: string; thumbnail: string; subs: string }

/** Recherche rapide de sa propre chaîne : on tape son nom, on touche « C'est la mienne ». */
export function MyChannelFinder({ onPick }: { onPick?: () => void }) {
  const acc = useAccount()
  const [q, setQ] = useState('')
  const [res, setRes] = useState<Found[] | null>(null)
  const [err, setErr] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const pick = (c: LocalChannel) => {
    saveSettings({ myChannel: c })
    onPick?.()
  }
  const go = async () => {
    if (!q.trim()) return
    setBusy(true)
    setErr(null)
    try {
      setRes(await findChannels(q.trim()))
    } catch (e) {
      setErr(e)
    }
    setBusy(false)
  }
  return (
    <div className="my-finder">
      <p className="muted">Trouve ta chaîne YouTube pour voir d’un coup d’œil tout ce que tu as publié.</p>
      {acc?.channelId && (
        <button className="btn" onClick={() => pick({ id: acc.channelId, title: acc.name, thumbnail: acc.avatar })}>
          Utiliser la chaîne de mon compte Google ({acc.name})
        </button>
      )}
      <form
        className="my-search"
        onSubmit={(e) => {
          e.preventDefault()
          go()
        }}
      >
        <Icon name="search" size={16} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom de ma chaîne ou @pseudo" enterKeyHint="search" />
        <button className="btn" disabled={busy || !q.trim()}>
          {busy ? '…' : 'Chercher'}
        </button>
      </form>
      {!!err && <ErrorBox error={err as Error} />}
      {res && !res.length && <p className="muted">Aucune chaîne trouvée. Essaie avec ton @pseudo.</p>}
      {res && res.length > 0 && (
        <div className="chan-list">
          {res.map((c) => (
            <div key={c.id} className="chan-item">
              <Avatar src={c.thumbnail} name={c.title} size={48} />
              <span className="sm-text">
                <strong>{c.title}</strong>
                {c.subs && <small>{c.subs}</small>}
              </span>
              <button className="btn" onClick={() => pick({ id: c.id, title: c.title, thumbnail: c.thumbnail })}>
                C’est la mienne
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Bibliothèque › Ma chaîne : mes vidéos et mes Shorts publiés. */
export function MyChannelPane() {
  const { myChannel: me } = useSettings()
  const [change, setChange] = useState(false)
  const [tab, setTab] = useState<'videos' | 'shorts'>('videos')
  const [extra, setExtra] = useState<{ videos: Video[]; next?: string }>({ videos: [] })
  const id = me?.id ?? ''
  const info = useAsync(() => (id ? getChannel(id) : Promise.resolve(undefined)), [id], id ? `ch:${id}` : undefined)
  const vids = useAsync(() => {
    setExtra({ videos: [] })
    return id ? getPlaylistVideos('UU' + id.slice(2), 30) : Promise.resolve(undefined)
  }, [id], id ? `chv:${id}` : undefined)
  const shorts = useAsync(() => (id && tab === 'shorts' ? getChannelShorts(id) : Promise.resolve(undefined)), [id, tab], id && tab === 'shorts' ? `chs:${id}` : undefined)

  if (!me || change) return <MyChannelFinder onPick={() => setChange(false)} />
  const c = info.data
  const next = extra.next ?? vids.data?.next
  const more = async () => {
    const r = await getPlaylistVideos('UU' + id.slice(2), 30, next)
    setExtra((e) => ({ videos: [...e.videos, ...r.videos], next: r.next ?? '' }))
  }
  const all = [...(vids.data?.videos ?? []), ...extra.videos]
  const views = all.reduce((n, v) => n + (v.views || 0), 0)

  return (
    <div className="my-channel">
      <div className="my-head">
        <Avatar src={c?.thumbnail || me.thumbnail} name={me.title} size={64} />
        <div className="sm-text">
          <strong>{c?.title || me.title}</strong>
          <small>
            {c ? `${compact(c.subscribers)} abonnés · ${compact(c.videoCount)} vidéos` : '…'}
            {views > 0 && ` · ${compact(views)} vues (vidéos affichées)`}
          </small>
        </div>
        <div className="my-actions">
          <Link className="btn ghost" to={`/channel/${id}`}>
            Ouvrir
          </Link>
          <button className="btn ghost" onClick={() => setChange(true)}>
            Changer
          </button>
        </div>
      </div>
      <div className="chips">
        <button className={`chip ${tab === 'videos' ? 'on' : ''}`} onClick={() => setTab('videos')}>
          Mes vidéos
        </button>
        <button className={`chip ${tab === 'shorts' ? 'on' : ''}`} onClick={() => setTab('shorts')}>
          Mes Shorts
        </button>
      </div>
      {tab === 'shorts' ? (
        shorts.error ? (
          <ErrorBox error={shorts.error} />
        ) : !shorts.data ? (
          <Skeletons n={6} />
        ) : !shorts.data.videos.length ? (
          <p className="muted">Aucun Short publié.</p>
        ) : (
          <div className="shorts-grid">
            {shorts.data.videos.map((v) => (
              <ShortCard key={v.id} video={v} list={shorts.data!.videos} />
            ))}
          </div>
        )
      ) : vids.error ? (
        <ErrorBox error={vids.error} />
      ) : !vids.data ? (
        <Skeletons />
      ) : !all.length ? (
        <p className="muted">Aucune vidéo publiée.</p>
      ) : (
        <>
          <VideoGrid>
            {all.map((v) => (
              <VideoCard key={v.id} video={{ ...v, channelAvatar: v.channelAvatar ?? c?.thumbnail }} />
            ))}
          </VideoGrid>
          <Infinite hasMore={!!next} onMore={more} />
        </>
      )}
    </div>
  )
}
