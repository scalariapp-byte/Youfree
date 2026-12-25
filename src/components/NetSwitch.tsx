import { useNavigate } from 'react-router-dom'
import { useZone } from '../lib/layout'
import { NETS, type Net } from '../lib/social'

const YT = 'M4 6.5h16A1.5 1.5 0 0 1 21.5 8v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 16V8A1.5 1.5 0 0 1 4 6.5zM10.3 9.3v5.4l4.6-2.7z'

/** Passe d'un réseau à l'autre d'un toucher. */
export function NetSwitch({ at }: { at: Net | 'youtube' }) {
  const nav = useNavigate()
  const { keys } = useZone('nets')
  if (at === 'youtube' && !keys.length) return null
  const all: [Net | 'youtube', string, string, string][] = [['youtube', 'YouTube', '#ff0033', YT], ...(keys as Net[]).map((k): [Net, string, string, string] => [k, NETS[k].name, NETS[k].color, NETS[k].path])]
  return (
    <div className="net-switch" role="tablist" aria-label="Réseaux">
      {all.map(([k, name, color, path]) => (
        <button
          key={k}
          role="tab"
          aria-selected={k === at}
          aria-label={name}
          className={k === at ? 'on' : ''}
          style={{ ['--c' as string]: color }}
          // Un réseau remplace l'autre : « retour » ramène directement à YouTube.
          onClick={() => k !== at && (k === 'youtube' ? nav('/', { replace: true }) : nav(`/social/${k}`, { replace: at !== 'youtube' }))}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={path} />
          </svg>
          <span>{name}</span>
        </button>
      ))}
    </div>
  )
}
