// Paroles (lrclib.net, gratuit, sans clé) : synchronisées quand elles existent.
import { localFetch } from './nativeFetch'

export interface Lyrics {
  lines: { t: number; text: string }[]
  plain: string
}
const cache = new Map<string, Promise<Lyrics | null>>()

// « Titre (Clip officiel) [Paroles] ft. X » → « Titre »
const clean = (s: string) =>
  s
    .replace(/\s*[([][^)\]]*(officiel|official|clip|video|vidéo|lyrics?|paroles|audio|visualizer|hd|4k|remaster)[^)\]]*[)\]]/gi, '')
    .replace(/\s*(ft\.?|feat\.?)\s.*$/i, '')
    .replace(/\s*\|.*$/, '')
    .trim()

function parseLrc(lrc: string) {
  const out: { t: number; text: string }[] = []
  for (const l of lrc.split(/\r?\n/)) {
    const tags = [...l.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)]
    const text = l.replace(/\[[^\]]*\]/g, '').trim()
    for (const m of tags) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text })
  }
  return out.sort((a, b) => a.t - b.t)
}

export function getLyrics(title: string, artist: string, duration = 0): Promise<Lyrics | null> {
  const key = `${title}|${artist}`
  if (!cache.has(key)) {
    const p = (async () => {
      let t = clean(title)
      let a = artist.replace(/\s*-\s*Topic$/i, '').trim()
      // « Artiste - Titre » dans le titre (vidéos) :
      const dash = t.match(/^(.+?)\s+[-–]\s+(.+)$/)
      if (dash && (!a || dash[1].toLowerCase().includes(a.toLowerCase().split(' ')[0]))) [a, t] = [dash[1], dash[2]]
      const q = new URLSearchParams({ track_name: t, artist_name: a })
      if (duration) q.set('duration', String(Math.round(duration)))
      let j: any = null
      const r = await localFetch(`https://lrclib.net/api/get?${q}`)
      if (r.ok) j = await r.json()
      if (!j?.plainLyrics && !j?.syncedLyrics) {
        const s = await localFetch(`https://lrclib.net/api/search?q=${encodeURIComponent(`${a} ${t}`)}`)
        const list = s.ok ? await s.json() : []
        j = list.find((x: any) => x.syncedLyrics) ?? list[0] ?? null
      }
      if (!j) return null
      return { lines: j.syncedLyrics ? parseLrc(j.syncedLyrics) : [], plain: j.plainLyrics ?? '' }
    })()
    cache.set(key, p)
    p.catch(() => cache.delete(key))
  }
  return cache.get(key)!
}
