// Réseau rangé hors de la barre : ouvert par trois touchers rapides à l'endroit choisi.
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { ZONES } from '../lib/layout'
import { isNet } from '../lib/social'
import { saveSettings, useSettings, type Settings } from '../lib/storage'
import { Sheet } from './Sheet'

type Spot = NonNullable<Settings['discreet']>['at']
const SPOTS: [Spot, string][] = [['all', '« Tout »'], ['title', 'Titre de l’accueil'], ['tab', 'Onglet Accueil']]
/** Où toucher, dans la page. */
const WHERE: Record<Spot, string> = { all: '[data-spot="all"]', title: '[data-spot="title"]', tab: '.tabbar a[href="#/"], .sidebar a[href="#/"]' }

/** Appui de `ms` sans bouger ; le toucher qui suit est ignoré. */
export function useHold(ms: number, done: () => void) {
  const t = useRef<number | undefined>(undefined)
  const from = useRef([0, 0])
  const held = useRef(false)
  const stop = () => clearTimeout(t.current)
  useEffect(() => stop, [])
  return {
    held,
    on: {
      onPointerDown: (e: React.PointerEvent) => {
        stop()
        held.current = false
        from.current = [e.clientX, e.clientY]
        t.current = window.setTimeout(() => ((held.current = true), done()), ms)
      },
      onPointerMove: (e: React.PointerEvent) => void (Math.hypot(e.clientX - from.current[0], e.clientY - from.current[1]) > 20 && stop()),
      onPointerUp: stop,
      onPointerCancel: stop,
      onPointerLeave: stop,
      // Le menu d'Android sur un appui long interromprait le geste.
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
  }
}

export function useDiscreet() {
  const { discreet } = useSettings()
  const nav = useNavigate()
  useEffect(() => {
    if (!discreet || !isNet(discreet.net)) return
    let taps: number[] = []
    const f = (e: MouseEvent) => {
      if (!(e.target as Element).closest?.(WHERE[discreet.at])) return void (taps = [])
      taps = [...taps.filter((t) => e.timeStamp - t < 1200), e.timeStamp]
      if (taps.length < 3) return
      taps = []
      nav(`/social/${discreet.net}`)
    }
    document.addEventListener('click', f)
    return () => document.removeEventListener('click', f)
  }, [discreet, nav])
}

export function DiscreetSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { discreet } = useSettings()
  const pick = (net: string) => saveSettings({ discreet: net ? { net, at: discreet?.at ?? 'all' } : undefined })
  return (
    <Sheet open={open} onClose={onClose} title="Réseau caché">
      <div className="row-btns">
        <label>Lequel ? Il disparaît de la barre.</label>
        <div className="segmented wrap">
          <button className={discreet ? '' : 'on'} onClick={() => pick('')}>Aucun</button>
          {ZONES.nets.items.map(([k, l]) => (
            <button key={k} className={discreet?.net === k ? 'on' : ''} onClick={() => pick(k)}>{l}</button>
          ))}
        </div>
        {discreet && (
          <>
            <label>Pour l’ouvrir, touche 3 fois de suite :</label>
            <div className="segmented wrap">
              {SPOTS.map(([k, l]) => (
                <button key={k} className={discreet.at === k ? 'on' : ''} onClick={() => saveSettings({ discreet: { ...discreet, at: k } })}>{l}</button>
              ))}
            </div>
          </>
        )}
      </div>
    </Sheet>
  )
}
