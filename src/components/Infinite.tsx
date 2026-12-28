import { useEffect, useRef, useState } from 'react'

/** Charge la suite automatiquement quand on approche du bas de la liste. */
export function Infinite({ hasMore, onMore }: { hasMore: boolean; onMore: () => Promise<unknown> }) {
  const ref = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(false)
  // Coupure passagère : deux nouveaux essais tout seuls avant de demander.
  const tries = useRef(0)
  const more = useRef(onMore)
  more.current = onMore
  useEffect(() => {
    const el = ref.current
    if (!el || !hasMore || error) return
    let active = true
    let busy = false
    const io = new IntersectionObserver(
      ([e]) => {
        if (!active || !e.isIntersecting || busy) return
        busy = true
        more
          .current()
          .then(
            () => {
              if (!active) return
              tries.current = 0
              // Toujours visible après le chargement (peu de résultats) : on relance l'observation.
              requestAnimationFrame(() => {
                if (!active || !el.isConnected) return
                busy = false
                io.unobserve(el)
                io.observe(el)
              })
            },
            () => {
              if (!active) return
              if (++tries.current > 2) return setError(true)
              setTimeout(() => {
                if (!active) return
                busy = false
                io.unobserve(el)
                io.observe(el)
              }, 1500 * tries.current)
            },
          )
      },
      { rootMargin: '1200px 0px' },
    )
    io.observe(el)
    return () => {
      active = false
      io.disconnect()
    }
  }, [hasMore, error])
  if (!hasMore) return null
  return (
    <div ref={ref} className="infinite">
      {error ? (
        <button className="btn ghost" onClick={() => ((tries.current = 0), setError(false))}>
          Réessayer
        </button>
      ) : (
        <span className="spinner" />
      )}
    </div>
  )
}
