import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { VideoCard, VideoGrid, Skeletons, ShortCard } from '../components/VideoCard'
import { Avatar } from '../components/Layout'
import { ChannelRail } from '../components/ChannelRail'
import { ErrorBox } from '../components/ErrorBox'
import { Infinite } from '../components/Infinite'
import { useAsync } from '../lib/useAsync'
import { applyFilters, getChannel, getChannelShorts, getOtherChannels, getPlaylistVideos, splitShorts } from '../lib/youtube'
import { usePages } from '../lib/usePages'
import { compact } from '../lib/format'
import { saveSettings, toggleLocalSub, useLocalSubs, useSettings } from '../lib/storage'
import { Link } from 'react-router-dom'
import { useZone } from '../lib/layout'
import { useAllSubs } from '../lib/useSubs'
import { useAccount } from '../lib/google'
import { useMyChannel } from '../lib/myChannel'

export function Channel() {
  const { id = '' } = useParams()
  const subs = useLocalSubs()
  const { google } = useAllSubs()
  const { showShorts } = useSettings()
  const myChannel = useMyChannel()
  // Compte connecté : c'est lui qui dit quelle est ma chaîne.
  const linked = useAccount()?.mode === 'web'
  const [tabPick, setTab] = useState<'videos' | 'shorts' | 'channels'>('videos')
  const cz = useZone('channel')
  const tz = useZone('channelTabs')
  const tabs = tz.keys.filter((k) => k !== 'shorts' || showShorts) as ('videos' | 'shorts' | 'channels')[]
  const tab = tabs.includes(tabPick) ? tabPick : tabs[0] ?? 'videos'
  const others = useAsync(() => getOtherChannels(id), [id], `cho:${id}`)
  const ch = useAsync(() => getChannel(id), [id], `ch:${id}`)
  const shorts = useAsync(() => (tab === 'shorts' ? getChannelShorts(id) : Promise.resolve(undefined)), [id, tab], tab === 'shorts' ? `chs:${id}` : undefined)
  const vids = useAsync(() => getPlaylistVideos('UU' + id.slice(2), 30), [id], `chv:${id}`)
  const pages = usePages(id, vids.data, (next) => getPlaylistVideos('UU' + id.slice(2), 30, next))

  if (ch.error) return <div className="page"><ErrorBox error={ch.error} /></div>
  const c = ch.data
  const isSub = subs.some((s) => s.id === id)
  const isGoogle = google.some((s) => s.id === id)
  const mine = myChannel?.id === id
  const otherList = others.data ?? []

  return (
    <div className={`page ${cz.has('rail') ? 'with-rail' : ''}`}>
      {cz.has('rail') && <ChannelRail />}
      {c && (
        <>
          {c.banner && cz.has('banner') && <Banner key={c.banner} src={c.banner} />}
          <header className="channel-head">
            <Avatar src={c.thumbnail} name={c.title} size={88} />
            <div>
              <h1>{c.title}</h1>
              <p className="muted">
                {compact(c.subscribers)} abonnés · {compact(c.videoCount)} vidéos
              </p>
              {cz.has('desc') && <p className="channel-desc">{c.description}</p>}
            </div>
            <div className="channel-btns">
            {mine ? null : isGoogle ? (
              <span className="btn ghost">Abonné ✓</span>
            ) : (
              <button className={`btn ${isSub ? 'ghost' : ''}`} onClick={() => toggleLocalSub({ id: c.id, title: c.title, thumbnail: c.thumbnail })}>
                {isSub ? 'Abonné ✓' : 'S’abonner'}
              </button>
            )}
            {linked && mine && (
              <Link className="btn ghost mine-btn on" to="/library?tab=yt&v=mine">
                ★ Gérer ma chaîne
              </Link>
            )}
            {!linked && (cz.has('mine') || mine) && <button
              className={`btn ghost mine-btn ${mine ? 'on' : ''}`}
              onClick={() => saveSettings({ myChannel: mine ? null : { id: c.id, title: c.title, thumbnail: c.thumbnail } })}
            >
              {mine ? '★ Ma chaîne' : 'C’est ma chaîne'}
            </button>}
            </div>
          </header>
          {otherList.length > 0 && cz.has('others') && (
            <div className="other-chans">
              <h4>Autres chaînes</h4>
              <div className="other-row">
                {otherList.slice(0, 12).map((o) => (
                  <Link key={o.id} to={`/channel/${o.id}`} className="other-chan">
                    <Avatar src={o.thumbnail} name={o.title} size={56} />
                    <span>{o.title}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      <div className="chips">
        {tabs.map((k) => (
          <button key={k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>
            {k === 'videos' ? 'Vidéos' : k === 'shorts' ? 'Shorts' : `Chaînes${otherList.length ? ` (${otherList.length})` : ''}`}
          </button>
        ))}
      </div>
      {tab === 'channels' ? (
        others.error ? (
          <ErrorBox error={others.error} />
        ) : !others.data ? (
          <Skeletons n={6} />
        ) : otherList.length === 0 ? (
          <p className="muted">Aucune autre chaîne trouvée.</p>
        ) : (
          <div className="chan-list">
            {otherList.map((o) => (
              <Link key={o.id} to={`/channel/${o.id}`} className="chan-item">
                <Avatar src={o.thumbnail} name={o.title} size={48} />
                <span className="sm-text">
                  <strong>{o.title}</strong>
                  {o.subs && <small>{o.subs}</small>}
                </span>
              </Link>
            ))}
          </div>
        )
      ) : tab === 'shorts' ? (
        shorts.error ? (
          <ErrorBox error={shorts.error} />
        ) : !shorts.data ? (
          <Skeletons n={6} />
        ) : shorts.data.videos.length === 0 ? (
          <p className="muted">Aucun Short sur cette chaîne.</p>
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
      ) : (
        <>
          <VideoGrid>
            {splitShorts(applyFilters(pages.videos)).videos.map((v) => (
              <VideoCard key={v.id} video={{ ...v, channelAvatar: v.channelAvatar ?? c?.thumbnail }} />
            ))}
          </VideoGrid>
          <Infinite key={id} hasMore={!!pages.next} onMore={pages.more} />
        </>
      )}
    </div>
  )
}

/** Bannière de la chaîne : vraie image (taille adaptée à l'écran), masquée si elle ne charge pas. */
function Banner({ src }: { src: string }) {
  const small = src.replace(/^\/\//, 'https://').replace(/=w\d+/, '=w1280')
  const [url, setUrl] = useState(small)
  const [state, setState] = useState<'' | 'on' | 'off'>('')
  if (state === 'off') return null
  return (
    <div className={`banner ${state}`}>
      <img src={url} alt="" referrerPolicy="no-referrer" onLoad={() => setState('on')} onError={() => (url !== src ? setUrl(src) : setState('off'))} />
    </div>
  )
}
