import { useEffect, useRef, useState } from 'react'

/** Charge la suite automatiquement quand on approche du bas de la liste. */
export function Infinite({ hasMore, onMore }: { hasMore: boolean; onMore: () => Promise<unknown> }) {
  const ref = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(false)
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
              // Toujours visible après le chargement (peu de résultats) : on relance l'observation.
              requestAnimationFrame(() => {
                if (!active || !el.isConnected) return
                busy = false
                io.unobserve(el)
                io.observe(el)
              })
            },
            () => { if (active) setError(true) },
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
        <button className="btn ghost" onClick={() => setError(false)}>
          Réessayer
        </button>
      ) : (
        <span className="spinner" />
      )}
    </div>
  )
}
