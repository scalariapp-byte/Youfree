import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isStream, nameOf } from '../lib/sites'
import { siteUrl } from '../lib/storage'

/** Lecteur d'un lien vidéo direct (.mp4, .webm, .m3u8…). */
export function Play() {
  const [params] = useSearchParams()
  const url = siteUrl(params.get('u'))
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const [again, setAgain] = useState(0)
  useEffect(() => {
    const el = video.current
    if (!el || !url) return
    let gone = false
    let stop = () => {}
    setError('')
    void import('../lib/music').then((m) => m.pauseMusic())
    if (isStream(url))
      import('hls.js/light').then(
        ({ default: Hls }) => {
          if (gone) return
          const h = new Hls()
          stop = () => h.destroy()
          h.on(Hls.Events.ERROR, (_, d) => {
            if (!d.fatal) return
            h.destroy()
            setError(d.type === Hls.ErrorTypes.NETWORK_ERROR ? 'Le lien ne répond pas, ou son site refuse la lecture dans une autre appli.' : 'Cette vidéo est abîmée ou protégée : elle ne peut pas être lue ici.')
          })
          h.loadSource(url)
          h.attachMedia(el)
        },
        () => setError('Lecteur non chargé. Réessaie.'),
      )
    else el.src = url
    return () => {
      gone = true
      stop()
      el.removeAttribute('src')
      el.load()
    }
  }, [url, again])
  if (!url) return <p className="muted page">Ce lien n’est pas valable.</p>
  return (
    <div className="page play-page">
      <video
        ref={video}
        controls
        autoPlay
        playsInline
        onError={(e) => e.currentTarget.getAttribute('src') && !isStream(url) && setError(e.currentTarget.error?.code === 2 ? 'La connexion a été coupée pendant la lecture.' : 'Vidéo introuvable, ou dans un format que l’appli ne sait pas lire.')}
      />
      <h1>{params.get('t') || nameOf(url)}</h1>
      {error && (
        <div>
          <p>{error}</p>
          <button className="btn" onClick={() => setAgain((n) => n + 1)}>
            Réessayer
          </button>
        </div>
      )}
    </div>
  )
}
