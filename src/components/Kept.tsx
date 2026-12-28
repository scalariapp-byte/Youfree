import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { dropKept, keptPath, type Kept } from '../lib/kept'
import { NETS } from '../lib/social'
import { freshCover } from '../lib/tiktok'
import { Icon } from './Icon'

/** Publications gardées sans compte. */
export function KeptGrid({ list }: { list: Kept[] }) {
  return (
    <div className="kept-grid">
      {list.map((k) => (
        <Tile key={k.net + k.id} k={k} />
      ))}
    </div>
  )
}
function Tile({ k }: { k: Kept }) {
  const nav = useNavigate()
  const [src, setSrc] = useState(k.img)
  const [tried, setTried] = useState(false)
  const renew = () => {
    if (tried || k.net !== 'tiktok' || !k.user) return setSrc('')
    setTried(true)
    freshCover(k.user, k.id).then(setSrc, () => setSrc(''))
  }
  const name = k.title || (k.user ? '@' + k.user : NETS[k.net].name)
  return (
    <div className="kept">
      <button className="kept-open" onClick={() => nav(keptPath(k), { state: { pushed: true } })} aria-label={`Ouvrir ${name}`} style={{ ['--c' as string]: NETS[k.net].color }}>
        {src ? (
          <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={renew} />
        ) : (
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={NETS[k.net].path} />
          </svg>
        )}
        <span>{k.user ? '@' + k.user : k.title}</span>
      </button>
      <button className="kept-off" onClick={() => dropKept(k)} aria-label={`Retirer ${name}`}>
        <Icon name="close" size={14} />
      </button>
    </div>
  )
}
