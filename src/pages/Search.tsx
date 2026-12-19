import { useZone } from '../lib/layout'
import { Fragment, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { VideoCard, VideoGrid, Skeletons, ShortCard } from '../components/VideoCard'
import { ErrorBox } from '../components/ErrorBox'
import { Infinite } from '../components/Infinite'
import { FilterButton, FiltersSheet } from '../components/SearchFilters'
import { searchPlus, splitShorts, type SearchCursor, type Video } from '../lib/youtube'
import { DEFAULT_OPTS, type SearchOpts } from '../lib/searchPlus'

const KEY = 'youfree:searchOpts'
const saved = (): SearchOpts => {
  try {
    return { ...DEFAULT_OPTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return DEFAULT_OPTS
  }
}

export function Search() {
  const [params] = useSearchParams()
  const q = params.get('q') ?? ''
  const [opts, setOpts] = useState<SearchOpts>(saved)
  const [sheet, setSheet] = useState(false)
  const [items, setItems] = useState<Video[]>([])
  const [cursor, setCursor] = useState<SearchCursor | undefined>()
  const [done, setDone] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const gen = useRef(0)

  // Nouvelle recherche (texte ou filtres) : on repart de zéro.
  useEffect(() => {
    const g = ++gen.current
    setItems([])
    setCursor(undefined)
    setDone(false)
    setError(null)
    if (!q) return
    searchPlus(q, opts).then(
      (r) => g === gen.current && (setItems(r.videos), setCursor(r.cursor), setDone(!r.cursor)),
      (e) => g === gen.current && setError(e),
    )
  }, [q, opts])

  const more = async () => {
    const g = gen.current
    const r = await searchPlus(q, opts, cursor)
    if (g !== gen.current) return
    setItems((old) => {
      const ids = new Set(old.map((v) => v.id))
      return [...old, ...r.videos.filter((v) => !ids.has(v.id))]
    })
    setCursor(r.cursor)
    setDone(!r.cursor)
  }
  const apply = (o: SearchOpts) => {
    setOpts(o)
    localStorage.setItem(KEY, JSON.stringify(o))
  }
  const split = splitShorts(items)
  const sz = useZone('search')
  const loading = !error && !done && items.length === 0

  return (
    <div className="page">
      <div className="chips">
        {sz.keys.map((k) => (
          <Fragment key={k}>
            {k === 'filters' ? (
        <FilterButton value={opts} base={DEFAULT_OPTS} onClick={() => setSheet(true)} />
            ) : k === 'kind' ? (
              <>
        {(
          [
            ['videos', 'Vidéos'],
            ['shorts', 'Shorts'],
            ['all', 'Tout'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={`chip ${opts.kind === k ? 'on' : ''}`} onClick={() => apply({ ...opts, kind: k })}>
            {l}
          </button>
        ))}
              </>
            ) : k === 'popular' ? (
        <button className={`chip ${opts.sort === 'popularity' ? 'on' : ''}`} onClick={() => apply({ ...opts, sort: opts.sort === 'popularity' ? 'relevance' : 'popularity' })}>
          Populaires
        </button>
            ) : (
        <button className={`chip ${opts.sort === 'recent' ? 'on' : ''}`} onClick={() => apply({ ...opts, sort: opts.sort === 'recent' ? 'relevance' : 'recent' })}>
          Récentes
        </button>
            )}
          </Fragment>
        ))}
      </div>
      <FiltersSheet open={sheet} onClose={() => setSheet(false)} value={opts} onChange={apply} base={DEFAULT_OPTS} />
      {error ? (
        <ErrorBox error={error} />
      ) : loading ? (
        <Skeletons />
      ) : (
        <>
          {split.shorts.length > 0 && (
            <div className="shorts-grid search-shorts">
              {(opts.kind === 'all' ? split.shorts.slice(0, 8) : split.shorts).map((v) => (
                <ShortCard key={v.id} video={v} list={split.shorts} />
              ))}
            </div>
          )}
          {split.videos.length > 0 && (
            <VideoGrid>
              {split.videos.map((v) => (
                <VideoCard key={v.id} video={v} />
              ))}
            </VideoGrid>
          )}
          {done && items.length === 0 && <p className="muted">Aucun résultat avec ces filtres.</p>}
          {done && items.length > 0 && <p className="muted end-note">Fin des résultats.</p>}
          <Infinite hasMore={!done} onMore={more} />
        </>
      )}
    </div>
  )
}
