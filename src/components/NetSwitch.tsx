import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useZone } from '../lib/layout'
import { NETS, type Net } from '../lib/social'
import { isVideoLink, siteColor, siteNet, sitePath } from '../lib/sites'
import { useSettings } from '../lib/storage'

const YT = 'M4 6.5h16A1.5 1.5 0 0 1 21.5 8v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 16V8A1.5 1.5 0 0 1 4 6.5zM10.3 9.3v5.4l4.6-2.7z'

/** Passe d'un réseau à l'autre d'un toucher. On en ajoute ou on en retire dans Réglages › Comptes et réseaux. */
export function NetSwitch({ at }: { at: Net | 'youtube' | `site_${string}` }) {
  const nav = useNavigate()
  const { keys } = useZone('nets')
  const sites = (useSettings().sites ?? []).filter((s) => !isVideoLink(s.url))
  // Beaucoup de réseaux : la barre défile, et celui qu'on regarde reste visible.
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = bar.current
    const on = el?.querySelector<HTMLElement>('[aria-selected=true]')
    if (el && on) el.scrollLeft = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2
  }, [at, keys.length, sites.length])
  if (at === 'youtube' && !keys.length && !sites.length) return null
  const all: [Net | 'youtube', string, string, string][] = [['youtube', 'YouTube', '#ff0033', YT], ...(keys as Net[]).map((k): [Net, string, string, string] => [k, NETS[k].name, NETS[k].color, NETS[k].path])]
  return (
    <div ref={bar} className="net-switch" role="tablist" aria-label="Réseaux">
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
      {sites.map((s) => {
        const on = siteNet(s) === at
        return (
          <button key={s.id} role="tab" aria-selected={on} aria-label={s.name} className={on ? 'on' : ''} style={{ ['--c' as string]: siteColor(s) }} onClick={() => !on && nav(sitePath(s), { replace: at !== 'youtube' })}>
            <b className="net-letter" aria-hidden>
              {s.name[0]}
            </b>
            <span>{s.name}</span>
          </button>
        )
      })}
    </div>
  )
}
