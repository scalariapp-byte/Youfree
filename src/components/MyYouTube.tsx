import { Fragment, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { MyChannelPane } from './MyChannel'
import { compact } from '../lib/format'
import { GoConnect } from './Accounts'
import { ErrorBox } from './ErrorBox'
import { Infinite } from './Infinite'
import { Skeletons, VideoCard, VideoGrid } from './VideoCard'
import { Avatar } from './Layout'
import { SyncLine, Wipe } from './Sync'
import { useSync } from '../lib/sync'
import { bigFace, useAccount } from '../lib/google'
import { getAccountVideos, getChannel, getPlaylistFull, type Video } from '../lib/youtube'
import { usePages } from '../lib/usePages'
import { useAsync } from '../lib/useAsync'

type Tab = 'mine' | 'home' | 'subs' | 'history' | 'LL' | 'WL' | 'lists'
const TABS: [Tab, string][] = [['mine', 'Ma chaîne'], ['home', 'Pour toi'], ['subs', 'Abonnements'], ['history', 'Historique'], ['LL', 'J’aime'], ['WL', 'Plus tard'], ['lists', 'Playlists']]

/** Le vrai contenu du compte YouTube connecté. */
export function MyYouTube({ playlists, view, onView }: { playlists: ReactNode; view: string | null; onView: (v: string) => void }) {
  const acc = useAccount()
  // L'onglet est dans l'adresse : « retour » après une vidéo ramène au même endroit.
  const tab: Tab = TABS.find(([k]) => k === view)?.[0] ?? 'mine'
  const nav = useNavigate()
  const cid = acc?.mode === 'web' ? acc.channelId : ''
  const c = useAsync(() => (cid ? getChannel(cid) : Promise.resolve(undefined)), [cid], cid ? `ch:${cid}` : undefined).data
  // Suppression finie : les listes sont relues.
  const tries = useSync().job ? 1000 : 0
  if (acc?.mode !== 'web' || acc.expired)
    return (
      <GoConnect title="Ton YouTube, ici">Connecte ta chaîne pour retrouver tes recommandations, ton historique, tes J’aime, « À regarder plus tard » et tes playlists.</GoConnect>
    )
  return (
    <>
      <div className="yt-me">
        <Avatar src={bigFace(acc.avatar)} name={acc.name} size={64} />
        <span className="sm-text">
          <strong>{acc.name}</strong>
          <small>{[acc.handle, c && `${compact(c.subscribers)} abonnés`, c && `${compact(c.videoCount)} vidéos`].filter(Boolean).join(' · ') || 'Connecté'}</small>
        </span>
        <button className="btn ghost small" onClick={() => nav('/settings?pane=google', { state: { pushed: true } })}>
          Compte
        </button>
      </div>
      <SyncLine />
      <div className="chips">
        {TABS.map(([k, l]) => (
          <button key={k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => onView(k)}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'subs' ? <Wipe kind="subs" /> : tab === 'LL' ? <Wipe kind="likes" /> : tab === 'lists' ? <Wipe kind="lists" /> : null}
      {tab === 'mine' ? <MyChannelPane key={acc.channelId + tries} /> : tab === 'lists' ? <Fragment key={acc.channelId + tries}>{playlists}</Fragment> : tab === 'LL' || tab === 'WL' ? <Fixed key={tab + acc.channelId + tries} id={tab} who={acc.channelId} /> : <Feed key={tab + acc.channelId + tries} kind={tab} who={acc.channelId} />}
    </>
  )
}
const Grid = ({ list }: { list: Video[] }) => (
  <VideoGrid>
    {list.map((v) => (
      <VideoCard key={v.id} video={v} />
    ))}
  </VideoGrid>
)
function Feed({ kind, who }: { kind: 'home' | 'subs' | 'history'; who: string }) {
  const key = `yt:${kind}:${who}`
  const first = useAsync(() => getAccountVideos(kind), [key], key)
  const { videos, next, more } = usePages(key, first.data, (n) => getAccountVideos(kind, n))
  if (first.error) return <ErrorBox error={first.error} />
  if (!first.data) return <Skeletons n={6} />
  if (!videos.length && !next) return <p className="muted">
        {kind === 'home'
          ? 'Ton compte est bien connecté, mais YouTube n’a rien à recommander : il faut avoir regardé quelques vidéos avec ce compte, et ne pas avoir coupé l’historique YouTube.'
          : kind === 'history'
            ? 'Historique vide ou coupé sur ce compte YouTube.'
            : 'Aucune vidéo récente : ce compte YouTube n’a peut-être pas encore d’abonnement.'}
      </p>
  return (
    <>
      {videos.length > 0 && <Grid list={videos} />}
      <Infinite hasMore={!!next} onMore={more} />
    </>
  )
}
function Fixed({ id, who }: { id: string; who: string }) {
  const r = useAsync(() => getPlaylistFull(id).then((x) => x.videos), [id], `yt:${id}:${who}`)
  if (r.error) return <ErrorBox error={r.error} />
  if (!r.data) return <Skeletons n={6} />
  return r.data.length ? <Grid list={r.data} /> : <p className="muted">Liste vide sur ton compte YouTube.</p>
}
