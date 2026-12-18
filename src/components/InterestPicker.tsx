import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GROUPS, INTERESTS, type Interest } from '../lib/interests'
import { Icon } from './Icon'

/** Un thème : ne se redessine que si son état coché change (défilement et sélection fluides). */
const Chip = memo(function Chip({ it, on, toggle }: { it: Interest; on: boolean; toggle: (k: string) => void }) {
  return (
    <button className={`interest ${on ? 'on' : ''}`} onClick={() => toggle(it.key)}>
      {on && <Icon name="check" size={15} />}
      {it.label}
    </button>
  )
})

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/**
 * Choix des centres d'intérêt : recherche, saut direct à un groupe, « mes choix », tout cocher par groupe.
 * La sélection est instantanée (état local) ; l'enregistrement est groupé pour ne pas ralentir.
 */
export function InterestPicker({ value, onChange, instant = false }: { value: string[]; onChange: (v: string[]) => void; instant?: boolean }) {
  const [q, setQ] = useState('')
  const [mine, setMine] = useState(false)
  const [sel, setSel] = useState(() => new Set(value))
  const latest = useRef(sel)
  latest.current = sel
  const changeRef = useRef(onChange)
  changeRef.current = onChange
  const timer = useRef<number | undefined>(undefined)
  const dirty = useRef(false)

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    if (!dirty.current) return
    dirty.current = false
    changeRef.current([...latest.current])
  }, [])
  // Enregistre à la fermeture de la fenêtre.
  useEffect(() => flush, [flush])

  const update = useCallback(
    (fn: (s: Set<string>) => void) => {
      const next = new Set(latest.current)
      fn(next)
      latest.current = next
      setSel(next)
      dirty.current = true
      clearTimeout(timer.current)
      if (instant) flush()
      else timer.current = window.setTimeout(flush, 600)
    },
    [flush, instant],
  )
  const toggle = useCallback((k: string) => update((s) => (s.has(k) ? s.delete(k) : s.add(k))), [update])

  const list = useMemo(() => {
    const n = norm(q.trim())
    return INTERESTS.filter((i) => (!n || norm(i.label).includes(n) || norm(i.fr).includes(n)) && (!mine || sel.has(i.key)))
    // `sel` seulement utile quand « mes choix » est actif
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, mine, mine ? sel : null])

  const jump = (g: string) => document.getElementById(`pg-${g}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })

  return (
    <div className="picker">
      <div className="picker-top">
        <div className="music-search">
          <Icon name="search" size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un centre d’intérêt" enterKeyHint="search" />
          {q && (
            <button className="icon-btn small" onClick={() => setQ('')} aria-label="Effacer">
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
        <div className="picker-jump">
          <button className={`chip ${mine ? 'on' : ''}`} onClick={() => setMine(!mine)}>
            Mes choix · {sel.size}
          </button>
          {!q &&
            !mine &&
            GROUPS.map((g) => (
              <button key={g} className="chip" onClick={() => jump(g)}>
                {g}
              </button>
            ))}
        </div>
        <small className="muted">
          {sel.size} sélectionné{sel.size > 1 ? 's' : ''} sur {INTERESTS.length}
          {sel.size > 0 && (
            <button className="link" onClick={() => update((s) => s.clear())}>
              {' '}
              · tout effacer
            </button>
          )}
        </small>
      </div>
      {GROUPS.map((g) => {
        const items = list.filter((i) => i.group === g)
        if (!items.length) return null
        const all = items.every((i) => sel.has(i.key))
        return (
          <div key={g} id={`pg-${g}`} className="picker-group">
            <div className="picker-head">
              <h4>{g}</h4>
              <button className="link" onClick={() => update((s) => items.forEach((i) => (all ? s.delete(i.key) : s.add(i.key))))}>
                {all ? 'Tout retirer' : 'Tout choisir'}
              </button>
            </div>
            <div className="interest-grid left">
              {items.map((i) => (
                <Chip key={i.key} it={i} on={sel.has(i.key)} toggle={toggle} />
              ))}
            </div>
          </div>
        )
      })}
      {list.length === 0 && <p className="muted">Aucun thème trouvé.</p>}
    </div>
  )
}
