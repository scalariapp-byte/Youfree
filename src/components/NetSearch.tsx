import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useZone } from '../lib/layout'
import { NETS, searchPath, type Net } from '../lib/social'
import { linkRoute, openLink } from '../lib/links'
import { Icon } from './Icon'
import { Sheet } from './Sheet'

/** Une seule recherche pour YouTube et les réseaux : on choisit où chercher. */
export function NetSearch({ open, at, logged, onClose, onPick }: { open: boolean; at: Net; logged: boolean; onClose: () => void; onPick: (path: string) => void }) {
  const nav = useNavigate()
  const { keys } = useZone('nets')
  const [q, setQ] = useState('')
  const [to, setTo] = useState<Net | 'youtube'>(at)
  const list = [...new Set<Net | 'youtube'>([at, 'youtube', ...(keys as Net[])])]
  const go = () => {
    const t = q.trim()
    if (!t) return
    onClose()
    if (linkRoute(t)) void openLink(t, (p) => nav(p, { replace: p.startsWith('/social/') }))
    else if (to === 'youtube') nav(`/search?q=${encodeURIComponent(t)}`)
    else if (to === at) onPick(searchPath(at, t, logged))
    else nav(`/social/${to}?q=${encodeURIComponent(t)}`, { replace: true })
  }
  return (
    <Sheet open={open} onClose={onClose} title="Rechercher">
      <form className="ns" onSubmit={(e) => (e.preventDefault(), go())}>
        <label className="ms-search">
          <Icon name="search" size={16} />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Rechercher sur ${to === 'youtube' ? 'YouTube' : NETS[to].name}`} enterKeyHint="search" aria-label="Rechercher" />
        </label>
        <div className="chips">
          {list.map((k) => (
            <button type="button" key={k} className={`chip ${to === k ? 'on' : ''}`} onClick={() => setTo(k)}>
              {k === 'youtube' ? 'YouTube' : NETS[k].name}
            </button>
          ))}
        </div>
        <button className="btn big" disabled={!q.trim()}>
          Rechercher
        </button>
      </form>
    </Sheet>
  )
}
