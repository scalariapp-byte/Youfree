import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ContinueSeries, MyListPane, ShowCard, showItem } from '../components/Shows'
import { VideoDownloads } from '../components/MyList'
import { Skeletons, VideoCard } from '../components/VideoCard'
import { airedKinds, type Aired } from '../lib/aired'
import { learn, showId } from '../lib/episodes'
import { genresOf, genreText } from '../lib/genres'
import { useZone } from '../lib/layout'
import { DEFAULT_OPTS } from '../lib/searchPlus'
import { groupShows } from '../lib/shows'
import { removeSeries, useMyList, useSettings } from '../lib/storage'
import { searchPlus, type Video } from '../lib/youtube'

/** Assez pour deux lignes pleines sur un grand écran. */
const SHOWN = 12
/** Gardé une demi-heure : revenir sur l'onglet est immédiat. */
const kept = new Map<Aired, { at: number; videos: Video[] }>()
const grouped = (k: Aired) => k === 'serie_yt' || k === 'anime_yt'
const enough = (k: Aired, l: Video[]) => (grouped(k) ? groupShows(l).length : l.length) >= SHOWN

async function load(kind: Aired) {
  const old = kept.get(kind)
  if (old && Date.now() - old.at < 30 * 60_000) return old.videos
  let r = await searchPlus('', { ...DEFAULT_OPTS, aired: kind })
  const all = new Map(r.videos.map((v) => [v.id, v]))
  for (let i = 0; i < 2 && r.cursor && !enough(kind, [...all.values()]); i++) {
    r = await searchPlus('', { ...DEFAULT_OPTS, aired: kind }, r.cursor)
    r.videos.forEach((v) => all.set(v.id, v))
  }
  const videos = [...all.values()]
  if (videos.length) kept.set(kind, { at: Date.now(), videos })
  return videos
}

function Category({ kind, label }: { kind: Aired; label: string }) {
  const nav = useNavigate()
  const { has } = useZone('card')
  const [videos, setVideos] = useState<Video[] | null>(kept.get(kind)?.videos ?? null)
  const [failed, setFailed] = useState(false)
  const [again, setAgain] = useState(0)
  useEffect(() => {
    let ok = true
    setFailed(false)
    load(kind).then((v) => ok && setVideos(v), () => ok && setFailed(true))
    return () => {
      ok = false
    }
  }, [kind, again])
  // Deux lignes pleines, quelle que soit la largeur de la fenêtre.
  const box = useRef<HTMLDivElement>(null)
  const [n, setN] = useState(8)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setN(Math.min(SHOWN, 2 * getComputedStyle(el).gridTemplateColumns.split(' ').length)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [!!videos?.length, failed])
  const shows = videos && grouped(kind) ? groupShows(videos).slice(0, n) : []
  useEffect(() => shows.forEach((s) => learn(showId(kind, s.name), s.videos)))
  return (
    <section>
      <div className="section-head">
        <h2>{label}</h2>
        <Link to={`/search?cat=${kind}`}>Tout voir</Link>
      </div>
      {genresOf(kind).length > 0 && (
        <div className="chips" aria-label={`Thèmes : ${label}`}>
          {genresOf(kind).map(([k, l]) => (
            <Link key={k} className="chip" to={`/search?cat=${kind}&genre=${k}`}>
              {l}
            </Link>
          ))}
        </div>
      )}
      {failed ? (
        <button className="btn ghost" onClick={() => setAgain((n) => n + 1)}>
          Réessayer
        </button>
      ) : !videos ? (
        <Skeletons n={4} />
      ) : !videos.length ? (
        <p className="muted">Rien à montrer pour le moment.</p>
      ) : (
        <div className="grid" ref={box}>
          {grouped(kind)
            ? shows.map((s) => (
                <ShowCard
                  key={s.key}
                  item={showItem(kind, s.name, s.videos)}
                  meta="Voir les épisodes"
                  genres={has('themes') ? genreText(kind, s.videos) : ''}
                  open={() => nav(`/search?cat=${kind}&show=${encodeURIComponent(s.name)}`)}
                />
              ))
            : videos.slice(0, n).map((v) => <VideoCard key={v.id} video={v} note={genreText(kind, [v])} film={kind === 'film_yt'} />)}
        </div>
      )}
    </section>
  )
}

/** Onglet « Films et séries » de la barre de gauche (ordinateur). */
export function Catalog() {
  const { lang } = useSettings()
  const mine = useMyList().length > 0
  const nav = useNavigate()
  return (
    <div className="page catalog">
      <h1 className="page-title">Films et séries</h1>
      <VideoDownloads />
      <ContinueSeries onRemove={removeSeries} />
      {airedKinds(lang).map(([k, l]) => (
        <Category key={k} kind={k} label={l} />
      ))}
      {mine && (
        <section>
          <div className="section-head">
            <h2>Ma liste</h2>
          </div>
          <MyListPane open={(x) => nav(`/search?cat=${x.kind}&show=${encodeURIComponent(x.name)}`)} />
        </section>
      )}
    </div>
  )
}
