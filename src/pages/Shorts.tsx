import { ShortThumbnail } from '../components/ShortThumbnail'
// Lecteur Shorts vertical : on fait défiler d'un Short à l'autre, seul le Short
// visible charge un lecteur (économie de données et de batterie).
import { useZone } from '../lib/layout'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ErrorBox } from '../components/ErrorBox'
import { Icon } from '../components/Icon'
import { decode, compact, ago } from '../lib/format'
import { CommentsSection } from '../components/Comments'
import { CommentBox } from '../components/GoogleAccount'
import { checkAI, useAIVersion } from '../lib/aiLabels'
import { getSettings, recordShort, toggleLike, useLiked, useBlocked, useSettings } from '../lib/storage'
import { applyFilters, getComments, getShorts, getVideos, searchPlus, type SearchCursor, type Video, wantedInterests } from '../lib/youtube'
import { SHORTS_OPTS, type SearchOpts } from '../lib/searchPlus'
import { FilterButton, FiltersSheet } from '../components/SearchFilters'
import { Infinite } from '../components/Infinite'
import { useAsync } from '../lib/useAsync'
import { onlyLang } from '../lib/i18n'
import { isSlow } from '../lib/net'
import { Sheet } from '../components/Sheet'
import { TeleButton } from '../components/TeleSheet'
import { VideoMenu } from '../components/VideoActions'
import { setImmersive } from '../lib/device'
import { tapDiagOn, tapEntries } from '../lib/tapdiag'
import { MusicFinder } from '../components/MusicFinder'
import { toStored, Tr } from '../components/VideoCard'
import { Player } from '../components/Player'
import { keepShorts, readyShorts, shortsStock } from '../lib/shortsStock'
import { canUseLocal } from '../lib/nativeFetch'

function ShortSlide({ v, active, near }: { v: Video; active: boolean; near: boolean }) {
  const nav = useNavigate()
  const liked = useLiked().some((x) => x.id === v.id)
  // Mon J'aime s'ajoute au nombre lu (ou s'en retire), sauf s'il y était déjà compté.
  const likes = v.likes ? Math.max(0, v.likes + Number(liked) - Number(v.liked ?? false)) : 0
  const { shortsSide } = useSettings()
  const zone = useZone('shorts')
  const card = useZone('card')
  const [sheet, setSheet] = useState<'' | 'info' | 'comments' | 'menu' | 'music'>('')
  const need = sheet === 'info' || sheet === 'comments'
  const info = useAsync(() => (need ? Promise.all([getVideos([v.id]).then((r) => r[0]), getComments(v.id)]) : Promise.resolve(undefined)), [need, v.id])
  const st = toStored(v)
  return (
    <div className="short-slide" data-id={v.id}>
      <div className="short-frame">
        {active || near ? (
          <Player id={v.id} loop bare paused={!active} />
        ) : (
          <ShortThumbnail id={v.id} thumbnail={v.thumbnail} />
        )}
      </div>
      <div className={`short-overlay ${shortsSide === 'left' ? 'left' : ''}`}>
        <div className="short-text">
          {v.channelTitle && v.channelId && (
            <Link to={`/channel/${v.channelId}`} className="short-channel">
              @{v.channelTitle}
            </Link>
          )}
          <p onClick={() => setSheet('info')}>
            <Tr text={decode(v.title)} />
          </p>
        </div>
        <div className="short-actions">
          {zone.keys.map((k) =>
            k === 'like' ? (
              <button key={k} className={liked ? 'on' : ''} onClick={() => toggleLike(st)} aria-label="J’aime">
                <Icon name="like" size={24} fill={liked} />
                <span>{likes ? compact(likes) : liked ? 'Aimé' : 'J’aime'}</span>
              </button>
            ) : k === 'desc' ? (
              <button key={k} onClick={() => setSheet('info')} aria-label="Description">
                <Icon name="menu" size={24} />
                <span>Infos</span>
              </button>
            ) : k === 'comments' ? (
              <button key={k} onClick={() => setSheet('comments')} aria-label="Commentaires">
                <Icon name="comment" size={24} />
                <span>Avis</span>
              </button>
            ) : (
              <button key={k} onClick={() => setSheet('menu')} aria-label="Plus">
                <Icon name="dots" size={24} />
                <span>Plus</span>
              </button>
            ),
          )}
        </div>
      </div>
      <Sheet open={sheet === 'comments'} onClose={() => setSheet('')} title="Commentaires">
        <div className="info-sheet">
          <CommentBox videoId={v.id} />
          <CommentsSection videoId={v.id} />
        </div>
      </Sheet>
      <Sheet open={sheet === 'info'} onClose={() => setSheet('')} title="Description">
        {!info.data ? (
          <span className="spinner" />
        ) : (
          <div className="info-sheet">
            <h4 className="info-title">{decode(info.data[0]?.title || v.title)}</h4>
            <div className="info-stats">
              {card.has('views') && (
                <span>
                  <strong>{compact(info.data[0]?.views || v.views)}</strong> vues
                </span>
              )}
              {!!info.data[0]?.likes && (
                <span>
                  <strong>{compact(info.data[0].likes)}</strong> j’aime
                </span>
              )}
              {card.has('date') && info.data[0]?.publishedAt && <span>{ago(info.data[0].publishedAt)}</span>}
              {(info.data[0]?.channelTitle || v.channelTitle) && <span>@{info.data[0]?.channelTitle || v.channelTitle}</span>}
            </div>
            <PlayQuality id={v.id} />
            {info.data[0]?.description && (
              <p className="desc-text">
                <Tr text={info.data[0].description} />
              </p>
            )}
            {!info.data[0]?.description && <p className="muted">Pas de description.</p>}
            <TagChips text={`${info.data[0]?.title || v.title} ${info.data[0]?.description ?? ''}`} onPick={(t) => (setSheet(''), nav(`/shorts?q=${encodeURIComponent(t)}`))} />
            <button className="btn ghost" onClick={() => setSheet('comments')}>
              <Icon name="comment" size={18} /> Voir les commentaires ({info.data[1].length})
            </button>
          </div>
        )}
      </Sheet>
      <VideoMenu video={st} open={sheet === 'menu'} onClose={() => setSheet('')} short />
      <MusicFinder video={{ id: v.id, title: decode(v.title), channelTitle: v.channelTitle }} isShort open={sheet === 'music'} onClose={() => setSheet('')} />
    </div>
  )
}

/** Qualité réellement lue (pour comprendre une image floue : vidéo d'origine, réseau ou lecteur YouTube). */
function PlayQuality({ id }: { id: string }) {
  const [txt, setTxt] = useState('')
  useEffect(() => {
    const read = () => {
      const slide = document.querySelector(`.short-slide[data-id="${id}"]`)
      const el = slide?.querySelector('video')
      if (el?.videoHeight) {
        const h = Math.min(el.videoWidth, el.videoHeight)
        setTxt(`Lecture : ${h}p · ${el.dataset.source || 'direct'}${h < 480 ? ' — basse qualité (réseau lent ou vidéo envoyée en basse définition)' : ''}`)
      } else if (slide?.querySelector('iframe')) setTxt('Lecture : lecteur YouTube (qualité choisie par YouTube)')
    }
    read()
    const t = setInterval(read, 2000)
    return () => clearInterval(t)
  }, [id])
  return txt ? <p className="muted small-hint play-q">{txt}</p> : null
}

const SEEN = 'youfree:seenShorts'
const seenShorts = () => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(SEEN) || '[]'))
  } catch {
    return new Set<string>()
  }
}
const markSeen = (id: string) => {
  const l = [...seenShorts()].filter((x) => x !== id)
  l.push(id)
  try {
    localStorage.setItem(SEEN, JSON.stringify(l.slice(-600)))
  } catch {
    /* ignore */
  }
}

/** Hashtags d'une vidéo, cliquables. */
function TagChips({ text, onPick }: { text: string; onPick: (t: string) => void }) {
  const tags = [...new Set(text.match(/#[\p{L}\p{N}_]+/gu) ?? [])].filter((t) => !/^#shorts?$/i.test(t)).slice(0, 12)
  if (!tags.length) return null
  return (
    <div className="tag-chips">
      {tags.map((t) => (
        <button key={t} className="chip" onClick={() => onPick(t)}>
          {t}
        </button>
      ))}
    </div>
  )
}

/** Pendant le test de la pause : les derniers événements, en direct, en haut de l'écran. */
function TapDiagPanel() {
  const nav = useNavigate()
  const [, force] = useState(0)
  useEffect(() => {
    const f = () => force((n) => n + 1)
    window.addEventListener('youfree:tapdiag', f)
    return () => window.removeEventListener('youfree:tapdiag', f)
  }, [])
  if (!tapDiagOn()) return null
  return (
    <div className="tapdiag-panel">
      <div className="tapdiag-head">
        <b>Test de la pause</b> · touche la vidéo 3-4 fois
        <button onClick={() => nav('/diagnostic')}>Voir le résultat</button>
      </div>
      {tapEntries()
        .slice(-7)
        .map((l, i) => (
          <div key={i}>{l}</div>
        ))}
    </div>
  )
}

/** Shorts en plein écran : barres système, barre du haut et onglets cachés ; on fait toujours défiler. */
function shortsFullscreen(on: boolean) {
  document.documentElement.classList.toggle('shorts-fs', on)
  if (on) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {})
  else if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  setImmersive(on)
}

export function Shorts() {
  const card = useZone('card')
  const [params] = useSearchParams()
  const { state } = useLocation() as { state?: { list?: Video[] } }
  const startId = params.get('v')
  const cat: string | undefined = undefined
  const [q, setQ] = useState(() => params.get('q') ?? '')
  const [grid, setGrid] = useState(() => !!params.get('q'))
  // Lien « #hashtag » touché ailleurs dans l'appli : nouvelle recherche de Shorts.
  // Plein écran : suit la classe posée sur <html> (bouton, geste retour).
  const [fs, setFs] = useState(false)
  useEffect(() => {
    const mo = new MutationObserver(() => setFs(document.documentElement.classList.contains('shorts-fs')))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  }, [])
  // Sortie du plein écran (geste retour) ou départ de la page : tout réapparaît.
  useEffect(() => {
    const f = () => !document.fullscreenElement && document.documentElement.classList.contains('shorts-fs') && shortsFullscreen(false)
    document.addEventListener('fullscreenchange', f)
    return () => {
      document.removeEventListener('fullscreenchange', f)
      if (document.documentElement.classList.contains('shorts-fs')) shortsFullscreen(false)
    }
  }, [])
  const pq = params.get('q')
  useEffect(() => {
    if (pq) (setQ(pq), setGrid(true))
  }, [pq])
  const [sopts, setSopts] = useState<SearchOpts>(() => {
    try {
      return { ...SHORTS_OPTS, ...JSON.parse(localStorage.getItem('youfree:shortsOpts') || '{}'), kind: 'shorts' }
    } catch {
      return SHORTS_OPTS
    }
  })
  const [fsheet, setFsheet] = useState(false)
  const scursor = useRef<SearchCursor | undefined>(undefined)
  const blocked = useBlocked()
  const { interests: chosen, lang } = useSettings()
  useAIVersion()
  const interests = wantedInterests(chosen)
  // Sans recherche : Shorts tirés de tes centres d'intérêt (4 thèmes au hasard, puis 2 nouveaux à chaque page).
  const load = async (token?: string, early?: (l: Video[]) => void) => {
    if (q) {
      // Recherche : uniquement des Shorts, filtres appliqués, résultats sans fin.
      const generation = gen.current
      const r = await searchPlus(q, sopts, token ? scursor.current : undefined)
      if (generation === gen.current) scursor.current = r.cursor
      return { videos: r.videos, next: r.cursor ? 'more' : undefined }
    }
    if (!interests.length) return getShorts(cat, token)
    // Plusieurs thèmes différents à chaque chargement (pas deux fois le même).
    const pool = [...interests].sort(() => Math.random() - 0.5)
    const keys = pool.slice(0, token ? 2 : 4)
    let failure: unknown
    const lists = await Promise.all(keys.map((k) => getShorts(k).then((r) => (early?.(r.videos), r.videos), (e) => ((failure = e), [] as Video[]))))
    if (failure && !lists.some((l) => l.length)) throw failure
    const out: Video[] = []
    for (let i = 0; i < 20; i++) for (const l of lists) if (l[i]) out.push(l[i])
    // Ordre mélangé et Shorts déjà vus écartés : un fil neuf à chaque visite.
    const seen = seenShorts()
    const fresh = out.filter((v) => !seen.has(v.id))
    const list = (fresh.length >= 4 ? fresh : out).sort(() => Math.random() - 0.5)
    return { videos: onlyLang(list, lang), next: 'more' }
  }
  const [items, setItems] = useState<Video[]>([])
  const itemsRef = useRef(items)
  itemsRef.current = items
  const [next, setNext] = useState<string | undefined>()
  const [error, setError] = useState<Error | null>(null)
  const [active, setActive] = useState<string | null>(startId)
  const loading = useRef(false)
  const [busy, setBusy] = useState(true)
  /** Change à chaque nouvelle recherche : une page demandée avant est ignorée. */
  const gen = useRef(0)
  const feed = useRef<HTMLDivElement>(null)

  // Chargement initial : la liste transmise (étagère), sinon le Short demandé, puis un fil de Shorts.
  useEffect(() => {
    let alive = true
    gen.current++
    loading.current = false
    setError(null)
    setBusy(true)
    scursor.current = undefined
    setItems([])
    setNext(undefined)
    setActive(null)
    ;(async () => {
      let first: Video[] = []
      try {
        if (state?.list?.length && startId && !cat && !q) {
          const i = state.list.findIndex((x) => x.id === startId)
          first = i >= 0 ? [...state.list.slice(i), ...state.list.slice(0, i)] : state.list
        } else if (startId && !cat && !q) {
          first = await getVideos([startId]).catch(() => [])
          if (!first.length) first = [{ id: startId, title: '', description: '', channelId: '', channelTitle: '', publishedAt: '', thumbnail: `https://i.ytimg.com/vi/${startId}/hqdefault.jpg`, durationSec: 0, views: 0, likes: 0, categoryId: '', live: false, isShort: true }]
        }
        if (!alive) return
        // Rien n'attend la fin du chargement : le Short demandé, la réserve, ou le premier thème qui répond.
        const begin = (l: Video[]) => {
          if (!alive || first.length || !l.length) return
          first = l
          setItems(l)
          setActive(l[0].id)
          setBusy(false)
        }
        if (first.length) {
          const l = first
          first = []
          begin(l)
        } else if (!q) begin(shortsStock())
        const old = seenShorts()
        const r = await load(undefined, (l) => begin(onlyLang(applyFilters(l).filter((v) => !old.has(v.id)), lang)))
        if (!alive) return
        const seen = new Set(first.map((x) => x.id))
        const list = [...first, ...r.videos.filter((x) => !seen.has(x.id))]
        setItems([...new Map(list.map((v) => [v.id, v])).values()])
        setNext(r.next)
        // On a peut-être déjà fait défiler : la position ne bouge pas.
        if (!first.length) {
          setActive(list[0]?.id ?? null)
          feed.current?.scrollTo({ top: 0 })
        }
      } catch (e) {
        // Le Short demandé est là : il se lit, même si la suite n'a pas pu être chargée.
        if (alive && first.length) setNext('more')
        else if (alive) setError(e as Error)
      } finally {
        if (alive) setBusy(false)
      }
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, q, interests.join('.'), sopts, startId])

  const loadMore = useCallback(async () => {
    if (!next || loading.current) return
    loading.current = true
    const g = gen.current
    try {
      // Rien de neuf : 3 essais au plus, puis on arrête la pagination (les demandes s'enchaînaient sans fin).
      let token: string | undefined = next
      for (let n = 0; n < 3 && token; n++) {
        const r: { videos: Video[]; next?: string } = await load(token)
        if (g !== gen.current) return
        token = r.next
        const ids = new Set(itemsRef.current.map((x) => x.id))
        const fresh = r.videos.filter((x) => !ids.has(x.id) && ids.add(x.id))
        if (!fresh.length) {
          if (n === 2) token = undefined // Éviter une boucle de requêtes sans nouveau résultat.
          continue
        }
        setItems((old) => [...old, ...fresh.filter((x) => !old.some((y) => y.id === x.id))])
        break
      }
      setNext(token)
    } finally {
      if (g === gen.current) loading.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next, cat, q, sopts, interests.join('.')])

  // Le Short visible à plus de 60 % devient actif.
  useEffect(() => {
    const root = feed.current
    if (grid || !root) return
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.intersectionRatio >= 0.6 && setActive((e.target as HTMLElement).dataset.id ?? null)),
      { root, threshold: 0.6 },
    )
    root.querySelectorAll('.short-slide').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [items, blocked, grid])

  useEffect(() => {
    if (grid || busy || error) return
    if (active) markSeen(active)
    // Historique des Shorts (Bibliothèque) : enregistré après 2 s de visionnage.
    const cur = items.find((x) => x.id === active)
    const rec = cur && window.setTimeout(() => recordShort({ id: cur.id, title: cur.title, channelId: cur.channelId, channelTitle: cur.channelTitle, thumbnail: cur.thumbnail, views: cur.views }), 2000)
    const i = items.findIndex((x) => x.id === active)
    if (i >= items.length - 4) loadMore().catch(() => {}) // réessayé au Short suivant
    // Précharge les flux des trois Shorts suivants, ceux qui seront vraiment montrés : le défilement est instantané.
    const shown = applyFilters(items)
    const at = shown.findIndex((x) => x.id === active)
    if (canUseLocal() && !isSlow()) readyShorts(shown.slice(at + 1, at + 4))
    // Les suivants sont vérifiés avant d'arriver à l'écran : l'étiquette « IA » de YouTube n'est pas dans la liste.
    if (getSettings().hideAI) checkAI(shown.slice(at + 1, at + 9).map((v) => v.id))
    if (!q && !startId && at >= 0) keepShorts(shown.slice(at + 1))
    return () => clearTimeout(rec || undefined)
  }, [active, items, loadMore, grid, busy, error])

  return (
    <div className="shorts-page">
      <div className="shorts-top">
        <form className="shorts-search" onSubmit={(e) => {
            e.preventDefault()
            const v = (e.currentTarget.elements[0] as HTMLInputElement).value.trim()
            setQ(v)
            setGrid(!!v)
            ;(e.currentTarget.elements[0] as HTMLInputElement).blur()
          }}>
          <Icon name="search" size={18} />
          <input key={q} defaultValue={q} placeholder="Rechercher des Shorts" enterKeyHint="search" />
          {q && (
            <button type="button" onClick={() => (setQ(''), setGrid(false))} aria-label="Effacer">
              <Icon name="close" size={16} />
            </button>
          )}
        </form>
        {q && <FilterButton dark value={sopts} base={SHORTS_OPTS} onClick={() => setFsheet(true)} />}
        <TeleButton />
        <button className="icon-btn fs-btn" onClick={() => shortsFullscreen(!fs)} aria-label={fs ? 'Quitter le plein écran' : 'Plein écran'}>
          {fs ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /></svg>
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
          )}
        </button>
      </div>
      <TapDiagPanel />
      <FiltersSheet
        open={fsheet}
        onClose={() => setFsheet(false)}
        value={sopts}
        base={SHORTS_OPTS}
        onChange={(o) => {
          const v = { ...o, kind: 'shorts' as const }
          setSopts(v)
          setGrid(true)
          try {
            localStorage.setItem('youfree:shortsOpts', JSON.stringify(v))
          } catch {
            /* stockage plein */
          }
        }}
      />
      {error ? (
        <div className="page">
          <ErrorBox error={error} />
        </div>
      ) : (
        grid ? (
          <div className="shorts-results">
            {applyFilters(items).length === 0 && (busy || next ? <span className="spinner" /> : <p className="muted">Aucun Short trouvé pour cette recherche.</p>)}
            {applyFilters(items).map((v, i, list) => (
              <button
                key={v.id}
                className="short-card"
                onClick={() => {
                  setItems([...list.slice(i), ...list.slice(0, i)])
                  setActive(v.id)
                  setGrid(false)
                  feed.current?.scrollTo({ top: 0 })
                }}
              >
                <ShortThumbnail id={v.id} thumbnail={v.thumbnail} />
                <span className="short-info">
                  <span className="short-title">
                    <Tr text={decode(v.title)} />
                  </span>
                  {v.views > 0 && card.has('views') && <small>{compact(v.views)} {v.views === 1 ? "vue" : "vues"}</small>}
                </span>
              </button>
            ))}
            <div className="grid-infinite">
              <Infinite hasMore={!!next} onMore={loadMore} />
            </div>
          </div>
        ) : (
        <div className="shorts-feed" ref={feed}>
          {applyFilters(items).length === 0 && <div className="short-slide loading">{busy ? 'Chargement…' : 'Aucun Short avec tes filtres et tes centres d’intérêt.'}</div>}
          {applyFilters(items).map((v, i, list) => (
            <ShortSlide key={v.id} v={v} active={v.id === active} near={!isSlow() && list[i - 1]?.id === active} />
          ))}
        </div>
        )
      )}
    </div>
  )
}
