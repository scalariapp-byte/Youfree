import { RobotCheck } from './RobotCheck'
import { useEffect, useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { Icon } from './Icon'
import { saveSettings, getLiked, getWatchLater, blockChannel, toggleLike, toggleWatchLater, type StoredVideo } from '../lib/storage'
import { download, listQualities, type Quality } from '../lib/download'
import { isNative } from '../lib/nativeFetch'
import { shareVideo } from '../lib/share'
import { copyText, toast } from '../lib/toast'
import { TopicSheet } from './TopicBlock'
import { MusicFinder } from './MusicFinder'
import { YtPlaylistSheet } from './YtPlaylistSheet'
import { useAccount } from '../lib/google'
import { AddToPlaylist } from './AddToPlaylist'

/** Choix de la qualité puis téléchargement avec progression. */
export function DownloadSheet({ video, open, onClose }: { video: StoredVideo; open: boolean; onClose: () => void }) {
  const [opts, setOpts] = useState<Quality[] | null>(null)
  const [state, setState] = useState<{ p: number; step: string } | null>(null)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    if (!open || state) return
    setMsg('')
    setOpts(null)
    listQualities(video.id).then(setOpts, (e) => setMsg((e as Error).message))
  }, [open, video.id])
  const shown = useRef(open)
  shown.current = open
  const go = (q: Quality) => {
    // Fenêtre fermée entre-temps : le résultat s'affiche en bas de l'écran.
    const done = (m: string) => (setState(null), setMsg(m), shown.current || toast(m))
    setState({ p: 0, step: 'Préparation' })
    download(video.id, video.title, q, (p, step) => setState({ p, step })).then(
      (r) => done(`Enregistré dans ${r.path}`),
      (e) => done((e as Error).message),
    )
  }
  return (
    <Sheet open={open} onClose={onClose} title="Télécharger">
      {!isNative() ? (
        <p className="muted">Disponible dans l’application Android.</p>
      ) : state ? (
        <div className="dl-progress">
          <div className="bar">
            <span style={{ width: `${state.p}%` }} />
          </div>
          <small>
            {state.step} · {state.p} %
          </small>
          <button className="btn ghost" onClick={onClose}>Continuer en arrière-plan</button>
        </div>
      ) : (
        <>
        {opts && opts.length > 0 && Math.max(...opts.map((o) => o.height)) < 480 && (
          <>
            <p className="muted small-hint">YouTube ne donne que des petites qualités : vérifie que tu n’es pas un robot pour débloquer le 720p/1080p, puis rouvre ce menu.</p>
            <RobotCheck />
          </>
        )}
        <div className="sheet-list">
          {!opts && !msg && <span className="spinner" />}
          {opts?.map((o) => (
            <button key={o.height} onClick={() => go(o)}>
              <Icon name="download" />
              <span>
                {o.height >= 2160 ? '4K · ' : o.height >= 1440 ? '2K · ' : o.height >= 720 ? 'HD · ' : ''}{o.height}p
              </span>
              <small>{o.ext.toUpperCase()}</small>
            </button>
          ))}
        </div>
        </>
      )}
      {msg && <p className="muted">{msg}</p>}
    </Sheet>
  )
}

/** Menu ⋮ d'une vidéo : j'aime, plus tard, télécharger, masquer la chaîne, lien. */
export function VideoMenu({ video, open, onClose, short }: { video: StoredVideo; open: boolean; onClose: () => void; short?: boolean }) {
  const [dl, setDl] = useState(false)
  const [mf, setMf] = useState(false)
  const [ytpl, setYtpl] = useState(false)
  const acc = useAccount()
  const [topic, setTopic] = useState(false)
  const [pl, setPl] = useState(false)
  const liked = getLiked().some((x) => x.id === video.id)
  const later = getWatchLater().some((x) => x.id === video.id)
  const act = (f: () => void) => () => (f(), onClose())
  return (
    <>
      <Sheet open={open} onClose={onClose}>
        <div className="sheet-list">
          <button onClick={act(() => toggleLike(video))}>
            <Icon name="like" fill={liked} /> {liked ? 'Je n’aime plus' : 'J’aime'}
          </button>
          <button onClick={act(() => toggleWatchLater(video))}>
            <Icon name={later ? 'check' : 'clock'} /> {later ? 'Retirer de « Plus tard »' : 'Regarder plus tard'}
          </button>
          <button onClick={() => (onClose(), setPl(true))}>
            <Icon name="music" /> Ajouter à une playlist
          </button>
          {acc?.mode === 'web' && (
            <button onClick={() => (onClose(), setYtpl(true))}>
              <Icon name="menu" /> Enregistrer dans une playlist YouTube
            </button>
          )}
          <button onClick={() => (onClose(), setMf(true))}>
            <Icon name="search" /> Quelle est cette musique ?
          </button>
          <button onClick={() => (onClose(), setDl(true))}>
            <Icon name="download" /> Télécharger
          </button>
          <button onClick={act(() => shareVideo(video.id, video.title))}>
            <Icon name="share" /> Partager…
          </button>
          <button onClick={act(() => void copyText(`https://youtu.be/${video.id}`, 'Lien copié'))}>
            <Icon name="link" /> Copier le lien
          </button>
          <button className="danger" onClick={() => (onClose(), setTopic(true))}>
            <Icon name="block" /> Ne plus voir ce type de vidéos…
          </button>
          {video.channelTitle && (
            <button className="danger" onClick={act(() => blockChannel({ id: video.channelId, title: video.channelTitle, thumbnail: '' }))}>
              <Icon name="block" /> Ne plus voir « {video.channelTitle} »
            </button>
          )}
          {video.channelTitle && (
            <button
              className="danger"
              onClick={act(() => {
                blockChannel({ id: video.channelId, title: video.channelTitle, thumbnail: '' })
                saveSettings({ hideAI: true, hideClickbait: true, hideHate: true, hidePolitics: true })
                window.dispatchEvent(new CustomEvent('youfree:toast', { detail: `« ${video.channelTitle} » masquée. Filtres IA, putaclic, haine et politique activés.` }))
              })}
            >
              <Icon name="block" /> Vidéo IA, putaclic, haineuse ou politique : masquer la chaîne
            </button>
          )}
        </div>
      </Sheet>
      <DownloadSheet video={video} open={dl} onClose={() => setDl(false)} />
      {acc?.mode === 'web' && <YtPlaylistSheet videoId={video.id} open={ytpl} onClose={() => setYtpl(false)} />}
      <MusicFinder video={video} isShort={short || (video.durationSec > 0 && video.durationSec <= 180)} open={mf} onClose={() => setMf(false)} />
      <TopicSheet video={video} open={topic} onClose={() => setTopic(false)} />
      <AddToPlaylist track={pl ? { id: video.id, title: video.title, artist: video.channelTitle, thumbnail: video.thumbnail || `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg` } : null} open={pl} onClose={() => setPl(false)} />
    </>
  )
}
