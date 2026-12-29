import { VideoExtras } from '../components/VideoExtras'
import { getMini, setMini } from '../components/MiniVideo'
import { dislikes, seekTo } from '../lib/extras'
import { useZone } from '../lib/layout'
import { EpisodePanel, useEpisode } from '../components/Shows'
import { lengthOf, track } from '../lib/episodes'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Player } from '../components/Player'
import { VideoCard, toStored, Tr } from '../components/VideoCard'
import { useAILabel } from '../lib/aiLabels'
import { useTr } from '../lib/titleTr'
import { shareVideo } from '../lib/share'
import { ErrorBox } from '../components/ErrorBox'
import { useAsync } from '../lib/useAsync'
import { getChannel, getPlaylistVideos, getVideos } from '../lib/youtube'
import { compact, ago, decode } from '../lib/format'
import { castToTv, updateWidget } from '../lib/device'
import { TeleButton } from '../components/TeleSheet'
import { canTele } from '../lib/tele'
import { usePlaylists, getSettings, getHistory, recordWatch, saveSettings, toggleLike, toggleLocalSub, toggleWatchLater, useLiked, useLocalSubs, useSettings, useWatchLater } from '../lib/storage'
import { useAllSubs } from '../lib/useSubs'
import { Icon } from '../components/Icon'
import { DownloadSheet } from '../components/VideoActions'
import { CommentBox } from '../components/GoogleAccount'
import { CommentsSection } from '../components/Comments'
import { Avatar } from '../components/Layout'
import { MusicFinder } from '../components/MusicFinder'
import { openStudio, useAccount } from '../lib/google'
import { toast } from '../lib/toast'
import { YtPlaylistSheet } from '../components/YtPlaylistSheet'

function Linkified({ text }: { text: string }) {
  // Liens cliquables + horodatages (ex. 12:34) qui relancent la vidéo au bon moment.
  const parts = text.split(/(https?:\/\/[^\s]+|\b\d{1,2}:\d{2}(?::\d{2})?\b|#[\p{L}\p{N}_]+)/gu)
  return (
    <>
      {parts.map((p, i) => {
        if (/^https?:\/\//.test(p))
          return (
            <a key={i} href={p} target="_blank" rel="noreferrer noopener">
              {p}
            </a>
          )
        if (/^#[\p{L}\p{N}_]+$/u.test(p))
          return (
            <Link key={i} to={`/search?q=${encodeURIComponent(p)}`} className="hashtag">
              {p}
            </Link>
          )
        if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(p)) {
          const sec = p.split(':').reduce((a, x) => a * 60 + Number(x), 0)
          return (
            <a key={i} href="#" onClick={(e) => (e.preventDefault(), seekTo(sec), window.scrollTo({ top: 0, behavior: 'smooth' }))}>
              {p}
            </a>
          )
        }
        return p
      })}
    </>
  )
}

export function Watch() {
  const { id = '' } = useParams()
  const ai = useAILabel(id)
  const [params] = useSearchParams()
  const nav = useNavigate()
  const tParam = params.get('t')
  // Lecture d'une de mes playlists : ?list=<id>&i=<position>
  const listId = params.get('list')
  const plist = usePlaylists().find((p) => p.id === listId)
  // Playlist modifiée pendant la lecture : la place est retrouvée d'après la vidéo.
  const asked = Number(params.get('i')) || 0
  const listPos = !plist || plist.tracks[asked]?.id === id ? asked : Math.max(0, plist.tracks.findIndex((t) => t.id === id))
  const nextInList = plist?.tracks[listPos + 1]
  // Lu une seule fois par vidéo ; vidéo déjà vue jusqu'au bout : on repart du début.
  const start = useMemo(() => {
    if (tParam) return Number(tParam) || 0
    const h = getHistory().find((x) => x.id === id)
    return !h || (h.durationSec > 0 && h.position > h.durationSec - 10) ? 0 : h.position
  }, [id, tParam])
  const [showDesc, setShowDesc] = useState(false)
  const wz = useZone('watch')
  const pz = useZone('watchPage')
  const card = useZone('card')
  const autoplay = useSettings().autoNext
  const setAutoplay = (b: boolean) => saveSettings({ autoNext: b })
  const liked = useLiked()
  const isLiked = liked.some((x) => x.id === id)
  const [dl, setDl] = useState(false)
  const [musicOpen, setMusicOpen] = useState(false)
  const [ytSave, setYtSave] = useState(false)
  const acc = useAccount()
  const later = useWatchLater()
  const localSubs = useLocalSubs()
  const { google } = useAllSubs()

  const video = useAsync(async () => (await getVideos([id]))[0], [id], `v:${id}`)
  const v = video.data
  const channel = useAsync(() => (v?.channelId ? getChannel(v.channelId) : Promise.resolve(undefined)), [v?.channelId], v?.channelId ? `ch:${v.channelId}` : undefined)
  const more = useAsync(
    () => (v?.channelId ? getPlaylistVideos('UU' + v.channelId.slice(2), 12).then((r) => r.videos.filter((x) => x.id !== id)) : Promise.resolve([])),
    [v?.channelId, id],
  )
  const dis = useAsync(() => (wz.has('dislikes') ? dislikes(id) : Promise.resolve(null)), [id])

  useEffect(() => {
    if (v) {
      recordWatch(toStored(v))
      updateWidget(decode(v.title), v.channelTitle, `watch/${v.id}`)
    }
    if (v) document.title = `${decode(v.title)} · Youfree`
    return () => {
      document.title = 'Youfree'
    }
  }, [v])

  useEffect(() => {
    setShowDesc(false)
  }, [id])
  // Mini-lecteur : si la vidéo jouait quand on quitte la page, elle continue en petit.
  const live = useRef({ t: 0, at: 0, title: '', channel: '' })
  live.current.title = v ? decode(v.title) : ''
  live.current.channel = v?.channelTitle ?? ''
  useEffect(() => {
    if (getMini()?.id) setMini(null)
    const f = (e: Event) => {
      const x = (e as CustomEvent<{ id: string; t: number }>).detail
      if (x.id === id) live.current = { ...live.current, t: x.t, at: Date.now() }
    }
    window.addEventListener('youfree:time', f)
    return () => {
      window.removeEventListener('youfree:time', f)
      const l = live.current
      if (getSettings().miniPlayer !== false && Date.now() - l.at < 1500 && l.title) setMini({ id, title: l.title, channel: l.channel, t: l.t })
    }
  }, [id])

  // Épisode d'une série : la suite est l'épisode d'après, pas une autre vidéo de la chaîne.
  const ep = useEpisode(v)
  const quit = useRef(() => {})
  quit.current = () => {
    const l = live.current
    const long = v?.durationSec || lengthOf(id)
    if (v && ep.series && long > 0 && l.t > long * 0.92) track(v, true)
  }
  useEffect(() => () => quit.current(), [id])

  const descTr = useTr(v?.description ?? '')
  if (video.error) return <div className="page"><ErrorBox error={video.error} /></div>

  const ch = channel.data
  const isLocalSub = !!v && localSubs.some((c) => c.id === v.channelId)
  const isGoogleSub = !!v && google.some((c) => c.id === v.channelId)
  // Suite : la première vidéo pas encore vue (sinon la lecture auto alternait entre les deux dernières).
  const seenIds = new Set(getHistory().map((h) => h.id))
  const next = more.data?.find((x) => !seenIds.has(x.id))

  const ended = () => {
    if (v && ep.series) track(v, true)
    if (nextInList) return nav(`/watch/${nextInList.id}?list=${plist!.id}&i=${listPos + 1}`, { replace: true })
    const then = ep.series ? ep.chain : autoplay ? next : undefined
    if (then) nav(`/watch/${then.id}`, { replace: true })
  }

  return (
    <div className="watch">
      <div className="watch-main">
        <Player key={`${id}-${tParam ?? ''}`} id={id} start={start} title={v ? decode(v.title) : ''} artist={v?.channelTitle} onEnded={ended} />
        {v && (
          <>
            <VideoExtras id={id} description={v.description} />
            {ai && <span className="ai-pill" title="Indication donnée par YouTube">Fait avec l’IA, selon YouTube</span>}
            <h1 className="watch-title">
              <Tr text={decode(v.title)} />
            </h1>
            {!plist && <EpisodePanel v={v} {...ep} />}
            <div className="watch-bar">
              <Link to={v.channelId ? `/channel/${v.channelId}` : `/watch/${id}`} className="watch-channel">
                <Avatar src={ch?.thumbnail} name={v.channelTitle} size={40} />
                <div>
                  <strong>{v.channelTitle}</strong>
                  {ch && <small>{compact(ch.subscribers)} abonnés</small>}
                </div>
              </Link>
              {wz.has('subscribe') && v.channelId && (isGoogleSub ? (
                <span className="btn ghost" title="Abonnement de ton compte Google">Abonné ✓</span>
              ) : (
                <button
                  className={`btn ${isLocalSub ? 'ghost' : ''}`}
                  onClick={() => toggleLocalSub({ id: v.channelId, title: v.channelTitle, thumbnail: ch?.thumbnail ?? '' })}
                >
                  {isLocalSub ? 'Abonné ✓' : 'S’abonner'}
                </button>
              ))}
              <div className="watch-actions">
                {acc?.mode === 'web' && !!v.channelId && acc.channelId === v.channelId && (
                  <button className="pill" onClick={() => openStudio(`video/${v.id}/edit`, 'Modifier la vidéo').catch((e: Error) => toast(e.message))}>
                    <Icon name="settings" size={18} /> Modifier
                  </button>
                )}
                {wz.keys.map((k) => {
                  if (k === 'likes') return v.likes > 0 ? (
                    <span key={k} className="pill">
                      <Icon name="like" size={18} /> {compact(v.likes + (acc && v.liked !== undefined ? Number(isLiked) - Number(v.liked) : 0))}
                    </span>
                  ) : null
                  if (k === 'dislikes') return dis.data ? (
                    <span key={k} className="pill" title="Estimation Return YouTube Dislike">
                      <span className="flip">
                        <Icon name="like" size={18} />
                      </span>{' '}
                      {compact(dis.data.dislikes)}
                    </span>
                  ) : null
                  if (k === 'like') return (
                    <button key={k} className={`pill ${isLiked ? 'on' : ''}`} aria-pressed={isLiked} onClick={() => toggleLike(toStored(v))}>
                      <Icon name="like" size={18} fill={isLiked} /> {isLiked ? 'Aimée' : 'J’aime'}
                    </button>
                  )
                  if (k === 'download') return (
                    <button key={k} className="pill" onClick={() => setDl(true)}>
                      <Icon name="download" size={18} /> Télécharger
                    </button>
                  )
                  if (k === 'later') return (
                    <button key={k} className="pill" onClick={() => toggleWatchLater(toStored(v))}>
                      <Icon name={later.some((x) => x.id === v.id) ? 'check' : 'clock'} size={18} /> Plus tard
                    </button>
                  )
                  if (k === 'share') return (
                    <button key={k} className="pill" onClick={() => shareVideo(v.id, decode(v.title))}>
                      <Icon name="share" size={18} /> Partager
                    </button>
                  )
                  if (k === 'ytsave') return acc?.mode === 'web' ? (
                    <button key={k} className="pill" onClick={() => setYtSave(true)}>
                      <Icon name="menu" size={18} /> Enregistrer
                    </button>
                  ) : null
                  if (k === 'music') return (
                    <button key={k} className="pill" onClick={() => setMusicOpen(true)}>
                      <Icon name="music" size={18} /> Musique
                    </button>
                  )
                  if (k === 'cast') return canTele ? <TeleButton key={k} pill /> : (
                    <button
                      key={k}
                      className="pill"
                      onClick={() =>
                        castToTv(document.querySelector<HTMLVideoElement>('.player video')).then(
                          () => window.dispatchEvent(new CustomEvent('youfree:toast', { detail: 'Choisis ta TV : l’écran du téléphone y sera affiché' })),
                          (e) => window.dispatchEvent(new CustomEvent('youfree:toast', { detail: (e as Error).message })),
                        )
                      }
                    >
                      <Icon name="tv" size={18} /> TV
                    </button>
                  )
                  return null
                })}
                <DownloadSheet video={toStored(v)} open={dl} onClose={() => setDl(false)} />
                {acc?.mode === 'web' && <YtPlaylistSheet videoId={v.id} open={ytSave} onClose={() => setYtSave(false)} />}
                <MusicFinder video={{ id: v.id, title: decode(v.title), channelTitle: v.channelTitle, description: v.description }} open={musicOpen} onClose={() => setMusicOpen(false)} />
              </div>
            </div>
            {pz.keys.map((k) =>
              k === 'desc' ? (
                <div key={k} className="desc-wrap">
            <div className={`desc ${showDesc ? 'open' : ''}`} onClick={() => setShowDesc(true)}>
              <strong>
                {[card.has('views') && `${compact(v.views)} vues`, card.has('date') && ago(v.publishedAt)].filter(Boolean).join(' · ')}
              </strong>
              <p>
                <Linkified text={descTr} />
              </p>
              {showDesc ? (
                <button className="link" onClick={(e) => (e.stopPropagation(), setShowDesc(false))}>
                  Moins
                </button>
              ) : (
                <button className="link">Plus</button>
              )}
            </div>
                </div>
              ) : k === 'comments' ? (
                <div key={k} className="comments-wrap">
            <section className="comments">
              <h3>Commentaires</h3>
              <CommentBox videoId={id} />
              <CommentsSection videoId={id} />
            </section>
                </div>
              ) : null,
            )}
          </>
        )}
      </div>
      {pz.has('side') && (
      <aside className="watch-side">
        {plist && (
          <div className="watch-queue">
            <div className="section-head">
              <h3>{plist.name}</h3>
              <span className="muted">
                {listPos + 1} / {plist.tracks.length}
              </span>
            </div>
            <div className="queue-list">
              {plist.tracks.map((t, i) => (
                <Link key={t.id + i} to={`/watch/${t.id}?list=${plist.id}&i=${i}`} replace className={`queue-item ${i === listPos ? 'on' : ''}`}>
                  <img src={t.thumbnail || `https://i.ytimg.com/vi/${t.id}/mqdefault.jpg`} alt="" loading="lazy" />
                  <span className="sm-text">
                    <strong>{t.title}</strong>
                    <small>{t.artist}</small>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}
        <div className="section-head">
          <h3>Plus de cette chaîne</h3>
          <label className="toggle">
            <input type="checkbox" checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} /> Lecture auto
          </label>
        </div>
        <div className="list">
          {more.data?.map((x) => (
            <VideoCard key={x.id} video={x} />
          ))}
        </div>
      </aside>
      )}
    </div>
  )
}
