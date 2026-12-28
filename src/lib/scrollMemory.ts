// « Retour » ramène exactement où l'on était dans la liste, même si elle met un instant à se remplir.
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

const places = new Map<string, number>()
/** Lien touché en quittant la page, et sa hauteur à l'écran : les vignettes hors écran n'ont qu'une taille estimée. */
const touched = new Map<string, { href: string; top: number }>()
if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

export function useScrollMemory() {
  const { key, pathname } = useLocation()
  const type = useNavigationType()
  const now = useRef(key)
  const path = useRef('')
  /** Place à retrouver : rien n'est noté tant qu'elle n'est pas atteinte. */
  const seeking = useRef(false)
  useLayoutEffect(() => {
    now.current = key
    const moved = path.current !== pathname
    path.current = pathname
    const y = type === 'POP' ? places.get(key) : undefined
    if (!y) {
      if (moved || pathname === '/search') scrollTo(0, 0)
      return
    }
    seeking.current = true
    let raf = 0
    const until = performance.now() + 4000
    const stop = () => {
      seeking.current = false
      cancelAnimationFrame(raf)
      for (const e of ['wheel', 'touchstart', 'keydown']) removeEventListener(e, stop)
    }
    const link = touched.get(key)
    let calm = 0
    const go = () => {
      const el = link && document.querySelector(`main a[href="${CSS.escape(link.href)}"]`)
      if (el) scrollBy(0, el.getBoundingClientRect().top - link.top)
      else scrollTo(0, y)
      const there = el ? Math.abs(el.getBoundingClientRect().top - link.top) < 2 : Math.abs(scrollY - y) < 2
      calm = there ? calm + 1 : 0
      // Le lien touché reste à sa place pendant plusieurs images : la liste a fini de se mesurer.
      if (calm > (link ? 12 : 0) || performance.now() > until) return stop()
      raf = requestAnimationFrame(go)
    }
    // La personne fait défiler elle-même : on ne lutte pas contre elle.
    for (const e of ['wheel', 'touchstart', 'keydown']) addEventListener(e, stop, { passive: true })
    go()
    return stop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => {
    const note = () => {
      if (seeking.current) return
      places.set(now.current, scrollY)
      if (places.size > 60) places.delete(places.keys().next().value!)
    }
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('main a[href]')
      if (a) touched.set(now.current, { href: a.getAttribute('href')!, top: a.getBoundingClientRect().top })
      else touched.delete(now.current)
      if (touched.size > 60) touched.delete(touched.keys().next().value!)
    }
    addEventListener('scroll', note, { passive: true })
    document.addEventListener('click', click, true)
    return () => (removeEventListener('scroll', note), document.removeEventListener('click', click, true))
  }, [])
}
