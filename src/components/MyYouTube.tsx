import { useState, type ReactNode } from 'react'
import { GoogleConnect } from './GoogleAccount'
import { ErrorBox } from './ErrorBox'
import { Infinite } from './Infinite'
import { Skeletons, VideoCard, VideoGrid } from './VideoCard'
import { syncSubs, useAccount } from '../lib/google'
import { getAccountVideos, getPlaylistFull, type Video } from '../lib/youtube'
import { usePages } from '../lib/usePages'
import { useAsync } from '../lib/useAsync'
import { toast } from '../lib/toast'

type Tab = 'home' | 'subs' | 'history' | 'LL' | 'WL' | 'lists'
const TABS: [Tab, string][] = [['home', 'Pour toi'], ['subs', 'Abonnements'], ['history', 'Historique'], ['LL', 'J’aime'], ['WL', 'Plus tard'], ['lists', 'Playlists']]

/** Le vrai contenu du compte YouTube connecté. */
export function MyYouTube({ playlists }: { playlists: ReactNode }) {
  const acc = useAccount()
  const [tab, setTab] = useState<Tab>('home')
  const [busy, setBusy] = useState(false)
  if (acc?.mode !== 'web' || acc.expired)
    return (
      <div className="yt-connect">
        <h2>Ton YouTube, ici</h2>
        <p className="muted">Connecte ta chaîne pour retrouver tes recommandations, ton historique, tes J’aime, « À regarder plus tard » et tes playlists. Chaque compte de l’appli peut avoir sa propre chaîne.</p>
        <GoogleConnect />
      </div>
    )
  const sync = async () => {
    setBusy(true)
    try {
      const n = await syncSubs()
      toast(n ? `${n} abonnements récupérés` : 'Aucun abonnement trouvé sur ta chaîne')
    } catch (e) {
      toast(`Abonnements : ${(e as Error).message}`)
    }
    setBusy(false)
  }
  return (
    <>
      <div className="chips">
        {TABS.map(([k, l]) => (
          <button key={k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'subs' && (
        <button className="btn ghost sync" disabled={busy} onClick={sync}>
          {busy ? 'Récupération…' : 'Copier mes abonnements dans l’appli'}
        </button>
      )}
      {tab === 'lists' ? playlists : tab === 'LL' || tab === 'WL' ? <Fixed key={tab} id={tab} /> : <Feed key={tab + acc.channelId} kind={tab} who={acc.channelId} />}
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
  const first = useAsync(() => getAccountVideos(kind), [key])
  const { videos, next, more } = usePages(key, first.data, (n) => getAccountVideos(kind, n))
  if (first.error) return <ErrorBox error={first.error} />
  if (!first.data) return <Skeletons n={6} />
  if (!videos.length && !next) return <p className="muted">Rien ici pour l’instant sur ton compte YouTube.</p>
  return (
    <>
      {videos.length > 0 && <Grid list={videos} />}
      <Infinite hasMore={!!next} onMore={more} />
    </>
  )
}
function Fixed({ id }: { id: string }) {
  const r = useAsync(() => getPlaylistFull(id).then((x) => x.videos), [id])
  if (r.error) return <ErrorBox error={r.error} />
  if (!r.data) return <Skeletons n={6} />
  return r.data.length ? <Grid list={r.data} /> : <p className="muted">Liste vide sur ton compte YouTube.</p>
}
