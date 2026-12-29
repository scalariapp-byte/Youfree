import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from './Layout'
import { Icon } from './Icon'
import { ErrorBox } from './ErrorBox'
import { Infinite } from './Infinite'
import { ShortCard, Skeletons, VideoCard, VideoGrid } from './VideoCard'
import { findChannels, getChannel, getChannelShorts, getPlaylistVideos } from '../lib/youtube'
import { useMyChannel } from '../lib/myChannel'
import { saveSettings, type LocalChannel } from '../lib/storage'
import { openStudio, useAccount } from '../lib/google'
import { toast } from '../lib/toast'
import { GoogleConnect } from './GoogleAccount'
import { Tools } from './MyTikTok'
import { useAsync } from '../lib/useAsync'
import { usePages } from '../lib/usePages'
import { compact } from '../lib/format'

type Found = { id: string; title: string; thumbnail: string; subs: string }

/** Recherche rapide de sa propre chaîne : on tape son nom, on touche « C'est la mienne ». */
export function MyChannelFinder({ onPick }: { onPick?: () => void }) {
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

const studio = (page: string, title: string) => void openStudio(page, title).catch((e: Error) => toast(e.message))
/** Titre, description, miniature, visibilité, suppression : la page de la vidéo dans YouTube Studio. */
const Edit = ({ id }: { id: string }) => (
  <div className="own-edit">
    <button className="chip" onClick={() => studio(`video/${id}/edit`, 'Modifier la vidéo')}>
      Modifier
    </button>
    <button className="chip" onClick={() => studio(`video/${id}/analytics/tab-overview/period-default`, 'Statistiques de la vidéo')}>
      Statistiques
    </button>
  </div>
)

/** Bibliothèque › Ma chaîne : mes vidéos et mes Shorts publiés. */
export function MyChannelPane() {
  const me = useMyChannel()
  const [change, setChange] = useState(false)
  const [tab, setTab] = useState<'videos' | 'shorts'>('videos')
  const acc = useAccount()
  const id = me?.id ?? ''
  /** Compte connecté : c'est sa chaîne, on peut tout y modifier. L'en-tête est celui de « Mon YouTube ». */
  const own = acc?.mode === 'web' && !acc.expired
  const info = useAsync(() => (id ? getChannel(id) : Promise.resolve(undefined)), [id], id ? `ch:${id}` : undefined)
  const vids = useAsync(() => (id ? getPlaylistVideos('UU' + id.slice(2), 30) : Promise.resolve(undefined)), [id], id ? `chv:${id}` : undefined)
  const { videos: all, next, more } = usePages(id, vids.data, (n) => getPlaylistVideos('UU' + id.slice(2), 30, n))
  const shorts = useAsync(() => (id && tab === 'shorts' ? getChannelShorts(id) : Promise.resolve(undefined)), [id, tab], id && tab === 'shorts' ? `chs:${id}` : undefined)

  if (own && !me)
    return (
      <div className="own-ask">
        <p className="muted">Aucune chaîne trouvée sur ce compte YouTube. Si tu en as une, touche « Compte » puis « Vérifier » ; sinon, crée-la dans YouTube Studio.</p>
        <button className="btn" onClick={() => studio('', 'YouTube Studio')}>
          Ouvrir YouTube Studio
        </button>
      </div>
    )
  if (!me || change) return <MyChannelFinder onPick={() => setChange(false)} />
  const c = info.data
  const views = all.reduce((n, v) => n + (v.views || 0), 0)

  return (
    <div className="my-channel">
      {!own && <div className="my-head">
        <Avatar src={c?.thumbnail || me.thumbnail} name={me.title} size={64} />
        <div className="sm-text">
          <strong>{c?.title || me.title}</strong>
          <small>
            {c ? `${compact(c.subscribers)} abonnés · ${compact(c.videoCount)} vidéos` : '…'}
            {views > 0 && !next && ` · ${compact(views)} vues`}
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
      </div>}
      {own ? (
        <Tools
          list={[
            { icon: 'plus', label: 'Publier', go: () => studio('/videos/upload?d=ud', 'Publier une vidéo') },
            { icon: 'user', label: 'Modifier la chaîne', go: () => studio('/editing/profile', 'Nom, photo, bannière') },
            { icon: 'menu', label: 'Gérer les vidéos', go: () => studio('/videos/upload', 'Mes vidéos') },
            { icon: 'chart', label: 'Statistiques', go: () => studio('/analytics/tab-overview/period-default', 'Statistiques') },
            { icon: 'comment', label: 'Commentaires', go: () => studio('/comments/inbox', 'Commentaires') },
            { icon: 'settings', label: 'Studio', go: () => studio('', 'YouTube Studio') },
          ]}
        />
      ) : (
        <div className="own-ask">
          <p className="muted">
            Connecte le compte de cette chaîne pour la modifier, publier et voir tes statistiques.
          </p>
          <GoogleConnect />
        </div>
      )}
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
              <div key={v.id} className="own-item">
                <ShortCard keep video={v} list={shorts.data!.videos} />
                {own && <Edit id={v.id} />}
              </div>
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
              <div key={v.id} className="own-item">
                <VideoCard keep video={{ ...v, channelAvatar: v.channelAvatar ?? c?.thumbnail }} />
                {own && <Edit id={v.id} />}
              </div>
            ))}
          </VideoGrid>
          <Infinite hasMore={!!next} onMore={more} />
        </>
      )}
    </div>
  )
}
