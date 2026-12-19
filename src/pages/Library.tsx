import { useState } from 'react'
import { ShortCard, VideoCard, VideoGrid } from '../components/VideoCard'
import type { Video } from '../lib/youtube'
import { ago } from '../lib/format'
import { MyChannelPane } from '../components/MyChannel'
import { VideoPlaylists } from '../components/VideoPlaylists'
import { useZone } from '../lib/layout'
import { usePlaylists, useSettings, clearHistory, clearShortsHistory, removeFromHistory, toggleLike, toggleWatchLater, useHistory, useLiked, useShortsHistory, useWatchLater } from '../lib/storage'

type Tab = 'mine' | 'playlists' | 'history' | 'shorts' | 'later' | 'liked'

export function Library() {
  const history = useHistory()
  const later = useWatchLater()
  const liked = useLiked()
  const seenShorts = useShortsHistory()
  const shortList: Video[] = seenShorts.map((s) => ({ ...s, description: '', publishedAt: '', durationSec: 0, likes: 0, categoryId: '', live: false, isShort: true }))
  const { myChannel } = useSettings()
  const playlists = usePlaylists()
  const [tabPick, setTab] = useState<Tab>('history')
  const lz = useZone('library')
  const allTabs: [Tab, string][] = [
    ['mine', myChannel ? '★ Ma chaîne' : '＋ Ma chaîne'],
    ['history', 'Historique'],
    ['playlists', `Playlists (${playlists.length})`],
    ['shorts', `Shorts vus (${seenShorts.length})`],
    ['later', `Plus tard (${later.length})`],
    ['liked', `J’aime (${liked.length})`],
  ]
  const tabs = lz.keys.map((k) => allTabs.find((t) => t[0] === k)!).filter(Boolean)
  const tab: Tab | undefined = tabs.some((t) => t[0] === tabPick) ? tabPick : tabs[0]?.[0]

  return (
    <div className="page">
      <div className="chips">
        {tabs.map(([t, label]) => (
          <button key={t} className={`chip ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
        {tab === 'shorts' && seenShorts.length > 0 && (
          <button className="chip" onClick={() => confirm('Effacer l’historique des Shorts ?') && clearShortsHistory()}>
            Effacer
          </button>
        )}
        {tab === 'history' && history.length > 0 && (
          <button className="chip" onClick={() => confirm('Effacer tout l’historique ?') && clearHistory()}>
            Effacer
          </button>
        )}
      </div>
      {tab === 'mine' && <MyChannelPane />}
      {tab === 'playlists' && <VideoPlaylists />}
      {tab === 'history' &&
        (history.length ? (
          <VideoGrid>
            {history.map((h) => (
              <VideoCard key={h.id} video={h} progress={h.position} subtitle={`Vu ${ago(h.watchedAt)}`} onRemove={() => removeFromHistory(h.id)} />
            ))}
          </VideoGrid>
        ) : (
          <p className="muted">Historique vide. Il est stocké uniquement sur cet appareil.</p>
        ))}
      {tab === 'shorts' &&
        (shortList.length ? (
          <div className="shorts-grid">
            {shortList.map((v) => (
              <ShortCard key={v.id} video={v} list={shortList} />
            ))}
          </div>
        ) : (
          <p className="muted">Aucun Short regardé pour l’instant.</p>
        ))}
      {tab === 'liked' &&
        (liked.length ? (
          <VideoGrid>
            {liked.map((v) => (
              <VideoCard key={v.id} video={v} subtitle="" onRemove={() => toggleLike(v)} />
            ))}
          </VideoGrid>
        ) : (
          <p className="muted">Aucune vidéo aimée pour l’instant.</p>
        ))}
      {tab === 'later' &&
        (later.length ? (
          <VideoGrid>
            {later.map((v) => (
              <VideoCard key={v.id} video={v} subtitle="" onRemove={() => toggleWatchLater(v)} />
            ))}
          </VideoGrid>
        ) : (
          <p className="muted">Rien pour l’instant. Clique ⏱ sur une vidéo pour la garder ici.</p>
        ))}
    </div>
  )
}
