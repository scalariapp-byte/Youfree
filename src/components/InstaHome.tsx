import { useNavigate } from 'react-router-dom'
import { INTERESTS } from '../lib/interests'
import { useKept } from '../lib/kept'
import { NETS, topicPath } from '../lib/social'
import { useSettings } from '../lib/storage'
import { Icon } from './Icon'
import { KeptGrid } from './Kept'

const BASE = ['Musique', 'Football', 'Cuisine', 'Voyage', 'Humour', 'Animaux', 'Voitures', 'Dessin']

/** Accueil d'Instagram sans compte : ce qui est public, sans rien demander. */
export function InstaHome({ onOpen, onSearch }: { onOpen: (path: string) => void; onSearch: () => void }) {
  const nav = useNavigate()
  const { interests } = useSettings()
  const kept = useKept('instagram')
  const mine = interests.flatMap((id) => INTERESTS.find((i) => i.key === id)?.label ?? [])
  const topics = [...new Set([...mine, ...BASE])].slice(0, 12)
  return (
    <div className="ih">
      <button className="ih-hero" onClick={() => onOpen('reels/')}>
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d={NETS.instagram.path} />
        </svg>
        <span>
          <strong>Regarder les Reels</strong>
          <small>Sans compte. Touche le cœur pour garder.</small>
        </span>
        <Icon name="play" size={22} fill />
      </button>
      <button className="search-fake ih-search" onClick={onSearch}>
        <Icon name="search" size={17} />
        <span>Chercher un sujet</span>
      </button>
      <h2>{mine.length ? 'Selon tes goûts' : 'Sujets'}</h2>
      <div className="ih-topics">
        {topics.map((t) => (
          <button key={t} onClick={() => onOpen(topicPath(t))}>
            {t}
          </button>
        ))}
      </div>
      <h2>Enregistrés</h2>
      {kept.length ? <KeptGrid list={kept.slice(0, 9)} /> : <p className="muted">Rien pour l’instant. Le cœur d’un Reel le range ici.</p>}
      {kept.length > 9 && (
        <button className="link" onClick={() => nav('/library?tab=saved')}>
          Tout voir ({kept.length})
        </button>
      )}
    </div>
  )
}
