import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ShortCard, VideoCard, VideoGrid } from '../components/VideoCard'
import type { Video } from '../lib/youtube'
import { ago } from '../lib/format'
import { MyChannelPane } from '../components/MyChannel'
import { VideoPlaylists } from '../components/VideoPlaylists'
import { Sheet } from '../components/Sheet'
import { Icon } from '../components/Icon'
import { useZone } from '../lib/layout'
import { usePlaylists, useSettings, clearHistory, clearShortsHistory, removeFromHistory, toggleLike, toggleWatchLater, useHistory, useLiked, useShortsHistory, useWatchLater, type HistoryEntry } from '../lib/storage'

type Tab = 'mine' | 'playlists' | 'history' | 'shorts' | 'later' | 'liked'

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
  const { myChannel } = useSettings()
  const playlists = usePlaylists()
  const [open, setOpen] = useState<Tab | null>(null)
  const [q, setQ] = useState('')
  const [ask, setAsk] = useState<'' | 'history' | 'shorts'>('')
  const lz = useZone('library')

  // Vidéos commencées mais pas finies : on reprend là où on s'était arrêté.
  const resume = history.filter((h) => h.position > 20 && (!h.durationSec || h.position < h.durationSec - 20)).slice(0, 12)

  const tiles: Record<Tab, { icon: string; color: string; label: string; count: string }> = {
    history: { icon: 'history', color: '#0a84ff', label: 'Historique', count: `${history.length} vidéo${history.length > 1 ? 's' : ''}` },
    shorts: { icon: 'shorts', color: '#ff375f', label: 'Shorts vus', count: `${seenShorts.length} Short${seenShorts.length > 1 ? 's' : ''}` },
    later: { icon: 'clock', color: '#ff9f0a', label: 'Plus tard', count: `${later.length} à voir` },
    liked: { icon: 'like', color: '#30d158', label: 'J’aime', count: `${liked.length} vidéo${liked.length > 1 ? 's' : ''}` },
    playlists: { icon: 'menu', color: '#bf5af2', label: 'Playlists', count: `${playlists.length} playlist${playlists.length > 1 ? 's' : ''}` },
    mine: { icon: 'user', color: '#64d2ff', label: 'Ma chaîne', count: myChannel ? myChannel.title : 'Ajouter' },
  }
  const order = lz.keys.filter((k): k is Tab => k in tiles)
  const nq = norm(q.trim())
  const match = (v: { title: string; channelTitle?: string }) => !nq || norm(`${v.title} ${v.channelTitle ?? ''}`).includes(nq)

  if (open) {
    const t = tiles[open]
    const searchable = open === 'history' || open === 'later' || open === 'liked' || open === 'shorts'
    return (
      <div className="page lib">
        <header className="lib-head">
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
        </header>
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
        {open === 'mine' && <MyChannelPane />}
        {open === 'playlists' && <VideoPlaylists />}
        {open === 'history' &&
          (history.length ? (
            byPeriod(history.filter(match)).map(([label, list]) => (
              <section key={label} className="lib-group">
                <h2>{label}</h2>
                <VideoGrid>
                  {list.map((h) => (
                    <VideoCard key={h.id} video={h} progress={h.position} subtitle={`Vu ${ago(h.watchedAt)}`} onRemove={() => removeFromHistory(h.id)} />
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
                <ShortCard key={v.id} video={v} list={shortList} />
              ))}
            </div>
          ) : (
            <p className="muted">Aucun Short regardé pour l’instant.</p>
          ))}
        {open === 'liked' &&
          (liked.length ? (
            <VideoGrid>
              {liked.filter(match).map((v) => (
                <VideoCard key={v.id} video={v} subtitle="" onRemove={() => toggleLike(v)} />
              ))}
            </VideoGrid>
          ) : (
            <p className="muted">Aucune vidéo aimée pour l’instant.</p>
          ))}
        {open === 'later' &&
          (later.length ? (
            <VideoGrid>
              {later.filter(match).map((v) => (
                <VideoCard key={v.id} video={v} subtitle="" onRemove={() => toggleWatchLater(v)} />
              ))}
            </VideoGrid>
          ) : (
            <p className="muted">Rien pour l’instant. Touche ⏱ sur une vidéo pour la garder ici.</p>
          ))}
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
    <div className="page lib">
      <h1 className="page-title">Bibliothèque</h1>
      <div className="lib-tiles">
        {order.map((k) => (
          <button key={k} className="lib-tile" onClick={() => setOpen(k)}>
            <span className="lib-ico" style={{ background: tiles[k].color }}>
              <Icon name={tiles[k].icon} size={20} />
            </span>
            <strong>{tiles[k].label}</strong>
            <small>{tiles[k].count}</small>
          </button>
        ))}
      </div>

      {resume.length > 0 && (
        <section className="lib-group">
          <h2>Reprendre</h2>
          <div className="lib-row">
            {resume.map((h) => (
              <Link key={h.id} to={`/watch/${h.id}`} className="lib-resume">
                <span className="lib-thumb">
                  <img src={h.thumbnail || `https://i.ytimg.com/vi/${h.id}/mqdefault.jpg`} alt="" loading="lazy" />
                  <i style={{ width: `${h.durationSec ? Math.min(100, (h.position / h.durationSec) * 100) : 30}%` }} />
                </span>
                <strong>{h.title}</strong>
                <small>{h.channelTitle}</small>
              </Link>
            ))}
          </div>
        </section>
      )}

      {seenShorts.length > 0 && (
        <section className="lib-group">
          <div className="lib-sec">
            <h2>Shorts récents</h2>
            <button className="link" onClick={() => setOpen('shorts')}>
              Tout voir
            </button>
          </div>
          <div className="shorts-row">
            {shortList.slice(0, 12).map((v) => (
              <ShortCard key={v.id} video={v} list={shortList} />
            ))}
          </div>
        </section>
      )}

      {history.length > 0 && (
        <section className="lib-group">
          <div className="lib-sec">
            <h2>Vu récemment</h2>
            <button className="link" onClick={() => setOpen('history')}>
              Tout voir
            </button>
          </div>
          <VideoGrid>
            {history.slice(0, 6).map((h) => (
              <VideoCard key={h.id} video={h} progress={h.position} subtitle={`Vu ${ago(h.watchedAt)}`} onRemove={() => removeFromHistory(h.id)} />
            ))}
          </VideoGrid>
        </section>
      )}
      {!history.length && !seenShorts.length && <p className="muted">Ce que tu regardes apparaîtra ici. Tout reste sur ton téléphone.</p>}
    </div>
  )
}
