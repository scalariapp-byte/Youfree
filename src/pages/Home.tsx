import { useEffect, useRef, useState } from 'react'
import { getStreams } from '../lib/stream'
import { canUseLocal } from '../lib/nativeFetch'
import { isSlow } from '../lib/net'
// Accueil : thèmes en haut, puis Reprendre, Shorts, Nouveautés des abonnements, Populaire.
// Pas d'algorithme opaque, pas de jeux.
import { Link, useLocation, useNavigationType } from 'react-router-dom'
import { Infinite } from '../components/Infinite'
import { ago } from '../lib/format'
import { VideoCard, VideoGrid, Skeletons, ShortsShelf } from '../components/VideoCard'
import { Empty, ErrorBox } from '../components/ErrorBox'
import { ScrollRow } from '../components/ScrollRow'
import { useAIVersion } from '../lib/aiLabels'
import { aboutTheme, inMyLang } from '../lib/topics'
import { expire, useAsync } from '../lib/useAsync'
import { useAllSubs } from '../lib/useSubs'
import { ContinueSeries } from '../components/Shows'
import { removeSeries, useHistory, useSeries, useSettings, useBlocked } from '../lib/storage'
import { applyFilters, getShorts, getSubscriptionFeed, getTrending, isAvailable, splitShorts, tasteOnly, wantedInterests } from '../lib/youtube'
import type { Video } from '../lib/youtube'
import { INTERESTS } from '../lib/interests'
import { Icon } from '../components/Icon'
import { Onboarding } from './Onboarding'

function ContinueWatching() {
  const history = useHistory()
  // Les épisodes des séries suivies ont leur propre rangée.
  const series = new Set(useSeries().map((s) => s.last.id))
  const items = history.filter((h) => !series.has(h.id) && h.position > 10 && (!h.durationSec || h.position < h.durationSec * 0.92)).slice(0, 10)
  if (!items.length) return null
  return (
    <section>
      <div className="section-head">
        <h2>Reprendre</h2>
        <Link to="/library">Historique</Link>
      </div>
      <div className="row">
        {items.map((h) => (
          <VideoCard key={h.id} video={h} progress={h.position} subtitle={`vu ${ago(h.watchedAt)}`} />
        ))}
      </div>
    </section>
  )
}

/** « Pour toi » : vidéos populaires de chaque centre d'intérêt, entremêlées. */
// Rotation quotidienne parmi les centres d'intérêt (5 par jour), pour varier sans tout charger.
// Tirage aléatoire à chaque ouverture de l'accueil : le contenu change à chaque visite.
let seed = Math.random()
const rnd = (i: number) => ((Math.sin(seed * 9973 + i * 7919) + 1) * 10000) % 1
/** Beaucoup de goûts : chacun son tour, ceux montrés il y a le plus longtemps d'abord. */
const TURNS = 'youfree:themeTurns'
function nextThemes(keys: string[], n: number) {
  let last: Record<string, number> = {}
  try {
    last = JSON.parse(localStorage.getItem(TURNS) || '{}') ?? {}
  } catch {
    /* repart de zéro */
  }
  const out = keys
    .map((k) => [k, last[k] ?? 0, Math.random()] as const)
    .sort((a, b) => a[1] - b[1] || a[2] - b[2])
    .slice(0, n)
    .map(([k]) => k)
  const now = Date.now()
  try {
    localStorage.setItem(TURNS, JSON.stringify({ ...last, ...Object.fromEntries(out.map((k) => [k, now])) }))
  } catch {
    /* stockage plein */
  }
  return out
}
/** Dernier accueil montré : « retour » depuis une vidéo le rend tel quel. */
let shownHome: { cat?: string; key: string; at: number; data: Awaited<ReturnType<typeof forYou>>; more: Video[]; used: string[]; next?: string; end?: boolean } | undefined
let usedThemes: string[] = []

function pickToday(interests: string[], n: number) {
  return interests
    .map((k, i) => [k, rnd(i)] as const)
    .sort((a, b) => a[1] - b[1])
    .slice(0, n)
    .map(([k]) => k)
}
// Vidéos déjà montrées en haut de l'accueil : elles passent après les autres, pour que chaque visite change vraiment.
const SEEN = 'youfree:homeSeen'
const readSeen = () => {
  try {
    return JSON.parse(localStorage.getItem(SEEN) || '[]') as string[]
  } catch {
    return []
  }
}
let before = new Set<string>()
/** Nouveau tirage : autre ordre, et ce qui vient d'être vu recule. */
const redraw = () => {
  seed = Math.random()
  before = new Set(readSeen())
}
/** Mélange par paquets de `size` (les premières restent les plus proches du thème), jamais vues d'abord. */
const vary = (l: Video[], size: number) =>
  l
    .map((v, i) => ({ v, p: Math.floor(i / size), s: before.has(v.id) ? 1 : 0, r: rnd(i + 100) }))
    .sort((a, b) => a.p - b.p || a.s - b.s || a.r - b.r)
    .map((x) => x.v)
async function forYou(all: string[]): Promise<{ videos: Video[]; next?: string }> {
  const wanted = wantedInterests(all)
  if (!wanted.length) return getTrending()
  let failure: unknown
  const themes = nextThemes(wanted, wanted.length > 12 && !isSlow() ? 8 : 6)
  usedThemes = themes
  const lists = await Promise.all(themes.map((c) => getTrending(c).then((r) => r.videos, (e) => ((failure = e), [] as Video[]))))
  // Aucun thème n'a répondu (hors connexion) : on montre l'erreur au lieu de vignettes grises sans fin.
  if (failure && !lists.some((l) => l.length)) throw failure
  const out: Video[] = []
  // Le hors-sujet d'un thème ne sert que s'il n'y a presque rien d'autre.
  const near = lists.map((l, i) => {
    const on = l.filter(aboutTheme(themes[i]))
    return on.length >= 10 ? on : l
  })
  for (let i = 0; i < 30; i++) for (const l of near) if (l[i]) out.push(l[i])
  return { videos: out, next: undefined }
}

function PopularFallback({ videos }: { videos: Video[] }) {
  return (
    <section>
      <div className="section-head">
        <h2>Pour toi</h2>
      </div>
      <VideoGrid>
        {videos.map((v) => (
          <VideoCard key={v.id} video={v} />
        ))}
      </VideoGrid>
    </section>
  )
}

export function Home() {
  // Nouveau tirage à chaque arrivée sur l'accueil.
  const type = useNavigationType()
  const [back, setBack] = useState(() => type === 'POP' && !!shownHome && Date.now() - shownHome.at < 30 * 60_000)
  useState(() => back || redraw())
  useAIVersion()
  const settings = useSettings()
  const blocked = useBlocked()
  const { all, loading } = useAllSubs()
  const [cat, setCat] = useState<string | undefined>(() => (back ? shownHome?.cat : undefined))
  const key = all.map((c) => c.id).join(',')

  const feed = useAsync(() => (all.length ? getSubscriptionFeed(all) : Promise.resolve([])), [key, blocked.length], `feed:${key}`)
  const mix = !cat && (settings.interests.length > 0 || !!settings.animeOnly)
  const [attempt, retry] = useState(0)
  const homeKey = JSON.stringify([cat ?? '', settings.region, settings.lang, blocked.length, !!settings.hideKids, !!settings.animeOnly, settings.interests])
  const popKey = `pop3:${settings.lang}:${settings.region}::${cat ?? ''}:${settings.animeOnly ? 'anime!' : ''}${mix ? settings.interests.join('.') : ''}`
  const popular = useAsync(() => (back && shownHome?.key === homeKey ? Promise.resolve(shownHome.data) : cat ? getTrending(cat) : mix ? forYou(settings.interests) : getTrending()), [attempt, cat, settings.region, blocked.length, !!settings.hideKids, !!settings.animeOnly, settings.interests.join('.')], popKey)
  const shorts = useAsync(() => (settings.showShorts ? getShorts(cat ?? pickToday(wantedInterests(settings.interests), 1)[0]) : Promise.resolve({ videos: [], next: undefined })), [cat, settings.showShorts, settings.region, !!settings.hideKids, !!settings.animeOnly, settings.interests.join('.')], `sh:${settings.lang}:${settings.region}:${cat ?? pickToday(wantedInterests(settings.interests), 1)[0] ?? ''}:${settings.showShorts}`)


  // Chaîne ou sujet masqué depuis la dernière lecture : jamais montré, même depuis la copie gardée.
  const subs = splitShorts(applyFilters(feed.data ?? []))
  // Abonnements : 3 vidéos max par chaîne, chaînes en alternance, 12 au total (rangée compacte).
  const subsMix = (() => {
    const by = new Map<string, Video[]>()
    subs.videos.forEach((v) => by.set(v.channelId, [...(by.get(v.channelId) ?? []), v]))
    const lists = [...by.values()].map((l) => l.slice(0, 3))
    const out: Video[] = []
    for (let i = 0; i < 3; i++) for (const l of lists) if (l[i]) out.push(l[i])
    return out.slice(0, 12)
  })()
  // (« homeLast » contenait des recommandations du compte YouTube : l'ancienne copie n'est plus lue.)
  // Pendant le chargement du nouveau tirage, on montre le précédent (mélangé) : affichage immédiat.
  const last = (() => {
    try {
      return JSON.parse(localStorage.getItem('youfree:homeLast2') || '[]')
    } catch {
      return []
    }
  })()
  const fresh = popular.data?.videos
  useEffect(() => {
    if (!fresh?.length || cat) return
    try {
      localStorage.setItem('youfree:homeLast2', JSON.stringify(fresh.slice(0, 40)))
    } catch {
      /* stockage plein : l'accueil fonctionne sans cette copie */
    }
  }, [fresh])
  // Suite de l'accueil : les autres goûts, ou la page suivante du thème ouvert.
  // (Thèmes pour enfants masqués par le réglage : leur bouton ouvrait une page vide.)
  const chips = (settings.animeOnly ? ['anime', 'cine_manga'] : wantedInterests(settings.interests)).map((k) => [k, INTERESTS.find((x) => x.key === k)?.label ?? ''])
  const wantedAll = wantedInterests(settings.interests)
  const [tail, setTail] = useState<{ key: string; more: Video[]; used: string[]; next?: string; end?: boolean }>(() => (back && shownHome ? shownHome : { key: '', more: [], used: [] }))
  const mineTail = tail.key === homeKey ? tail : { key: homeKey, more: [], used: usedThemes, next: popular.data?.next, end: false }
  const rest = wantedAll.filter((k) => !mineTail.used.includes(k))
  // « Seulement des animés » : deux thèmes en tout, relancés à chaque fois avec d'autres séries.
  const again = !!settings.animeOnly
  const hasMore = !!popular.data?.videos.length && !mineTail.end && (cat ? !!mineTail.next : mix && (again || rest.length > 0))
  const loadMore = async () => {
    if (cat) {
      const r = await getTrending(cat, mineTail.next)
      const had = new Set(mineTail.more.map((v) => v.id))
      return setTail({ ...mineTail, more: [...mineTail.more, ...r.videos.filter((v) => !had.has(v.id))], next: r.next, end: !r.next })
    }
    const ks = again ? wantedAll : nextThemes(rest, 4)
    const l = await Promise.all(ks.map((k) => getTrending(k).then((r) => r.videos.slice(0, again ? 40 : 12), () => [] as Video[])))
    if (!l.some((x) => x.length)) throw new Error('hors connexion')
    const out: Video[] = []
    const had = new Set([...(popular.data?.videos ?? []), ...mineTail.more].map((v) => v.id))
    for (let i = 0; i < 40; i++) for (const x of l) if (x[i] && !had.has(x[i].id)) (had.add(x[i].id), out.push(x[i]))
    setTail({ ...mineTail, more: [...mineTail.more, ...out], used: [...mineTail.used, ...ks], end: again && !out.length })
  }
  useEffect(() => {
    if (popular.data?.videos.length) shownHome = { ...mineTail, cat, key: homeKey, at: Date.now(), data: popular.data }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popular.data, tail])
  const pop = splitShorts(vary(inMyLang(applyFilters(popular.data?.videos ?? (cat ? [] : tasteOnly(last))), settings.lang, cat), cat ? 16 : 1000))
  const tailVideos = inMyLang(splitShorts(mineTail.more).videos, settings.lang, cat).filter((v) => !pop.videos.some((x) => x.id === v.id))
  const shelf = settings.showShorts ? inMyLang(tasteOnly([...(cat ? [] : subs.shorts), ...pop.shorts, ...vary(applyFilters(shorts.data?.videos ?? []), 16)]), settings.lang, cat).filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i) : []

  // Ce qui est en haut de l'écran compte comme vu à la prochaine visite.
  const top = pop.videos.slice(0, 12).map((v) => v.id).join(',')
  useEffect(() => {
    if (!top || !popular.data) return
    const ids = top.split(',')
    try {
      localStorage.setItem(SEEN, JSON.stringify([...readSeen().filter((x) => !ids.includes(x)), ...ids].slice(-400)))
    } catch {
      /* stockage plein */
    }
  }, [top, popular.data])
  const choose = (k?: string) => {
    redraw()
    setBack(false)
    if (k === cat) {
      // Déjà sur « Tout » (ou sur ce thème) : on va chercher autre chose.
      expire(popKey)
      if (!cat) setTail({ key: '', more: [], used: [] })
      retry((n) => n + 1)
    } else setCat(k)
    window.scrollTo({ top: 0 })
  }
  // Toucher « Accueil » en étant déjà dessus : l'accueil change.
  const { key: visit } = useLocation()
  const lastVisit = useRef(visit)
  useEffect(() => {
    if (lastVisit.current === visit) return
    lastVisit.current = visit
    if (type !== 'POP') choose(undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visit])

  const first = pop.videos.slice(0, 4).map((v) => v.id).join(',')
  useEffect(() => {
    if (!first || !canUseLocal() || isSlow()) return
    const t = setTimeout(() => first.split(',').forEach((id) => getStreams(id).catch(() => {})), 1200)
    return () => clearTimeout(t)
  }, [first])
  if (!isAvailable()) return <Onboarding />
  const blocks: Record<string, React.ReactNode> = {
    continue: !cat && settings.sections.continue && <div key="c"><ContinueSeries onRemove={removeSeries} /><ContinueWatching /></div>,
    shorts: settings.sections.shorts && shelf.length > 0 && <ShortsShelf key="s" shorts={shelf} />,
    subs: !cat && settings.sections.subs && (all.length > 0 || loading) && (
        <section key="n">
          <div className="section-head">
            <h2>Abonnements</h2>
            <Link to="/subscriptions">Tout voir</Link>
          </div>
          {feed.error ? <ErrorBox error={feed.error} /> : !feed.data ? <Skeletons n={3} /> : (
            <div className="row">
              {subsMix.map((v) => (
                <VideoCard key={v.id} video={v} />
              ))}
            </div>
          )}
        </section>
      ),
    popular: (cat || settings.sections.popular) && <section key="p">
        <div className="section-head">
          <h2 data-spot="title">{cat ? (INTERESTS.find((i) => i.key === cat)?.label ?? 'Ce thème') : settings.animeOnly ? 'Animés pour toi' : mix ? 'Tes recommandations' : 'Populaire en ce moment'}</h2>
          <Link to="/trending">Explorer</Link>
        </div>
        {popular.error && !pop.videos.length ? <ErrorBox error={popular.error} onRetry={() => retry((n) => n + 1)} /> : !pop.videos.length ? (popular.loading ? <Skeletons n={8} /> : <Empty>Aucune vidéo avec tes filtres et tes centres d’intérêt.</Empty>) : (
          <>
            <VideoGrid>
              {[...pop.videos, ...tailVideos].map((v) => (
                <VideoCard key={v.id} video={v} />
              ))}
            </VideoGrid>
            <Infinite key={homeKey} hasMore={hasMore} onMore={loadMore} />
          </>
        )}
      </section>,
  }
  const order = [...new Set([...settings.homeOrder, 'continue', 'shorts', 'subs', 'popular'])]
  const shown = order.map((k) => blocks[k]).filter(Boolean)
  return (
    <div className="page home">
      {chips.length > 0 && (
        <ScrollRow className="chips home-chips" follow={cat ?? ''}>
          <button data-spot="all" aria-pressed={!cat} className={`chip ${cat ? '' : 'on'}`} onClick={() => choose(undefined)}>
            Tout
          </button>
          {chips.map(([k, label]) => label && (
            <button key={k} aria-pressed={cat === k} className={`chip ${cat === k ? 'on' : ''}`} onClick={() => choose(cat === k ? undefined : k)}>
              {label}
            </button>
          ))}
          <Link to="/settings?pane=interests" className="chip" aria-label="Modifier mes goûts">
            <Icon name="plus" size={16} />
          </Link>
        </ScrollRow>
      )}
      {(popular.old || (popular.error && pop.videos.length > 0)) && (
        <div className="notice error" role="status">
          {navigator.onLine ? 'YouTube ne répond pas' : 'Hors connexion'} : voici les vidéos de la dernière fois.
        </div>
      )}
      {shown.length ? shown : (
        <>
          <div className="notice">Toutes les sections de l’accueil sont masquées. <Link to="/settings?pane=home">Les réactiver</Link></div>
          {blocks.popular === false || !blocks.popular ? <PopularFallback videos={pop.videos} /> : null}
        </>
      )}
    </div>
  )
}
