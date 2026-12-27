import { useEffect, useState } from 'react'
import { getStreams } from '../lib/stream'
import { canUseLocal } from '../lib/nativeFetch'
import { isSlow } from '../lib/net'
// Accueil : thèmes en haut, puis Reprendre, Shorts, Nouveautés des abonnements, Populaire.
// Pas d'algorithme opaque, pas de jeux.
import { Link } from 'react-router-dom'
import { ago } from '../lib/format'
import { VideoCard, VideoGrid, Skeletons, ShortsShelf } from '../components/VideoCard'
import { Empty, ErrorBox } from '../components/ErrorBox'
import { useAsync } from '../lib/useAsync'
import { useAllSubs } from '../lib/useSubs'
import { useHistory, useSettings, useBlocked } from '../lib/storage'
import { applyFilters, getAccountVideos, getShorts, getSubscriptionFeed, getTrending, isAvailable, splitShorts } from '../lib/youtube'
import type { Video } from '../lib/youtube'
import { useAccount } from '../lib/google'
import { INTERESTS } from '../lib/interests'
import { Icon } from '../components/Icon'
import { NetSwitch } from '../components/NetSwitch'
import { Onboarding } from './Onboarding'
import { onlyLang } from '../lib/i18n'

function ContinueWatching() {
  const history = useHistory()
  const items = history.filter((h) => h.position > 10 && (!h.durationSec || h.position < h.durationSec * 0.92)).slice(0, 10)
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
function pickToday(interests: string[], n: number) {
  return interests
    .map((k, i) => [k, rnd(i)] as const)
    .sort((a, b) => a[1] - b[1])
    .slice(0, n)
    .map(([k]) => k)
}
const shuffle = <T,>(l: T[]) => l.map((v, i) => [v, rnd(i + 100)] as const).sort((a, b) => a[1] - b[1]).map(([v]) => v)
async function forYou(interests: string[]) {
  let failure: unknown
  const lists = await Promise.all(pickToday(interests, 6).map((c) => getTrending(c).then((r) => r.videos, (e) => ((failure = e), [] as Video[]))))
  // Aucun thème n'a répondu (hors connexion) : on montre l'erreur au lieu de vignettes grises sans fin.
  if (failure && !lists.some((l) => l.length)) throw failure
  const out = []
  for (let i = 0; i < 30; i++) for (const l of lists) if (l[i]) out.push(l[i])
  return { videos: out, next: undefined }
}

/** Compte YouTube connecté : ses vraies recommandations d'abord, mêlées aux thèmes choisis dans l'appli. */
async function personal(account: string, interests: string[]) {
  const themes = interests.length ? forYou(interests) : getTrending()
  if (!account) return themes
  const [yt, th] = await Promise.all([getAccountVideos('home').then((r) => r.videos, () => [] as Video[]), themes.catch((e) => ({ videos: [] as Video[], error: e as Error }))])
  if (!yt.length && 'error' in th) throw th.error
  const out: Video[] = []
  for (let i = 0, k = 0; i < yt.length || k < th.videos.length; ) {
    out.push(...yt.slice(i, (i += 2)), ...th.videos.slice(k, ++k))
  }
  return { videos: out.filter((v, i) => out.findIndex((x) => x.id === v.id) === i), next: undefined }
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
  useState(() => (seed = Math.random()))
  const settings = useSettings()
  const blocked = useBlocked()
  const { all, loading } = useAllSubs()
  const [cat, setCat] = useState<string | undefined>()
  const acc = useAccount()
  const mine = acc?.mode === 'web' && !acc.expired ? acc.channelId || 'moi' : ''
  const key = all.map((c) => c.id).join(',')

  const feed = useAsync(() => (all.length ? getSubscriptionFeed(all) : Promise.resolve([])), [key, blocked.length], `feed:${key}`)
  const mix = !cat && settings.interests.length > 0
  const [attempt, retry] = useState(0)
  const popular = useAsync(() => (cat ? getTrending(cat) : personal(mine, mix ? settings.interests : [])), [attempt, cat, mine, settings.region, blocked.length, settings.interests.join('.')], `pop:${settings.lang}:${settings.region}:${mine}:${cat ?? ''}:${mix ? settings.interests.join('.') : ''}`)
  const shorts = useAsync(() => (settings.showShorts ? getShorts(cat ?? pickToday(settings.interests, 1)[0]) : Promise.resolve({ videos: [], next: undefined })), [cat, settings.showShorts, settings.region, settings.interests.join('.')], `sh:${settings.lang}:${settings.region}:${cat ?? pickToday(settings.interests, 1)[0] ?? ''}:${settings.showShorts}`)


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
  // Pendant le chargement du nouveau tirage, on montre le précédent (mélangé) : affichage immédiat.
  const last = (() => {
    try {
      return JSON.parse(localStorage.getItem('youfree:homeLast') || '[]')
    } catch {
      return []
    }
  })()
  const fresh = popular.data?.videos
  useEffect(() => {
    if (!fresh?.length || cat) return
    try {
      localStorage.setItem('youfree:homeLast', JSON.stringify(fresh.slice(0, 40)))
    } catch {
      /* stockage plein : l'accueil fonctionne sans cette copie */
    }
  }, [fresh])
  const pop = splitShorts(shuffle(onlyLang(applyFilters(popular.data?.videos ?? (cat ? [] : last)), settings.lang)))
  const shelf = settings.showShorts ? onlyLang([...subs.shorts, ...pop.shorts, ...applyFilters(shorts.data?.videos ?? [])], settings.lang).filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i) : []

  const first = pop.videos.slice(0, 4).map((v) => v.id).join(',')
  useEffect(() => {
    if (!first || !canUseLocal() || isSlow()) return
    const t = setTimeout(() => first.split(',').forEach((id) => getStreams(id).catch(() => {})), 1200)
    return () => clearTimeout(t)
  }, [first])
  if (!isAvailable()) return <Onboarding />
  const blocks: Record<string, React.ReactNode> = {
    continue: !cat && settings.sections.continue && <ContinueWatching key="c" />,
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
          <h2>{cat ? (INTERESTS.find((i) => i.key === cat)?.label ?? 'Ce thème') : mix ? 'Tes recommandations' : 'Populaire en ce moment'}</h2>
          <Link to="/trending">Explorer</Link>
        </div>
        {popular.error && !pop.videos.length ? <ErrorBox error={popular.error} onRetry={() => retry((n) => n + 1)} /> : !pop.videos.length ? (popular.loading ? <Skeletons n={8} /> : <Empty>Aucune vidéo avec tes filtres et tes centres d’intérêt.</Empty>) : (
          <VideoGrid>
            {pop.videos.map((v) => (
              <VideoCard key={v.id} video={v} />
            ))}
          </VideoGrid>
        )}
      </section>,
  }
  const order = [...new Set([...settings.homeOrder, 'continue', 'shorts', 'subs', 'popular'])]
  const shown = order.map((k) => blocks[k]).filter(Boolean)
  return (
    <div className="page home">
      <header className="discovery">
        <h1>À la une</h1>
        <Link to="/trending"><Icon name="trend" size={18} /> Tendances</Link>
      </header>
      <nav className="shortcuts" aria-label="Accès rapide">
        <Link to="/library?tab=history"><Icon name="history" size={19} /> Historique</Link>
        <Link to="/library?tab=later"><Icon name="clock" size={19} /> Plus tard</Link>
        <Link to="/library?tab=playlists"><Icon name="music" size={19} /> Playlists</Link>
      </nav>
      <NetSwitch at="youtube" />
      {settings.interests.length > 0 && (
        <div className="chips home-chips">
          <button aria-pressed={!cat} className={`chip ${cat ? '' : 'on'}`} onClick={() => setCat(undefined)}>
            Tout
          </button>
          {settings.interests.slice(0, 20).map((k) => {
            const i = INTERESTS.find((x) => x.key === k)
            return i ? (
              <button key={k} aria-pressed={cat === k} className={`chip ${cat === k ? 'on' : ''}`} onClick={() => setCat(cat === k ? undefined : k)}>
                {i.label}
              </button>
            ) : null
          })}
          <Link to="/settings?pane=interests" className="chip" aria-label="Modifier mes goûts">
            <Icon name="plus" size={16} />
          </Link>
        </div>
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
