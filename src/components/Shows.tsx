import { useEffect, useState } from 'react'
import type { Aired } from '../lib/aired'
import { ago, compact } from '../lib/format'
import { useZone } from '../lib/layout'
import { genreText } from '../lib/genres'
import { DEFAULT_OPTS } from '../lib/searchPlus'
import { episodeOf, groupShows, inOrder, newest, seasonOf, showKey, showOf, sortShows, topViews, type Order } from '../lib/shows'
import { searchPlus, type SearchCursor, type Video } from '../lib/youtube'
import { ErrorBox } from './ErrorBox'
import { Skeletons, Thumb, VideoCard, VideoGrid } from './VideoCard'

/** Épisodes déjà rencontrés, par série : la page s'ouvre aussitôt, et « retour » la rend complète. */
const known = new Map<string, { videos: Video[]; full: boolean }>()
const idOf = (kind: Aired, name: string) => `${kind}:${showKey(name)}`
function learn(id: string, videos: Video[], full = false) {
  const old = known.get(id)
  const all = [...new Map([...(old?.videos ?? []), ...videos].map((v) => [v.id, v])).values()]
  known.set(id, { videos: all, full: full || !!old?.full })
  if (known.size > 400) known.delete(known.keys().next().value!)
  return all
}

/** Une carte par série. */
export function ShowGrid({ videos, kind, order, open }: { videos: Video[]; kind: Aired; order: Order; open: (name: string) => void }) {
  const { has } = useZone('card')
  const shows = sortShows(groupShows(videos), order)
  const why = (l: Video[]) => (order === 'popularity' && has('views') && topViews(l) ? `${compact(topViews(l))} vues` : order === 'recent' && has('date') && newest(l) ? ago(newest(l)) : 'Voir les épisodes')
  useEffect(() => shows.forEach((s) => learn(idOf(kind, s.name), s.videos)))
  return (
    <div className="grid">
      {shows.map((s) => (
        <button key={s.key} className="card show-card" onClick={() => open(s.name)}>
          <span className="thumb">
            <Thumb id={s.videos[0].id} fallback={s.videos[0].thumbnail} />
            {s.videos.length > 1 && <span className="badge">{s.videos.length} vidéos</span>}
          </span>
          <span className="card-title">{s.name}</span>
          <span className="card-meta">{has('channel') && `${s.videos[0].channelTitle} · `}{why(s.videos)}</span>
          {has('themes') && genreText(kind, s.videos) && <span className="card-meta show-genres">{genreText(kind, s.videos)}</span>}
        </button>
      ))}
    </div>
  )
}

/** Tous les épisodes trouvés d'une série, par saison. */
export function ShowPage({ kind, name }: { kind: Aired; name: string }) {
  const id = idOf(kind, name)
  const [videos, setVideos] = useState<Video[]>(() => known.get(id)?.videos ?? [])
  const [busy, setBusy] = useState(() => !known.get(id)?.full)
  const [error, setError] = useState<Error | null>(null)
  const [turn, retry] = useState(0)
  useEffect(() => {
    if (known.get(id)?.full) return
    let alive = true
    setBusy(true)
    setError(null)
    ;(async () => {
      let cursor: SearchCursor | undefined
      for (let i = 0; i < 5 && alive; i++) {
        const r = await searchPlus(name, { ...DEFAULT_OPTS, aired: kind }, cursor)
        const mine = r.videos.filter((v) => showKey(showOf(v)) === showKey(name))
        const all = learn(id, mine)
        if (alive) setVideos(all)
        cursor = r.cursor
        if (!cursor) break
      }
      if (alive) learn(id, [], true)
    })()
      .catch((e) => alive && setError(e as Error))
      .finally(() => alive && setBusy(false))
    return () => {
      alive = false
    }
  }, [id, turn])
  const list = inOrder(videos)
  // Pas de numéro de saison dans le titre : c'est presque toujours la première.
  const at = (v: Video) => seasonOf(v) || 1
  const seasons = [...new Set(list.map(at))].sort((a, b) => a - b)
  // Un épisode en VF et en VOSTFR ne compte qu'une fois.
  const count = new Set(list.map((v) => (episodeOf(v) ? `${at(v)}.${episodeOf(v)}` : v.id))).size
  const numbered = list.some((v) => episodeOf(v))
  return (
    <div className="page results">
      <h1 className="page-title">{name}</h1>
      {genreText(kind, videos) && <p className="show-genres">{genreText(kind, videos)}</p>}
      <p className="muted" role="status">
        {count} {numbered ? 'épisode' : 'vidéo'}
        {count > 1 ? 's' : ''}
        {busy ? ' · recherche des autres…' : ' trouvé' + (numbered ? '' : 'e') + (count > 1 ? 's' : '')}
      </p>
      {!list.length && busy && <Skeletons n={4} />}
      {seasons.map((n) => (
        <section key={n}>
          {seasons.length > 1 && <h2>{`${name === 'Kaamelott' ? 'Livre' : 'Saison'} ${n}`}</h2>}
          <VideoGrid>
            {list.filter((v) => at(v) === n).map((v) => <VideoCard key={v.id} video={v} />)}
          </VideoGrid>
        </section>
      ))}
      {error && <ErrorBox error={error} onRetry={() => retry((x) => x + 1)} />}
    </div>
  )
}
