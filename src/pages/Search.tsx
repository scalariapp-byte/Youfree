import { getRecent } from '../components/Layout'
import { useZone } from '../lib/layout'
import { Fragment, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { isNative } from '../lib/nativeFetch'
import { isNet, NETS } from '../lib/social'
import { VideoCard, VideoGrid, Skeletons, ShortCard } from '../components/VideoCard'
import { ErrorBox } from '../components/ErrorBox'
import { Infinite } from '../components/Infinite'
import { FilterIcon, FiltersSheet } from '../components/SearchFilters'
import { searchPlus, splitShorts, type SearchCursor, type Video } from '../lib/youtube'
import { cachedSearch, shortsOf } from '../lib/searchCache'
import { parseQuery } from '../lib/relevance'
import { Icon } from '../components/Icon'
import { ShowGrid, ShowPage } from '../components/Shows'
import { DEFAULT_OPTS, type SearchOpts } from '../lib/searchPlus'
import { AIRED, airedKinds, isAiredKey } from '../lib/aired'
import { getSettings } from '../lib/storage'
import { genresOf, genreText } from '../lib/genres'
import { EPISODES } from '../lib/episodes'
import { sortVideos, VOICES } from '../lib/shows'

/** Tri dans une catégorie. */
const TRI = [
  ['recent', 'Récents'],
  ['popularity', 'Populaires'],
  ['az', 'A à Z'],
] as const
/** Un tri n'a de sens que sur une liste bien remplie : ces pages sont chargées d'office. */
const TRI_PAGES = 8

const find = () => void window.dispatchEvent(new Event('youfree:find'))
const KEY = 'youfree:searchOpts'
const saved = (): SearchOpts => {
  try {
    return { ...DEFAULT_OPTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return DEFAULT_OPTS
  }
}

type Page = { videos: Video[]; cursor?: SearchCursor }

/** Résultats déjà chargés : « retour » depuis une vidéo rend la même liste, aussi longue qu'avant. */
const kept = new Map<string, { at: number; items: Video[]; done: boolean; cur?: SearchCursor }>()
const recall = (k: string) => {
  const h = kept.get(k)
  return h && Date.now() - h.at < 30 * 60_000 ? h : undefined
}

/** Une liste de résultats sans fin : 1re page en cache, la page suivante est chargée d'avance. */
function useStream(q: string, opts: SearchOpts | null) {
  const key = JSON.stringify(opts)
  const id = `${q}|${key}`
  const [items, setItems] = useState<Video[]>(() => recall(id)?.items ?? [])
  const [done, setDone] = useState(() => !!recall(id)?.done)
  const [error, setError] = useState<Error | null>(null)
  const gen = useRef(0)
  const ahead = useRef<Promise<Page> | null>(null)
  const cur = useRef<SearchCursor | undefined>(undefined)
  const keep = (list: Video[]) => {
    kept.delete(id)
    kept.set(id, { at: Date.now(), items: list, done: !cur.current, cur: cur.current })
    if (kept.size > 8) kept.delete(kept.keys().next().value!)
  }
  const prefetch = (g: number) => {
    const c = cur.current
    ahead.current = c && opts ? searchPlus(q, opts, c) : null
    ahead.current?.catch(() => g === gen.current && (ahead.current = null))
  }
  useEffect(() => {
    const g = ++gen.current
    const back = recall(id)
    if (back) {
      setItems(back.items)
      setDone(back.done)
      setError(null)
      cur.current = back.cur
      return prefetch(g)
    }
    setItems([])
    setDone(false)
    setError(null)
    ahead.current = null
    cur.current = undefined
    if (!opts || (!q && !opts.aired)) return setDone(true)
    cachedSearch(q, opts).then(
      (r) => {
        if (g !== gen.current) return
        const list = [...new Map(r.videos.map((v) => [v.id, v])).values()]
        cur.current = r.cursor
        setItems(list)
        if (list.length) keep(list)
        setDone(!r.cursor)
        prefetch(g)
      },
      (e) => g === gen.current && setError(e),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, key])
  const latest = useRef(items)
  latest.current = items
  /** Une seule page à la fois : deux demandes en même temps attendent la même. Rend « il en reste ». */
  const running = useRef<{ g: number; p: Promise<boolean> } | null>(null)
  const more = () => {
    const g = gen.current
    if (running.current?.g === g) return running.current.p
    const p = next().finally(() => running.current?.p === p && (running.current = null))
    running.current = { g, p }
    return p
  }
  const next = async () => {
    const g = gen.current
    if (!cur.current || !opts) return false
    const p = ahead.current ?? searchPlus(q, opts, cur.current)
    // Page consommée (ou en échec) : « Réessayer » relance une vraie requête.
    ahead.current = null
    const r = await p
    if (g !== gen.current) return false
    cur.current = r.cursor
    const list = [...new Map([...latest.current, ...r.videos].map((v) => [v.id, v])).values()]
    setItems(list)
    if (list.length) keep(list)
    setDone(!r.cursor)
    prefetch(g)
    return !!r.cursor
  }
  return { items, done, error, more }
}

/** Rangée de Shorts qui se remplit sans fin quand on la fait défiler vers la droite. */
function ShortsShelf({ list, done, more }: { list: Video[]; done: boolean; more: () => Promise<unknown> }) {
  const busy = useRef(false)
  const pull = () => {
    if (busy.current || done) return
    busy.current = true
    more()
      .catch(() => {})
      .finally(() => (busy.current = false))
  }
  // Peu de Shorts au départ : on remplit tout de suite au moins deux écrans.
  useEffect(() => {
    if (!done && list.length > 0 && list.length < 20) pull()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length, done])
  if (list.length === 0) return null
  return (
    <section className="shorts-shelf">
      <h3>
        <Icon name="shorts" size={18} /> Shorts <small>{list.length}{done ? '' : '+'}</small>
      </h3>
      <div
        className="shorts-row"
        onScroll={(e) => {
          const el = e.currentTarget
          if (el.scrollLeft + el.clientWidth > el.scrollWidth - el.clientWidth * 1.5) pull()
        }}
      >
        {list.map((v) => (
          <ShortCard key={v.id} video={v} list={list} />
        ))}
        {!done && <div className="shorts-row-more" aria-hidden />}
      </div>
    </section>
  )
}

/** Place de la première vidéo qui ne contient pas toute la recherche (après au moins une exacte). */
const nearFrom = (l: Video[]) => {
  const i = l.findIndex((v) => !v.exact)
  return i > 0 ? i : -1
}
const Near = ({ q }: { q: string }) => (
  <h3 className="near-head">
    Proches de « {q} »
  </h3>
)

/** Choix en cours (touche pour l'enlever), ou raccourci vers les filtres. */
const Pick = ({ label, on, act }: { label: string; on: boolean; act: () => void }) => (
  <button className={`chip pick ${on ? 'on' : ''}`} onClick={act} aria-label={on ? `Enlever ${label}` : label}>
    {label}
    <Icon name={on ? 'close' : 'down'} size={14} />
  </button>
)

export function Search() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  // La catégorie est dans l'adresse : elle revient avec « retour », et ne reste pas pour la recherche suivante.
  const cat = params.get('cat')
  const aired = isAiredKey(cat ?? undefined) ? (cat as SearchOpts['aired']) : ''
  const genres = genresOf(aired)
  const genre = genres.some(([k]) => k === params.get('genre')) ? params.get('genre')! : ''
  const tri = TRI.find(([k]) => k === params.get('tri'))?.[0] ?? 'relevance'
  // Séries et animés : une carte par série, ses épisodes au toucher.
  const grouped = aired === 'serie_yt' || aired === 'anime_yt'
  const ver = grouped ? (VOICES.find(([k]) => k === params.get('ver'))?.[0] ?? '') : ''
  const eps = grouped ? (EPISODES.find(([k]) => k === params.get('eps'))?.[0] ?? '') : ''
  const [counting, setCounting] = useState(false)
  const [base, setBase] = useState<SearchOpts>(saved)
  const opts: SearchOpts = aired ? { ...base, aired, genre, voice: ver, episodes: eps, sort: tri, kind: 'videos', duration: 'all' } : { ...base, aired: '', genre: '', voice: '', episodes: '' }
  const setCat = (k: SearchOpts['aired'], g = '', t: SearchOpts['sort'] = tri, w: SearchOpts['voice'] = ver, e: SearchOpts['episodes'] = eps) => setParams({ ...(q && { q }), ...(k && { cat: k }), ...(g && { genre: g }), ...(k && t !== 'relevance' && { tri: t }), ...((k === 'serie_yt' || k === 'anime_yt') && w && { ver: w }), ...((k === 'serie_yt' || k === 'anime_yt') && e && { eps: e }) }, { replace: true })
  const [sheet, setSheet] = useState(false)
  const show = grouped ? (params.get('show') ?? '') : ''
  // Le nombre d'épisodes se vérifie à l'écran : la même liste sert, sans nouvelle recherche.
  const main = useStream(q, { ...opts, episodes: '' })
  // « Tout » : recherche de Shorts en parallèle. « Vidéos » : aucun Short.
  const shortsOpts = opts.kind !== 'all' ? null : shortsOf(opts)
  const shorts = useStream(q, shortsOpts)
  const { items, done, error, more } = main
  const apply = (o: SearchOpts) => {
    // Dans une catégorie, « Vidéos » et la durée sont imposés : le choix habituel est gardé.
    const next: SearchOpts = { ...o, aired: '', genre: '', voice: '', episodes: '', ...(aired && o.kind === 'videos' && { kind: base.kind }), ...(aired && o.duration === 'all' && { duration: base.duration }), ...((aired || o.aired) && { sort: base.sort }) }
    setBase(next)
    if (o.aired !== aired || (aired && (o.kind !== 'videos' || o.sort !== tri || o.genre !== genre || o.voice !== ver || o.episodes !== eps))) setCat(o.kind === 'videos' ? o.aired : '', o.genre, o.sort, o.voice, o.episodes)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      /* stockage plein */
    }
  }
  const split = splitShorts(items)
  const strict = parseQuery(q).strict && !opts.exact
  const shelf = (() => {
    if (opts.kind === 'videos') return []
    const ids = new Set<string>()
    return [...split.shorts, ...shorts.items].filter((v) => !ids.has(v.id) && (ids.add(v.id), true))
  })()
  const sz = useZone('search')
  const nets = useZone('nets').keys.filter(isNet)
  const nav = useNavigate()
  const loading = !error && !done && items.length === 0 && shelf.length === 0

  const [filling, setFilling] = useState(false)
  const fill = useRef(more)
  fill.current = more
  const latestCount = useRef(0)
  latestCount.current = items.length
  const started = items.length > 0 || done
  const fillKey = JSON.stringify([q, opts])
  useEffect(() => {
    if (!aired || tri === 'relevance' || !started || done || show) return setFilling(false)
    let alive = true
    setFilling(true)
    ;(async () => {
      for (let i = 0; i < TRI_PAGES && alive && latestCount.current < 300; i++) if (!(await fill.current())) break
    })()
      .catch(() => {})
      .finally(() => alive && setFilling(false))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fillKey, started, !!show])

  if (show && aired) return <ShowPage key={`${aired}:${show}`} kind={aired} name={show} />
  return (
    <div className="page results">
      <h1 className="page-title">{q ? <>Résultats pour <em>« {q} »</em></> : (AIRED.find(([k]) => k === aired)?.[1] ?? 'Recherche')}</h1>
      <div className="filter-bar">
        <FilterIcon value={opts} base={DEFAULT_OPTS} onClick={() => setSheet(true)} />
        <div className="chips" aria-label="Raccourcis">
        {aired ? (
          <>
            <Pick label={AIRED.find(([k]) => k === aired)![1]} on act={() => (setCat(''), !q && find())} />
            {genres.length > 0 && <Pick label={genres.find(([k]) => k === genre)?.[1] ?? 'Thème'} on={!!genre} act={() => (genre ? setCat(aired) : setSheet(true))} />}
            {grouped && <Pick label={VOICES.find(([k]) => k === ver)?.[1] ?? 'Version'} on={!!ver} act={() => (ver ? setCat(aired, genre, tri, '') : setSheet(true))} />}
            {grouped && <Pick label={eps ? `${EPISODES.find(([k]) => k === eps)![1]} épisodes` : 'Épisodes'} on={!!eps} act={() => (eps ? setCat(aired, genre, tri, ver, '') : setSheet(true))} />}
            <Pick label={TRI.find(([k]) => k === tri)?.[1] ?? 'Trier'} on={tri !== 'relevance'} act={() => (tri !== 'relevance' ? setCat(aired, genre, 'relevance') : setSheet(true))} />
          </>
        ) : (
          !q &&
          airedKinds(getSettings().lang).map(([k, l]) => (
            <button key={k} className="chip" onClick={() => setCat(k)}>
              {l}
            </button>
          ))
        )}
        {!aired && !!q && sz.keys.map((k) => (
          <Fragment key={k}>
            {k === 'kind' ? (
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
            ) : k === 'exact' ? (
        <button className={`chip ${opts.exact ? 'on' : ''}`} onClick={() => apply({ ...opts, exact: !opts.exact })}>
          Exact
        </button>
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
      </div>
      {q && isNative() && nets.length > 0 && (
        <div className="chips" aria-label="Chercher ailleurs">
          {nets.map((n) => (
            <button key={n} className="chip" onClick={() => nav(`/social/${n}?q=${encodeURIComponent(q)}`)}>
              Sur {NETS[n].name}
            </button>
          ))}
        </div>
      )}
      <FiltersSheet open={sheet} onClose={() => setSheet(false)} value={opts} onChange={apply} base={DEFAULT_OPTS} />
      {error ? (
        <ErrorBox error={error} />
      ) : loading ? (
        <Skeletons />
      ) : (
        <>
          {opts.kind === 'shorts' ? (
            split.shorts.length > 0 && (
              <div className="shorts-grid search-shorts">
                {split.shorts.map((v, i) => (
                  <Fragment key={v.id}>
                    {strict && nearFrom(split.shorts) === i && <Near q={q} />}
                    <ShortCard video={v} list={split.shorts} />
                  </Fragment>
                ))}
              </div>
            )
          ) : (
            <ShortsShelf list={shelf} done={shorts.done} more={shorts.more} />
          )}
          {filling && <p className="muted" role="status">Je complète la liste pour bien la trier…</p>}
          {grouped && split.videos.length > 0 && <ShowGrid videos={split.videos} kind={aired} order={tri} episodes={eps} onCounting={setCounting} open={(name) => setParams({ ...(q && { q }), cat: aired, ...(genre && { genre }), ...(tri !== 'relevance' && { tri }), ...(ver && { ver }), ...(eps && { eps }), show: name })} />}
          {!grouped && split.videos.length > 0 && (
            <VideoGrid>
              {(aired ? sortVideos(split.videos, tri) : split.videos).map((v, i) => (
                <Fragment key={v.id}>
                  {strict && !aired && nearFrom(split.videos) === i && <Near q={q} />}
                  <VideoCard video={v} note={aired ? genreText(aired, [v]) : undefined} film={aired === 'film_yt'} />
                </Fragment>
              ))}
            </VideoGrid>
          )}
          {!q && !aired && (
            <div className="search-start">
              <button className="btn big" onClick={find}>
                <Icon name="search" size={18} /> Rechercher une vidéo
              </button>
              {getRecent().map((r) => (
                <button key={r} className="recent" onClick={() => setParams({ q: r })}>
                  <Icon name="history" size={18} /> <span>{r}</span>
                </button>
              ))}
            </div>
          )}
          {(!!q || !!aired) && done && items.length === 0 && shelf.length === 0 && (
            <p className="muted">
              {!q ? 'Rien à montrer pour le moment avec ces filtres.' : aired ? `« ${AIRED.find(([k]) => k === aired)?.[1]} » : rien trouvé pour « ${q} » sur les chaînes retenues.` : 'Aucun résultat avec ces filtres.'}{' '}
              {opts.exact && (
                <button className="link" onClick={() => apply({ ...opts, exact: false })}>
                  Voir aussi les vidéos proches
                </button>
              )}
            </p>
          )}
          {done && items.length > 0 && <p className="muted end-note">Fin des résultats.</p>}
          <Infinite key={JSON.stringify([q, opts])} hasMore={!done && !counting} onMore={more} />
        </>
      )}
    </div>
  )
}
