import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

/** Rangée qui défile au doigt, à la molette, en la tirant à la souris ou avec les flèches. `follow` : élément choisi, ramené au milieu. */
export function ScrollRow({ className, follow, children }: { className: string; follow?: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState({ left: false, right: false })

  useEffect(() => {
    const el = box.current!
    const look = () => {
      const left = el.scrollLeft > 4
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
      setEdge((e) => (e.left === left && e.right === right ? e : { left, right }))
    }
    look()
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
      const d = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY
      // Arrivé au bout : la page reprend la main.
      if (d < 0 ? el.scrollLeft <= 0 : el.scrollLeft + el.clientWidth >= el.scrollWidth - 1) return
      e.preventDefault()
      el.scrollLeft += d
    }
    let x = 0
    let from = 0
    let pulled = false
    const move = (e: PointerEvent) => {
      if (!pulled && Math.abs(e.clientX - x) < 6) return
      pulled = true
      el.classList.add('pulled')
      el.scrollLeft = from + x - e.clientX
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      el.classList.remove('pulled')
      setTimeout(() => (pulled = false))
    }
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button) return
      x = e.clientX
      from = el.scrollLeft
      pulled = false
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', up)
    }
    // Tirer la rangée ne doit pas choisir le thème sous la souris.
    const click = (e: MouseEvent) => pulled && (e.preventDefault(), e.stopPropagation())
    const drag = (e: Event) => e.preventDefault()
    el.addEventListener('scroll', look, { passive: true })
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('pointerdown', down)
    el.addEventListener('click', click, true)
    el.addEventListener('dragstart', drag)
    const ro = new ResizeObserver(look)
    ro.observe(el)
    if (el.lastElementChild) ro.observe(el.lastElementChild)
    return () => {
      up()
      ro.disconnect()
      el.removeEventListener('scroll', look)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('click', click, true)
      el.removeEventListener('dragstart', drag)
    }
  }, [])

  useEffect(() => {
    const el = box.current!
    const on = el.querySelector<HTMLElement>('.on')
    if (!on) return
    const a = on.getBoundingClientRect()
    const b = el.getBoundingClientRect()
    el.scrollTo({ left: el.scrollLeft + a.left - b.left - (b.width - a.width) / 2, behavior: 'smooth' })
  }, [follow])

  const go = (n: number) => box.current?.scrollBy({ left: n * box.current.clientWidth * 0.7, behavior: 'smooth' })
  return (
    <div className={`scroll-row ${edge.left ? 'more-left' : ''} ${edge.right ? 'more-right' : ''}`}>
      {edge.left && <button className="row-arrow left" aria-label="Thèmes précédents" onClick={() => go(-1)}><Icon name="back" size={18} /></button>}
      <div ref={box} className={className}>{children}</div>
      {edge.right && <button className="row-arrow right" aria-label="Thèmes suivants" onClick={() => go(1)}><Icon name="back" size={18} /></button>}
    </div>
  )
}
