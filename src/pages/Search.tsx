import { useZone } from '../lib/layout'
import { Fragment, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { isNative } from '../lib/nativeFetch'
import { isNet, NETS } from '../lib/social'
import { VideoCard, VideoGrid, Skeletons, ShortCard } from '../components/VideoCard'
import { ErrorBox } from '../components/ErrorBox'
import { Infinite } from '../components/Infinite'
import { FilterButton, FiltersSheet } from '../components/SearchFilters'
import { searchPlus, splitShorts, type SearchCursor, type Video } from '../lib/youtube'
import { cachedSearch, shortsOf } from '../lib/searchCache'
import { parseQuery } from '../lib/relevance'
import { Icon } from '../components/Icon'
import { ShowGrid, ShowPage } from '../components/Shows'
import { DEFAULT_OPTS, type SearchOpts } from '../lib/searchPlus'
import { AIRED, airedKinds, isAiredKey } from '../lib/aired'
import { getSettings } from '../lib/storage'
import { genresOf } from '../lib/genres'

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
  const more = async () => {
    const g = gen.current
    if (!cur.current || !opts) return
    const p = ahead.current ?? searchPlus(q, opts, cur.current)
    // Page consommée (ou en échec) : « Réessayer » relance une vraie requête.
    ahead.current = null
    const r = await p
    if (g !== gen.current) return
    cur.current = r.cursor
    const list = [...new Map([...latest.current, ...r.videos].map((v) => [v.id, v])).values()]
    setItems(list)
    if (list.length) keep(list)
    setDone(!r.cursor)
    prefetch(g)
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

export function Search() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  // La catégorie est dans l'adresse : elle revient avec « retour », et ne reste pas pour la recherche suivante.
  const cat = params.get('cat')
  const aired = isAiredKey(cat ?? undefined) ? (cat as SearchOpts['aired']) : ''
  const genres = genresOf(aired)
  const genre = genres.some(([k]) => k === params.get('genre')) ? params.get('genre')! : ''
  const [base, setBase] = useState<SearchOpts>(saved)
  const opts: SearchOpts = aired ? { ...base, aired, genre, kind: 'videos', duration: 'all' } : { ...base, aired: '', genre: '' }
  const setCat = (k: SearchOpts['aired'], g = '') => setParams({ ...(q && { q }), ...(k && { cat: k }), ...(g && { genre: g }) }, { replace: true })
  const [sheet, setSheet] = useState(false)
  // Séries et animés : une carte par série, ses épisodes au toucher.
  const grouped = aired === 'serie_yt' || aired === 'anime_yt'
  const show = grouped ? (params.get('show') ?? '') : ''
  const main = useStream(q, opts)
  // « Tout » : recherche de Shorts en parallèle. « Vidéos » : aucun Short.
  const shortsOpts = opts.kind !== 'all' ? null : shortsOf(opts)
  const shorts = useStream(q, shortsOpts)
  const { items, done, error, more } = main
  const apply = (o: SearchOpts) => {
    // Dans une catégorie, « Vidéos » et la durée sont imposés : le choix habituel est gardé.
    const next: SearchOpts = { ...o, aired: '', genre: '', ...(aired && o.kind === 'videos' && { kind: base.kind }), ...(aired && o.duration === 'all' && { duration: base.duration }) }
    setBase(next)
    if (o.aired !== aired || (aired && o.kind !== 'videos')) setCat(o.kind === 'videos' ? o.aired : '')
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

  // Catégorie et thème choisis : ramenés au milieu de leur rangée (sans faire bouger la page).
  useEffect(() => {
    document.querySelectorAll<HTMLElement>('.cat-chips .chip.on').forEach((c) => {
      const row = c.parentElement!
      row.scrollLeft += c.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - c.offsetWidth) / 2
    })
  }, [aired, genre, show])
  if (show && aired) return <ShowPage key={`${aired}:${show}`} kind={aired} name={show} />
  return (
    <div className="page results">
      <h1 className="page-title">{q ? <>Résultats pour <em>« {q} »</em></> : (AIRED.find(([k]) => k === aired)?.[1] ?? 'Recherche')}</h1>
      <div className="chips cat-chips" aria-label="Catégorie">
        {airedKinds(getSettings().lang).map(([k, l]) => (
          <button key={k} aria-pressed={aired === k} className={`chip ${aired === k ? 'on' : ''}`} onClick={() => setCat(aired === k ? '' : k)}>
            {l}
          </button>
        ))}
      </div>
      {genres.length > 0 && (
        <div className="chips cat-chips genre-chips" aria-label="Thème">
          {[['', 'Tous les thèmes'] as const, ...genres].map(([k, l]) => (
            <button key={k} aria-pressed={genre === k} className={`chip ${genre === k ? 'on' : ''}`} onClick={() => setCat(aired, k)}>
              {l}
            </button>
          ))}
        </div>
      )}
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
          {grouped && split.videos.length > 0 && <ShowGrid videos={split.videos} kind={aired} open={(name) => setParams({ ...(q && { q }), cat: aired, ...(genre && { genre }), show: name })} />}
          {!grouped && split.videos.length > 0 && (
            <VideoGrid>
              {split.videos.map((v, i) => (
                <Fragment key={v.id}>
                  {strict && nearFrom(split.videos) === i && <Near q={q} />}
                  <VideoCard video={v} />
                </Fragment>
              ))}
            </VideoGrid>
          )}
          {done && items.length === 0 && shelf.length === 0 && (
            <p className="muted">
              {!q && !aired ? 'Choisis une catégorie, ou tape une recherche.' : !q ? 'Rien à montrer pour le moment avec ces filtres.' : aired ? `« ${AIRED.find(([k]) => k === aired)?.[1]} » : rien trouvé pour « ${q} » sur les chaînes retenues.` : 'Aucun résultat avec ces filtres.'}{' '}
              {opts.exact && (
                <button className="link" onClick={() => apply({ ...opts, exact: false })}>
                  Voir aussi les vidéos proches
                </button>
              )}
            </p>
          )}
          {done && items.length > 0 && <p className="muted end-note">Fin des résultats.</p>}
          <Infinite key={JSON.stringify([q, opts])} hasMore={!done} onMore={more} />
        </>
      )}
    </div>
  )
}
