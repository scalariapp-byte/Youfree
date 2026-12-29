import { ShortThumbnail } from '../components/ShortThumbnail'
import { Children, memo, useRef, useState } from 'react'
import { useHiddenAI } from '../lib/aiLabels'
import { DownloadSheet, VideoMenu } from './VideoActions'
import { Link } from 'react-router-dom'
import { getVideos, type Video } from '../lib/youtube'
import { prefetch, seedCache } from '../lib/useAsync'
import { getStreams } from '../lib/stream'
import { canUseLocal } from '../lib/nativeFetch'
import { isSlow } from '../lib/net'
import { compact, duration, ago, decode } from '../lib/format'
import type { StoredVideo } from '../lib/storage'
import { Empty } from './ErrorBox'
import { useTr } from '../lib/titleTr'
import { Avatar } from './Layout'
import { useZone } from '../lib/layout'
import { HeartButton } from './MyList'
import { Icon } from './Icon'

/** Titre traduit automatiquement si besoin. */
export function Tr({ text, music }: { text: string; music?: boolean }) {
  return <>{useTr(text, music)}</>
}

export const toStored = (v: Video): StoredVideo => ({
  id: v.id,
  title: v.title,
  channelId: v.channelId,
  channelTitle: v.channelTitle,
  thumbnail: v.thumbnail,
  durationSec: v.durationSec,
})

interface Props {
  video: Video | StoredVideo
  progress?: number
  /** Film entier : cœur « Ma liste » et téléchargement sur la carte. */
  film?: boolean
  /** Épisode vu jusqu'au bout. */
  done?: boolean
  subtitle?: string
  onRemove?: () => void
  /** Rangé par la personne ou publié par elle : jamais masqué. */
  keep?: boolean
}

/** Au toucher : on précharge les infos et les flux pour une ouverture instantanée. */
let warmTimer: number | undefined
export function warm(id: string) {
  clearTimeout(warmTimer)
  // Appui maintenu 120 ms sans glisser = intention d'ouvrir ; un défilement annule.
  warmTimer = window.setTimeout(() => {
    prefetch(`v:${id}`, async () => (await getVideos([id]))[0])
    if (canUseLocal() && !isSlow()) getStreams(id).catch(() => {})
  }, 120)
}
const cancelWarm = () => clearTimeout(warmTimer)

export const VideoCard = memo(function VideoCard({ video, progress, subtitle, film, done, onRemove, keep }: Props) {
  const ref = useRef<HTMLElement>(null)
  const ai = useHiddenAI(video.id, ref, !!keep || !!onRemove || !!progress || !('views' in video))
  const [menu, setMenu] = useState(false)
  const [dl, setDl] = useState(false)
  const { has } = useZone('card')
  const full = 'views' in video ? video : null
  const pct = progress && video.durationSec ? Math.min(100, (progress / video.durationSec) * 100) : 0
  // Vidéo finie : on la rouvre au début.
  const resume = progress && pct < 97 ? Math.floor(progress) : 0
  const meta =
    subtitle ??
    [full && full.views && has('views') ? `${compact(full.views)} vues` : '', full?.publishedAt && has('date') ? ago(full.publishedAt) : ''].filter(Boolean).join(' · ')

  if (ai) return null
  return (
    <article ref={ref} className="card" onPointerDown={() => (full && !full.isShort && seedCache(`v:${video.id}`, full), warm(video.id))} onPointerMove={cancelWarm} onPointerCancel={cancelWarm}>
      <Link to={`/watch/${video.id}${resume ? `?t=${resume}` : ''}`} className="thumb" viewTransition>
        <Thumb id={video.id} fallback={video.thumbnail} />
        {full?.live ? <span className="badge live">EN DIRECT</span> : video.durationSec > 0 && <span className="badge">{duration(video.durationSec)}</span>}
        {done && <span className="badge seen"><Icon name="check" size={13} /> Vu</span>}
        {pct > 0 && !done && (
          <span className="progress">
            <span style={{ width: `${pct}%` }} />
          </span>
        )}
      </Link>
      {film && <HeartButton item={{ id: video.id, kind: 'film_yt', name: decode(video.title), video: toStored(video as Video), channels: [], at: 0 }} />}
      <div className="card-info">
        {has('avatar') && <Link to={video.channelId ? `/channel/${video.channelId}` : `/watch/${video.id}`} className="card-avatar" aria-label={video.channelTitle}>
          <Avatar src={full?.channelAvatar} name={video.channelTitle || '?'} />
        </Link>}
        <div className="card-body">
          <Link to={`/watch/${video.id}`} className="card-title" title={decode(video.title)}>
            <Tr text={decode(video.title)} />
          </Link>
          {(has('channel') || meta) && (
            <div className="card-meta">
              {has('channel') && (video.channelId ? <Link to={`/channel/${video.channelId}`}>{video.channelTitle}</Link> : <span>{video.channelTitle}</span>)}
              {meta && <span>{has('channel') && ' · '}{meta}</span>}
            </div>
          )}
        </div>
        <div className="card-actions">
          {film && (
            <button className="icon-btn small" aria-label="Télécharger ce film" onClick={() => setDl(true)}>
              <Icon name="download" size={19} />
            </button>
          )}
          <button className="icon-btn small" aria-label="Options" onClick={() => setMenu(true)}>
            <Icon name="dots" size={20} />
          </button>
          {onRemove && (
            <button className="icon-btn small" title="Retirer" onClick={onRemove}>
              <Icon name="close" size={18} />
            </button>
          )}
        </div>
        {film && <DownloadSheet video={toStored(video as Video)} open={dl} onClose={() => setDl(false)} />}
        <VideoMenu video={'views' in video ? toStored(video) : video} open={menu} onClose={() => setMenu(false)} />
      </div>
    </article>
  )
})

/** Miniature adaptée à l'écran : 320 px en liste, 1280 px en pleine largeur (sans bandes noires). */
export function Thumb({ id, fallback }: { id: string; fallback: string }) {
  const base = `https://i.ytimg.com/vi/${id}/`
  return (
    <img
      src={base + 'mqdefault.jpg'}
      srcSet={`${base}mqdefault.jpg 320w, ${base}hq720.jpg 1280w`}
      sizes="(max-width: 560px) 100vw, 360px"
      alt=""
      loading="lazy"
      decoding="async"
      onError={(e) => {
        const img = e.currentTarget
        if (img.srcset) {
          img.srcset = ''
          img.src = fallback || base + 'hqdefault.jpg'
        }
      }}
    />
  )
}

export function VideoGrid({ children }: { children: React.ReactNode }) {
  if (Children.count(children) === 0) return <Empty />
  return <div className="grid">{children}</div>
}

export function Skeletons({ n = 12 }: { n?: number }) {
  return (
    <div className="grid">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="card skeleton">
          <div className="thumb" />
          <div className="card-info">
            <span className="avatar sk" />
            <div className="card-body">
              <div className="line" />
              <div className="line short" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/** Carte verticale 9:16 pour un Short. */
export function ShortCard({ video, list, keep }: { video: Video; list?: Video[]; keep?: boolean }) {
  const ref = useRef<HTMLAnchorElement>(null)
  const ai = useHiddenAI(video.id, ref, !!keep)
  const { has } = useZone('card')
  if (ai) return null
  return (
    <Link ref={ref} to={`/shorts?v=${video.id}`} state={{ list }} className="short-card">
      <ShortThumbnail id={video.id} thumbnail={video.thumbnail} />
      <span className="short-info">
        <span className="short-title">
          <Tr text={decode(video.title)} />
        </span>
        {video.views > 0 && has('views') && <small>{compact(video.views)} vues</small>}
      </span>
    </Link>
  )
}

export function ShortsShelf({ shorts, title = 'Shorts', more = true }: { shorts: Video[]; title?: string; more?: boolean }) {
  if (!shorts.length) return null
  return (
    <section className="shelf">
      <div className="section-head">
        <h2>
          <Icon name="shorts" /> {title}
        </h2>
        {more && <Link to="/shorts">Tout voir</Link>}
      </div>
      <div className="shorts-row">
        {shorts.slice(0, 20).map((s) => (
          <ShortCard key={s.id} video={s} list={shorts} />
        ))}
      </div>
    </section>
  )
}
