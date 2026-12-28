import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { Aired } from '../lib/aired'
import { countShow, inRange, learn, loadShow, seriesOf, showId, toWatch, track, useCounts, useShow } from '../lib/episodes'
import { ago, compact } from '../lib/format'
import { genreText } from '../lib/genres'
import { useZone } from '../lib/layout'
import { episodeOf, epLabel, follows, groupShows, inOrder, newest, nextEpisode, seasonOf, sortShows, topViews, voiceChoices, voices, type Order } from '../lib/shows'
import { editMyList, saveSettings, useHistory, useMyList, useSeries, useSettings, type ListItem, type StoredVideo } from '../lib/storage'
import type { Video } from '../lib/youtube'
import { ErrorBox } from './ErrorBox'
import { Icon } from './Icon'
import { HeartButton, SeasonDownload, VideoDownloads } from './MyList'
import { Skeletons, Thumb, toStored, VideoCard, VideoGrid } from './VideoCard'

export const showItem = (kind: Aired, name: string, videos: Video[]): ListItem => ({
  id: showId(kind, name),
  kind,
  name,
  video: toStored(videos[0]),
  channels: [...new Set(videos.map((v) => v.channelId).filter(Boolean))].slice(0, 4),
  at: 0,
})

/** Carte d'une série : image, nom, et un cœur. */
export function ShowCard({ item, badge, meta, genres, open }: { item: ListItem; badge?: string; meta: string; genres?: string; open: () => void }) {
  return (
    <article className="card show-card">
      <button className="show-open" onClick={open}>
        <span className="thumb">
          <Thumb id={item.video.id} fallback={item.video.thumbnail} />
          {badge && <span className="badge">{badge}</span>}
        </span>
        <span className="card-title">{item.name}</span>
        <span className="card-meta">{meta}</span>
        {genres && <span className="card-meta show-genres">{genres}</span>}
      </button>
      <HeartButton item={item} />
    </article>
  )
}

/** Une carte par série. */
export function ShowGrid({ videos, kind, order, episodes, onCounting, open }: { videos: Video[]; kind: Aired; order: Order; episodes: string; onCounting: (b: boolean) => void; open: (name: string) => void }) {
  const { has } = useZone('card')
  const all = sortShows(groupShows(videos), order)
  const counts = useCounts()
  const count = (name: string) => counts[showId(kind, name)]
  // Filtre par nombre d'épisodes : chaque série est comptée, trois à la fois, et s'affiche dès que c'est fait.
  const todo = episodes ? all.filter((s) => !count(s.name)).map((s) => s.name) : []
  const shows = episodes ? all.filter((s) => count(s.name) && inRange(count(s.name).n, episodes)) : all
  const left = useRef(todo)
  left.current = todo
  const counting = todo.length > 0
  useEffect(() => {
    onCounting(counting)
    if (!counting) return
    let alive = true
    const taken = new Set<string>()
    const work = async () => {
      for (let n; alive && (n = left.current.find((x) => !taken.has(x))); ) (taken.add(n), await countShow(kind, n))
    }
    for (let i = 0; i < 3; i++) void work()
    return () => {
      alive = false
    }
  }, [counting, kind])
  useEffect(() => () => onCounting(false), [])
  const why = (l: Video[]) => (order === 'popularity' && has('views') && topViews(l) ? `${compact(topViews(l))} vues` : order === 'recent' && has('date') && newest(l) ? ago(newest(l)) : 'Voir les épisodes')
  useEffect(() => all.forEach((s) => learn(showId(kind, s.name), s.videos)))
  return (
    <>
    {counting && <p className="muted" role="status">Je compte les épisodes : {all.length - todo.length} série{all.length - todo.length > 1 ? 's' : ''} sur {all.length}…</p>}
    {!!episodes && !counting && !shows.length && <p className="muted">Aucune série avec ce nombre d’épisodes dans la liste pour le moment.</p>}
    <div className="grid">
      {shows.map((s) => (
        <ShowCard
          key={s.key}
          item={showItem(kind, s.name, s.videos)}
          badge={count(s.name)?.n ? `${count(s.name).n}${count(s.name).more ? '+' : ''} épisode${count(s.name).n > 1 ? 's' : ''}` : ''}
          meta={`${has('channel') ? `${s.videos[0].channelTitle} · ` : ''}${why(s.videos)}`}
          genres={has('themes') ? genreText(kind, s.videos) : ''}
          open={() => open(s.name)}
        />
      ))}
    </div>
    </>
  )
}

/** Tous les épisodes trouvés d'une série, par saison. */
export function ShowPage({ kind, name }: { kind: Aired; name: string }) {
  const id = showId(kind, name)
  const { videos, busy, full, error } = useShow(kind, name)
  const [params, setParams] = useSearchParams()
  const both = voiceChoices(videos)
  const asked = params.get('ver')
  const ver = both.find(([k]) => k === asked)?.[0] ?? ''
  const setVer = (k: string) => {
    const p = new URLSearchParams(params)
    if (k) p.set('ver', k)
    else p.delete('ver')
    setParams(p, { replace: true })
  }
  const [dl, setDl] = useState(false)
  const history = useHistory()
  const mine = useSeries().find((s) => s.id === id)
  const saved = useMyList().find((x) => x.id === id)
  // Page ouverte : le nouvel épisode n'est plus « nouveau », et les chaînes de la série sont connues.
  useEffect(() => {
    if (saved?.fresh) editMyList(id, { fresh: undefined })
  }, [saved?.fresh])
  const list = inOrder(ver ? videos.filter((v) => voices(v).includes(ver)) : videos)
  // Pas de numéro de saison dans le titre : c'est presque toujours la première.
  const at = (v: Video) => seasonOf(v) || 1
  const seasons = [...new Set(list.map(at))].sort((a, b) => a - b)
  // Un épisode en VF et en VOSTFR ne compte qu'une fois.
  const count = new Set(list.map((v) => (episodeOf(v) ? `${at(v)}.${episodeOf(v)}` : v.id))).size
  const numbered = list.some((v) => episodeOf(v))
  const resume: StoredVideo | undefined = mine ? toWatch({ ...mine, next: nextEpisode(videos, mine.last) ?? mine.next }) : list[0]
  return (
    <div className="page results">
      <h1 className="page-title">{name}</h1>
      {genreText(kind, videos) && <p className="show-genres">{genreText(kind, videos)}</p>}
      <p className="muted" role="status">
        {count} {numbered ? 'épisode' : 'vidéo'}
        {count > 1 ? 's' : ''}
        {busy ? ' · recherche des autres…' : ' trouvé' + (numbered ? '' : 'e') + (count > 1 ? 's' : '')}
      </p>
      {videos.length > 0 && (
        <div className="show-actions">
          {resume && (
            <Link className="btn" to={`/watch/${resume.id}`}>
              <Icon name="play" size={18} /> {mine ? 'Continuer' : 'Regarder'}
              {epLabel(resume) && ` · ${epLabel(resume)}`}
            </Link>
          )}
          <HeartButton wide item={showItem(kind, name, videos)} />
          <button className="pill" onClick={() => setDl(true)}>
            <Icon name="download" size={18} /> Télécharger
          </button>
        </div>
      )}
      <VideoDownloads />
      {both.length > 0 && (
        <div className="chips" aria-label="Version">
          {[['', 'Toutes les versions'], ...both].map(([k, l]) => (
            <button key={k} className={`chip ${ver === k ? 'on' : ''}`} aria-pressed={ver === k} onClick={() => setVer(k)}>
              {l}
            </button>
          ))}
        </div>
      )}
      {!list.length && busy && <Skeletons n={4} />}
      {seasons.map((n) => (
        <section key={n}>
          {seasons.length > 1 && <h2>{`${name === 'Kaamelott' ? 'Livre' : 'Saison'} ${n}`}</h2>}
          <VideoGrid>
            {list
              .filter((v) => at(v) === n)
              .map((v) => (
                <VideoCard key={v.id} video={v} done={mine?.done.includes(v.id)} progress={history.find((h) => h.id === v.id)?.position} />
              ))}
          </VideoGrid>
        </section>
      ))}
      {!list.length && !busy && full && <p className="muted">Aucun épisode trouvé pour le moment.</p>}
      {error && <ErrorBox error={error} onRetry={() => void loadShow(kind, name)} />}
      <SeasonDownload videos={videos} voice={ver} open={dl} onClose={() => setDl(false)} />
    </div>
  )
}

/** Dans le lecteur : la série de la vidéo, son épisode suivant, et ce qu'il faut faire à la fin. */
export function useEpisode(v: Video | undefined) {
  const s = seriesOf(v)
  const { videos } = useShow(s?.kind, s?.name ?? '')
  const auto = useSettings().autoEpisode !== false
  const next = s && v ? nextEpisode(videos, v) : undefined
  useEffect(() => {
    if (v && s) track(v)
  }, [v?.id, s?.id, next?.id])
  return { series: s, videos, next, auto, chain: auto && !!next && !!v && follows(v, next) ? next : undefined }
}
export function EpisodePanel({ v, videos, next, auto, series }: { v: Video } & ReturnType<typeof useEpisode>) {
  const done = useSeries().find((x) => x.id === series?.id)?.done ?? []
  if (!series) return null
  const list = inOrder(videos)
  const around = Math.max(0, list.findIndex((x) => x.id === v.id) - 1)
  return (
    <div className="watch-queue episodes">
      <div className="section-head">
        <h3>
          <Link to={`/search?cat=${series.kind}&show=${encodeURIComponent(series.name)}`}>{series.name}</Link>
        </h3>
        <label className="toggle">
          <input type="checkbox" checked={auto} onChange={(e) => saveSettings({ autoEpisode: e.target.checked })} /> Enchaîner
        </label>
      </div>
      {next ? (
        <Link className="btn next-ep" to={`/watch/${next.id}`} replace>
          <Icon name="fwd" size={18} /> Épisode suivant{epLabel(next) && ` · ${epLabel(next)}`}
        </Link>
      ) : (
        <p className="muted small-hint">Pas d’épisode suivant trouvé.</p>
      )}
      {list.length > 1 && (
        <div className="queue-list">
          {list.slice(around, around + 12).map((x) => (
            <Link key={x.id} to={`/watch/${x.id}`} replace className={`queue-item ${x.id === v.id ? 'on' : ''}`}>
              <img src={x.thumbnail || `https://i.ytimg.com/vi/${x.id}/mqdefault.jpg`} alt="" loading="lazy" />
              <span className="sm-text">
                <strong>{x.title}</strong>
                <small>{[epLabel(x), done.includes(x.id) && 'Vu'].filter(Boolean).join(' · ')}</small>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

/** Rangée « Continuer » : pour chaque série commencée, l'épisode à lancer. */
export function ContinueSeries({ onRemove }: { onRemove: (id: string) => void }) {
  const history = useHistory()
  const items = useSeries().flatMap((s) => {
    const v = toWatch(s)
    return v ? [{ s, v, pos: history.find((h) => h.id === v.id)?.position }] : []
  })
  if (!items.length) return null
  return (
    <section className="continue-series">
      <div className="section-head">
        <h2>Continuer mes séries</h2>
        <Link to="/library?tab=mylist">Ma liste</Link>
      </div>
      <div className="row">
        {items.slice(0, 12).map(({ s, v, pos }) => (
          <article key={s.id} className="card show-card">
            <Link to={`/watch/${v.id}`} className="show-open">
              <span className="thumb">
                <Thumb id={v.id} fallback={v.thumbnail} />
                {!!pos && v.durationSec > 0 && (
                  <span className="progress">
                    <span style={{ width: `${Math.min(100, (pos / v.durationSec) * 100)}%` }} />
                  </span>
                )}
              </span>
              <span className="card-title">{s.name}</span>
              <span className="card-meta">{[epLabel(v), pos ? 'Reprendre' : v.id === s.last.id ? 'Commencer' : 'À suivre'].filter(Boolean).join(' · ')}</span>
            </Link>
            <button className="heart" aria-label={`Retirer ${s.name} de cette rangée`} onClick={() => onRemove(s.id)}>
              <Icon name="close" size={16} />
            </button>
          </article>
        ))}
      </div>
    </section>
  )
}

/** Page « Ma liste » de la Bibliothèque. */
export function MyListPane({ open }: { open: (x: ListItem) => void }) {
  const list = useMyList()
  const series = useSeries()
  const [only, setOnly] = useState('')
  const kinds = ([['film_yt', 'Films'], ['serie_yt', 'Séries'], ['anime_yt', 'Animés']] as const).filter(([k]) => list.some((x) => x.kind === k))
  const shown = kinds.some(([k]) => k === only) ? list.filter((x) => x.kind === only) : list
  if (!list.length) return <p className="muted">Rien pour l’instant. Touche le cœur sur un film, une série ou un animé pour le garder ici.</p>
  return (
    <>
      {kinds.length > 1 && (
        <div className="chips">
          {[['', 'Tout'], ...kinds].map(([k, l]) => (
            <button key={k} className={`chip ${only === k ? 'on' : ''}`} onClick={() => setOnly(k)}>
              {l}
            </button>
          ))}
        </div>
      )}
      <VideoGrid>
        {shown.map((x) => {
          if (x.kind === 'film_yt') return <VideoCard key={x.id} video={x.video} film />
          const s = series.find((y) => y.id === x.id)
          const v = s && toWatch(s)
          return <ShowCard key={x.id} item={x} badge={x.fresh ? 'Nouvel épisode' : ''} meta={v && epLabel(v) ? `Continuer · ${epLabel(v)}` : 'Voir les épisodes'} open={() => open(x)} />
        })}
      </VideoGrid>
    </>
  )
}
