import { useEffect, useRef, useState } from 'react'
import { ZONES, arrange, saveZone, type Zone } from '../lib/layout'
import { useSettings } from '../lib/storage'

/**
 * Éditeur d'une zone : les boutons sont affichés tels quels ; on les fait glisser au doigt
 * où l'on veut (les autres se poussent en direct), un toucher les affiche ou les masque.
 */
export function ZoneEditor({ zone }: { zone: Zone }) {
  const { layout } = useSettings()
  const z = ZONES[zone]
  const { order, hidden } = arrange(zone, layout?.[zone])
  const label = (k: string) => z.items.find((i) => i[0] === k)?.[1] ?? k
  const fixed = 'fixed' in z && !!z.fixed
  const vertical = zone === 'shorts'
  const [list, setList] = useState(order)
  const [drag, setDrag] = useState<string | null>(null)
  const refs = useRef(new Map<string, HTMLButtonElement>())
  const start = useRef<{ k: string; x: number; y: number; moved: boolean } | null>(null)
  const key = order.join('|')
  useEffect(() => {
    if (!drag) setList(order)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const toggle = (k: string) => saveZone(zone, { order: list, hidden: hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k] })
  const over = (x: number, y: number) => {
    for (const [k, el] of refs.current) {
      const r = el.getBoundingClientRect()
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return k
    }
    return null
  }
  return (
    <div className="zone-editor">
      <div className="zone-head">
        <label>{z.label}</label>
        {layout?.[zone] && (
          <button className="link" onClick={() => saveZone(zone, null)}>
            Réinitialiser
          </button>
        )}
      </div>
      <div className={`zone-chips ${vertical ? 'vertical' : ''} ${drag ? 'dragging' : ''}`}>
        {list.map((k, i) => (
          <button
            key={k}
            ref={(el) => void (el ? refs.current.set(k, el) : refs.current.delete(k))}
            className={`zone-chip ${hidden.includes(k) ? 'off' : ''} ${drag === k ? 'lifted' : ''}`}
            style={fixed ? undefined : { touchAction: 'none' }}
            onPointerDown={(e) => {
              start.current = { k, x: e.clientX, y: e.clientY, moved: false }
              if (!fixed) e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              const s0 = start.current
              if (!s0 || fixed) return
              if (!s0.moved && Math.hypot(e.clientX - s0.x, e.clientY - s0.y) < 8) return
              if (!s0.moved) ((s0.moved = true), setDrag(s0.k), navigator.vibrate?.(10))
              const target = over(e.clientX, e.clientY)
              if (target && target !== s0.k)
                setList((l) => {
                  const from = l.indexOf(s0.k)
                  const to = l.indexOf(target)
                  const n = [...l]
                  n.splice(from, 1)
                  n.splice(to, 0, s0.k)
                  return n
                })
            }}
            onPointerUp={() => {
              const s0 = start.current
              start.current = null
              if (!s0) return
              if (s0.moved) {
                setDrag(null)
                saveZone(zone, { order: list, hidden })
              } else toggle(s0.k)
            }}
            onPointerCancel={() => ((start.current = null), setDrag(null), setList(order))}
          >
            {!fixed && <span className="zone-pos">{i + 1}</span>}
            {label(k)}
            <span className="zone-eye" aria-hidden="true">{hidden.includes(k) ? '◌' : '●'}</span>
          </button>
        ))}
      </div>
      <p className="muted small-hint">{fixed ? 'Touche un élément pour l’afficher ou le masquer.' : 'Glisse un bouton pour le placer où tu veux · touche-le pour l’afficher ou le masquer.'}</p>
    </div>
  )
}
