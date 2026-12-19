import { DragList } from './DragList'
import { ZONES, arrange, saveZone, type Zone } from '../lib/layout'
import { useSettings } from '../lib/storage'

/** Éditeur d'une zone : glisser ⠿ pour déplacer, interrupteur pour retirer. */
export function ZoneEditor({ zone }: { zone: Zone }) {
  const { layout } = useSettings()
  const z = ZONES[zone]
  const { order, hidden } = arrange(zone, layout?.[zone])
  const label = (k: string) => z.items.find((i) => i[0] === k)?.[1] ?? k
  const set = (o: string[], h: string[]) => saveZone(zone, { order: o, hidden: h })
  const fixed = 'fixed' in z && z.fixed
  const row = (k: string) => (
    <div className="pref grow">
      <span>
        <strong>{label(k)}</strong>
      </span>
      <button
        className={`switch ${hidden.includes(k) ? '' : 'on'}`}
        onClick={() => set(order, hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k])}
        aria-label={label(k)}
      />
    </div>
  )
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
      {fixed ? (
        <div className="drag-list">{order.map((k) => <div key={k} className="drag-item">{row(k)}</div>)}</div>
      ) : (
        <DragList items={order} keyOf={(k) => k} onChange={(o) => set(o, hidden)} render={row} />
      )}
    </div>
  )
}
