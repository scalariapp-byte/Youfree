import { useEffect, useRef, useState } from 'react'
import type { Video } from './youtube'

type Page = { videos: Video[]; next?: string }

/** Pages suivantes d'une liste. `key` change (autre chaîne, autre pays) : on repart de zéro ; jamais deux fois la même vidéo. */
export function usePages(key: string, first: Page | undefined, load: (next: string) => Promise<Page>) {
  const [extra, setExtra] = useState<{ key: string; videos: Video[]; next?: string }>({ key, videos: [] })
  const now = useRef(key)
  useEffect(() => void (now.current = key), [key])
  const mine = extra.key === key ? extra : { key, videos: [] as Video[], next: undefined }
  const next = mine.next ?? first?.next
  const more = async () => {
    if (!next) return
    const r = await load(next)
    if (now.current !== key) return
    setExtra((e) => ({ key, videos: [...(e.key === key ? e.videos : []), ...r.videos], next: r.next && r.next !== next ? r.next : '' }))
  }
  const videos = [...new Map([...(first?.videos ?? []), ...mine.videos].map((v) => [v.id, v])).values()]
  return { videos, next, more }
}
