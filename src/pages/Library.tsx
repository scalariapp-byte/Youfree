import { DEVICE } from '../lib/nativeFetch'
import { PageHeading } from '../components/PageHeading'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ShortCard, VideoCard, VideoGrid } from '../components/VideoCard'
import type { Video } from '../lib/youtube'
import { ago } from '../lib/format'
import { MyChannelPane } from '../components/MyChannel'
import { KeptGrid } from '../components/Kept'
import { useKept } from '../lib/kept'
import { MyListPane } from '../components/Shows'
import { VideoDownloads } from '../components/MyList'
import { MyTikTok } from '../components/MyTikTok'
import { useTikTok } from '../lib/tiktok'
import { useMyChannel } from '../lib/myChannel'
import { MyYouTube } from '../components/MyYouTube'
import { Playlists } from '../components/Playlists'
import { Sheet } from '../components/Sheet'
import { Avatar } from '../components/Layout'
import { Icon } from '../components/Icon'
import { SyncJob, Wipe } from '../components/Sync'
import { useZone } from '../lib/layout'
import { getPlaylistFull } from '../lib/youtube'
import { useAccount, ytPlaylists, type YtPlaylist } from '../lib/google'
import { importPlaylist, usePlaylists, clearHistory, clearShortsHistory, removeFromHistory, toggleLike, toggleWatchLater, useHistory, useLiked, useMyList, useShortsHistory, useWatchLater, type HistoryEntry } from '../lib/storage'

type Tab = 'mylist' | 'mine' | 'tk' | 'yt' | 'playlists' | 'history' | 'shorts' | 'later' | 'liked' | 'saved'

const DAY = 86400000
/** Historique rangé par période : Aujourd'hui, Hier, Cette semaine, Ce mois-ci, Plus ancien. */
function byPeriod(list: HistoryEntry[]) {
  const today = new Date().setHours(0, 0, 0, 0)
  const groups: [string, HistoryEntry[]][] = [['Aujourd’hui', []], ['Hier', []], ['Cette semaine', []], ['Ce mois-ci', []], ['Plus ancien', []]]
  for (const h of list) {
    const i = h.watchedAt >= today ? 0 : h.watchedAt >= today - DAY ? 1 : h.watchedAt >= today - 6 * DAY ? 2 : h.watchedAt >= today - 30 * DAY ? 3 : 4
    groups[i][1].push(h)
  }
  return groups.filter(([, l]) => l.length)
}
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

export function Library() {
  const history = useHistory()
  const later = useWatchLater()
  const liked = useLiked()
  const seenShorts = useShortsHistory()
  const shortList: Video[] = seenShorts.map((s) => ({ ...s, description: '', publishedAt: '', durationSec: 0, likes: 0, categoryId: '', live: false, isShort: true }))
  const myChannel = useMyChannel()
  const playlists = usePlaylists()
  // La liste ouverte est dans l'adresse : « retour » revient aux tuiles, et on retrouve la liste après une vidéo.
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const pushed = !!(useLocation().state as { pushed?: boolean } | null)?.pushed
  const setOpen = (k: Tab | null) => (k ? setParams({ tab: k }, { state: { pushed: true } }) : pushed ? nav(-1) : setParams({}, { replace: true }))
  const [q, setQ] = useState('')
  const [ask, setAsk] = useState<'' | 'history' | 'shorts'>('')
  const lz = useZone('library')
  const mylist = useMyList()
  const fresh = mylist.filter((x) => x.fresh).length
  const saved = useKept()
  const acc = useAccount()
  const web = acc?.mode === 'web'
  const tk = useTikTok()

  // Vidéos commencées mais pas finies : on reprend là où on s'était arrêté.
  const resume = history.filter((h) => h.position > 20 && (!h.durationSec || h.position < h.durationSec - 20)).slice(0, 12)
  // Une seule rangée : d'abord ce qui n'est pas fini, puis le reste de l'historique.
  const recent = [...resume, ...history.filter((h) => !resume.includes(h))].slice(0, 15)

  const tiles: Record<Tab, { icon: string; color: string; label: string; count: string; face?: string }> = {
    mylist: { icon: 'heart', color: '#ff9f6b', label: 'Ma liste', count: fresh ? `${fresh} nouveauté${fresh > 1 ? 's' : ''}` : `${mylist.length} titre${mylist.length > 1 ? 's' : ''}` },
    history: { icon: 'history', color: '#0a84ff', label: 'Historique', count: `${history.length} vidéo${history.length > 1 ? 's' : ''}` },
    shorts: { icon: 'shorts', color: '#ff375f', label: 'Shorts vus', count: `${seenShorts.length} Short${seenShorts.length > 1 ? 's' : ''}` },
    later: { icon: 'clock', color: '#ff9f0a', label: 'Plus tard', count: `${later.length} à voir` },
    liked: { icon: 'like', color: '#30d158', label: 'J’aime', count: `${liked.length} vidéo${liked.length > 1 ? 's' : ''}` },
    playlists: { icon: 'menu', color: '#bf5af2', label: 'Playlists', count: `${playlists.length} playlist${playlists.length > 1 ? 's' : ''}` },
    yt: { icon: 'play', color: '#ff3b30', label: 'Mon YouTube', count: web ? acc?.name || 'Connecté' : '', face: web ? acc?.avatar : '' },
    tk: { icon: 'music', color: '#25f4ee', label: 'Mon TikTok', count: tk?.name ?? '', face: tk?.avatar },
    saved: { icon: 'heart', color: '#fe2c55', label: 'Enregistrés', count: `${saved.length} publication${saved.length > 1 ? 's' : ''}` },
    mine: { icon: 'user', color: '#64d2ff', label: 'Ma chaîne', count: myChannel ? myChannel.title : 'Ajouter', face: myChannel?.thumbnail },
  }
  const asked = params.get('tab') ?? ''
  // Compte connecté : sa chaîne et son YouTube sont au même endroit.
  const open = web && asked === 'mine' ? 'yt' : asked in tiles ? (asked as Tab) : null
  const order = lz.keys.filter((k): k is Tab => k in tiles && !(web && k === 'mine') && !(k === 'saved' && !saved.length))
  const nq = norm(q.trim())
  const match = (v: { title: string; channelTitle?: string }) => !nq || norm(`${v.title} ${v.channelTitle ?? ''}`).includes(nq)

  if (open) {
    const t = tiles[open]
    const searchable = open === 'history' || open === 'later' || open === 'liked' || open === 'shorts'
    return (
      <div className="page lib">
        {!(open === 'playlists' && params.get('p')) && <header className="lib-head">
          <button className="ms-home-back" onClick={() => (setOpen(null), setQ(''))} aria-label="Retour">
            <Icon name="back" size={22} />
          </button>
          <h1 className="page-title">{t.label}</h1>
          {open === 'history' && history.length > 0 && (
            <button className="btn ghost small" onClick={() => setAsk('history')}>
              <Icon name="trash" size={16} /> Effacer
            </button>
          )}
          {open === 'shorts' && seenShorts.length > 0 && (
            <button className="btn ghost small" onClick={() => setAsk('shorts')}>
              <Icon name="trash" size={16} /> Effacer
            </button>
          )}
        </header>}
        {searchable && (
          <label className="ms-search lib-search">
            <Icon name="search" size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Rechercher dans ${t.label.toLowerCase()}`} />
            {q && (
              <button onClick={() => setQ('')} aria-label="Effacer">
                <Icon name="close" size={14} />
              </button>
            )}
          </label>
        )}
        {open === 'saved' && (saved.length ? <KeptGrid list={saved} /> : <p className="muted">Rien pour l’instant. Sans compte, le cœur d’une publication la range ici.</p>)}
        {open === 'mylist' && <MyListPane open={(x) => nav(`/search?cat=${x.kind}&show=${encodeURIComponent(x.name)}`)} />}
        {open === 'tk' && <MyTikTok />}
        {open === 'mine' && <MyChannelPane />}
        {open === 'playlists' && <Playlists open={params.get('p')} onOpen={(id) => (id ? setParams({ tab: 'playlists', p: id }, { state: { pushed: true } }) : pushed ? nav(-1) : setParams({ tab: 'playlists' }, { replace: true }))} />}
        {open === 'yt' && <MyYouTube playlists={<YtPlaylists />} view={params.get('v')} onView={(v) => setParams({ tab: 'yt', v }, { replace: true, state: { pushed } })} />}
        {open === 'history' &&
          (history.length ? (
            byPeriod(history.filter(match)).map(([label, list]) => (
              <section key={label} className="lib-group">
                <h2>{label}</h2>
                <VideoGrid>
                  {list.map((h) => (
                    <VideoCard keep key={h.id} video={h} progress={h.position} subtitle={`Vu ${ago(h.watchedAt)}`} onRemove={() => removeFromHistory(h.id)} />
                  ))}
                </VideoGrid>
              </section>
            ))
          ) : (
            <p className="muted">Historique vide. Il est stocké uniquement sur cet appareil.</p>
          ))}
        {open === 'shorts' &&
          (shortList.length ? (
            <div className="shorts-grid">
              {shortList.filter(match).map((v) => (
                <ShortCard keep key={v.id} video={v} list={shortList} />
              ))}
            </div>
          ) : (
            <p className="muted">Aucun Short regardé pour l’instant.</p>
          ))}
        {open === 'liked' && (
          <>
            <SyncJob />
            <Wipe kind="likes" />
          </>
        )}
        {open === 'liked' &&
          (liked.length ? (
            !!liked.filter(match).length && <VideoGrid>
              {liked.filter(match).map((v) => (
                <VideoCard keep key={v.id} video={v} subtitle="" onRemove={() => toggleLike(v)} />
              ))}
            </VideoGrid>
          ) : (
            <p className="muted">Aucune vidéo aimée pour l’instant.</p>
          ))}
        {open === 'later' &&
          (later.length ? (
            !!later.filter(match).length && <VideoGrid>
              {later.filter(match).map((v) => (
                <VideoCard keep key={v.id} video={v} subtitle="" onRemove={() => toggleWatchLater(v)} />
              ))}
            </VideoGrid>
          ) : (
            <p className="muted">Rien pour l’instant. Touche ⏱ sur une vidéo pour la garder ici.</p>
          ))}
        {searchable && nq && !{ history, later, liked, shorts: shortList }[open as 'history'].some(match) && <p className="muted">Aucun résultat pour « {q} ».</p>}
        <Sheet open={!!ask} onClose={() => setAsk('')} title={ask === 'history' ? 'Effacer l’historique ?' : 'Effacer les Shorts vus ?'}>
          <div className="confirm-box">
            <p>{ask === 'history' ? `${history.length} vidéos seront retirées de l’historique.` : `${seenShorts.length} Shorts seront retirés.`} Tes playlists, « Plus tard » et « J’aime » ne changent pas.</p>
            <div className="row">
              <button className="btn ghost" onClick={() => setAsk('')}>
                Annuler
              </button>
              <button className="btn danger-fill" onClick={() => (ask === 'history' ? clearHistory() : clearShortsHistory(), setAsk(''))}>
                Effacer
              </button>
            </div>
          </div>
        </Sheet>
      </div>
    )
  }

  return (
    <div className="page lib lib-home">
      <PageHeading scene="library" title="Bibliothèque" detail="Tes vidéos et tes listes" action={
        <Link to="/settings" className="icon-btn" aria-label="Réglages">
          <Icon name="settings" />
        </Link>
      } />
      <VideoDownloads />
      <div className="lib-tiles">
        {order.map((k) => (
          <button key={k} className="lib-tile" onClick={() => setOpen(k)}>
            {tiles[k].face ? (
              <Avatar src={tiles[k].face} name={tiles[k].count} size={40} />
            ) : (
              <span className="lib-ico" style={{ ['--c' as string]: tiles[k].color }}>
                <Icon name={tiles[k].icon} size={20} />
              </span>
            )}
            <span className="lib-text">
              <strong>{tiles[k].label}</strong>
              <small>{tiles[k].count}</small>
            </span>
          </button>
        ))}
      </div>

      {recent.length > 0 && (
        <section className="lib-group">
          <div className="lib-sec">
            <h2>{resume.length ? 'Reprendre' : 'Vu récemment'}</h2>
            <button className="link" onClick={() => setOpen('history')}>
              Tout voir
            </button>
          </div>
          <div className="lib-row">
            {recent.map((h) => (
              <Link key={h.id} to={`/watch/${h.id}`} className="lib-resume">
                <span className="lib-thumb">
                  <img src={h.thumbnail || `https://i.ytimg.com/vi/${h.id}/mqdefault.jpg`} alt="" loading="lazy" />
                  {resume.includes(h) && <i style={{ width: `${h.durationSec ? Math.min(100, (h.position / h.durationSec) * 100) : 30}%` }} />}
                </span>
                <strong>{h.title}</strong>
              </Link>
            ))}
          </div>
        </section>
      )}

      {seenShorts.length > 0 && (
        <section className="lib-group lib-shorts">
          <div className="lib-sec">
            <h2>Shorts récents</h2>
            <button className="link" onClick={() => setOpen('shorts')}>
              Tout voir
            </button>
          </div>
          <div className="shorts-row">
            {shortList.slice(0, 12).map((v) => (
              <ShortCard keep key={v.id} video={v} list={shortList} />
            ))}
          </div>
        </section>
      )}
      {!history.length && !seenShorts.length && <p className="muted">Ce que tu regardes apparaîtra ici. Tout reste sur ton {DEVICE}.</p>}
    </div>
  )
}

/** Les playlists de ton compte YouTube (connexion par le navigateur intégré). */
function YtPlaylists() {
  const [list, setList] = useState<YtPlaylist[] | null>(null)
  const [err, setErr] = useState('')
  const [sel, setSel] = useState<YtPlaylist | null>(null)
  const [videos, setVideos] = useState<Video[] | null>(null)
  const [verr, setVerr] = useState('')
  useEffect(() => {
    ytPlaylists().then(setList, (e) => setErr(String(e?.message ?? e)))
  }, [])
  useEffect(() => {
    if (!sel) return
    setVideos(null)
    setVerr('')
    let ok = true
    getPlaylistFull(sel.id).then((r) => ok && setVideos(r.videos), (e) => ok && setVerr(String(e?.message ?? e)))
    return () => void (ok = false)
  }, [sel])

  const nav = useNavigate()
  const mine = usePlaylists()
  // Pour enchaîner les vidéos, la playlist est copiée dans l'appli (une seule fois).
  const playAll = () => {
    if (!sel || !videos?.length) return
    const tracks = videos.map((v) => ({ id: v.id, title: v.title, artist: v.channelTitle, thumbnail: v.thumbnail }))
    const same = mine.find((p) => p.name === sel.title && p.tracks.length === tracks.length && p.tracks[0]?.id === tracks[0].id)
    const p = same ?? importPlaylist(sel.title, tracks)
    nav(`/watch/${tracks[0].id}?list=${p.id}&i=0`)
  }
  if (sel)
    return (
      <div className="yt-pl">
        <div className="yt-pl-head">
          <button className="btn ghost small" onClick={() => setSel(null)}>
            <Icon name="back" size={16} /> Mes playlists
          </button>
          <h2>{sel.title}</h2>
          {videos && videos.length > 0 && (
            <button className="btn" onClick={playAll}>
              <Icon name="play" size={16} /> Tout lire
            </button>
          )}
        </div>
        {verr && <p className="muted">Impossible d’ouvrir la playlist : {verr}</p>}
        {!videos && !verr && <p className="muted">Chargement…</p>}
        {videos && !videos.length && <p className="muted">Cette playlist est vide.</p>}
        {videos && videos.length > 0 && (
          <VideoGrid>
            {videos.map((v, i) => (
              <VideoCard keep key={v.id + i} video={v} subtitle={`N° ${i + 1}`} />
            ))}
          </VideoGrid>
        )}
      </div>
    )
  if (err) return <p className="muted">Impossible de lire tes playlists YouTube : {err}</p>
  if (!list) return <p className="muted">Chargement de tes playlists…</p>
  if (!list.length) return <p className="muted">Aucune playlist sur ton compte YouTube.</p>
  return (
    <div className="yt-pl-grid">
      {list.map((p) => (
        <button key={p.id} className="yt-pl-card" onClick={() => setSel(p)}>
          <span className="yt-pl-thumb">
            {p.thumbnail ? <img src={p.thumbnail} alt="" loading="lazy" /> : <Icon name={p.id === 'WL' ? 'clock' : 'menu'} size={28} />}
            {p.count && <em>{p.count}</em>}
          </span>
          <strong>{p.title}</strong>
        </button>
      ))}
    </div>
  )
}
