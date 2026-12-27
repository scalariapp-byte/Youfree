import { isMac } from '../lib/nativeFetch'
import { useEffect, useState } from 'react'
import { Sheet } from './Sheet'
import { Icon } from './Icon'
import { AddToPlaylist } from './AddToPlaylist'
import { lastTime } from '../lib/extras'
import { recognizeSong } from '../lib/device'
import type { PlaylistTrack } from '../lib/storage'

const inner = () => import('../lib/innertube')
const player = () => import('../lib/music')

interface Found {
  title: string
  artist: string
  source: string
  videoId?: string
  thumb?: string
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const toast = (detail: string) => window.dispatchEvent(new CustomEvent('youfree:toast', { detail }))
const clean = (s: string) => s.replace(/\s*[([](official|officiel|clip|lyrics?|paroles|audio|video|vidéo|hd|4k|visualizer)[^)\]]*[)\]]/gi, '').replace(/\s+/g, ' ').trim()

/** Tracklist horodatée dans la description : le titre qui joue à l'instant t. */
export function trackAt(desc: string, t: number): { title: string; artist: string; start: number } | null {
  const rows: { start: number; text: string }[] = []
  for (const raw of desc.split(/\r?\n/)) {
    // Même protection que les chapitres : pas de gel sur une description piégée.
    const line = raw.replace(/\s+/g, ' ').trim()
    if (line.length > 200) continue
    const m = line.match(/^\s*[([]?((?:\d{1,2}:)?\d{1,2}:\d{2})[)\]]?\s*[-–—:|·•.]?\s*(.+?)\s*$/) ?? line.match(/^\s*(?:\d+[.)]\s*)?(.+?)\s*[-–—:|]?\s*[([]?((?:\d{1,2}:)?\d{1,2}:\d{2})[)\]]?\s*$/)
    if (!m) continue
    const [ts, text] = /\d:\d{2}$/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]]
    if (!text || text.length > 120) continue
    rows.push({ start: ts.split(':').reduce((a, x) => a * 60 + Number(x), 0), text: text.replace(/^\d+[.)]\s*/, '') })
  }
  if (rows.length < 2) return null
  rows.sort((a, b) => a.start - b.start)
  let cur = rows[0]
  for (const r of rows) if (r.start <= t + 1) cur = r
  if (cur.start > t + 1) return null
  const [a, b] = cur.text.split(/\s[-–—]\s/)
  return b ? { artist: a.trim(), title: clean(b), start: cur.start } : { artist: '', title: clean(cur.text), start: cur.start }
}

/** « Musique : Titre - Artiste », « 🎵 … », « Song: … » dans la description. */
export function musicLines(desc: string): Found[] {
  const out: Found[] = []
  for (const raw of desc.split(/\r?\n/)) {
    // Même protection que les chapitres : pas de gel sur une description piégée.
    const line = raw.replace(/\s+/g, ' ').trim()
    if (line.length > 200) continue
    const m = line.match(/^\s*(?:[♪♫🎵🎶]+|(?:music|musique|song|chanson|son|track|titre|soundtrack|bgm|música|musica)\s*(?:by|par|:|-|–))\s*:?\s*(.{3,120})$/i)
    if (!m) continue
    const text = m[1].replace(/https?:\/\/\S+/g, '').trim()
    if (!text) continue
    const by = text.match(/^(.+?)\s+(?:by|par|de)\s+(.+)$/i)
    const [a, b] = text.split(/\s[-–—]\s/)
    if (by) out.push({ title: clean(by[1]), artist: by[2].trim(), source: 'Description' })
    else if (b) out.push({ title: clean(b), artist: a.trim(), source: 'Description' })
    else out.push({ title: clean(text), artist: '', source: 'Description' })
  }
  return out.slice(0, 5)
}

/** Trouver la musique d'une vidéo ou d'un Short, au moment précis où on en est. */
export function MusicFinder({ video, isShort, open, onClose }: { video: { id: string; title: string; channelTitle?: string; description?: string }; isShort?: boolean; open: boolean; onClose: () => void }) {
  const [items, setItems] = useState<Found[] | null>(null)
  const [at, setAt] = useState(0)
  const [pl, setPl] = useState<PlaylistTrack | null>(null)
  const [busy, setBusy] = useState('')

  useEffect(() => {
    if (!open) return
    let ok = true
    const t = lastTime[video.id] ?? 0
    setAt(t)
    setItems(null)
    ;(async () => {
      const m = await inner()
      const [hints, desc] = await Promise.all([
        m.videoMusic(video.id, isShort).catch(() => []),
        video.description ? Promise.resolve(video.description) : m.video(video.id).then((v) => v.description ?? '', () => ''),
      ])
      const list: Found[] = []
      const now = trackAt(desc, t)
      if (now) list.push({ title: now.title, artist: now.artist, source: `Tracklist · à ${fmt(now.start)}` })
      for (const h of hints) list.push({ title: h.title, artist: h.artist, source: h.source, videoId: h.videoId })
      list.push(...musicLines(desc))
      // Titre au format « Artiste - Titre » (clips, lyrics, Shorts de musique).
      const [a, b] = video.title.split(/\s[-–—]\s/)
      if (b && a.length < 60) list.push({ title: clean(b.split('|')[0]), artist: a.trim(), source: 'Titre de la vidéo' })
      const seen = new Set<string>()
      const uniq = list.filter((f) => {
        const k = `${f.title}|${f.artist}`.toLowerCase()
        return f.title && !seen.has(k) && (seen.add(k), true)
      })
      if (ok) setItems(uniq)
    })()
    return () => {
      ok = false
    }
  }, [open, video.id, video.description, video.title, isShort])

  // Retrouve le vrai morceau (YouTube Music) pour l'écouter ou le ranger.
  const resolve = async (f: Found) => {
    const m = await inner()
    const res = await m.musicSearch(`${f.artist} ${f.title}`.trim())
    if (res.length) return res[0]
    if (f.videoId) return { id: f.videoId, title: f.title, artist: f.artist, thumbnail: `https://i.ytimg.com/vi/${f.videoId}/hqdefault.jpg` }
    throw new Error('Morceau introuvable sur YouTube Music')
  }
  const run = async (f: Found, what: 'play' | 'add') => {
    setBusy(`${what}:${f.title}`)
    try {
      const tr = await resolve(f)
      if (what === 'play') {
        ;(await player()).playTracks([tr], 0)
        toast(`Lecture : ${tr.title}`)
      } else setPl({ id: tr.id, title: tr.title, artist: tr.artist, thumbnail: tr.thumbnail })
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <Sheet open={open} onClose={onClose} title="Quelle est cette musique ?">
        <div className="mf">
          <p className="mf-at">
            <Icon name="clock" size={16} /> À {fmt(at)} dans « {video.title.slice(0, 60)} »
          </p>
          {items === null && <p className="mf-empty">Recherche…</p>}
          {items?.length === 0 && <p className="mf-empty">Aucun titre indiqué par YouTube pour cette vidéo.{!isMac && ' Essaie la reconnaissance ci-dessous.'}</p>}
          {items?.map((f) => (
            <div className="mf-row" key={f.title + f.artist}>
              <div className="mf-txt">
                <b>{f.title}</b>
                <span>{f.artist || 'Artiste inconnu'}</span>
                <small>{f.source}</small>
              </div>
              <button className="pill" disabled={!!busy} onClick={() => run(f, 'play')}>
                <Icon name="play" size={16} /> {busy === `play:${f.title}` ? '…' : 'Écouter'}
              </button>
              <button className="pill" disabled={!!busy} onClick={() => run(f, 'add')} aria-label="Ajouter à une playlist">
                <Icon name="plus" size={16} /> {busy === `add:${f.title}` ? '…' : 'Playlist'}
              </button>
            </div>
          ))}
          {!isMac && <button
            className="mf-listen"
            onClick={() =>
              recognizeSong().then(
                () => toast('Laisse jouer le son près du micro…'),
                (e) => toast((e as Error).message),
              )
            }
          >
            <Icon name="volume" size={18} /> Reconnaître au son (Google / Shazam)
          </button>}
        </div>
      </Sheet>
      <AddToPlaylist track={pl} open={!!pl} onClose={() => setPl(null)} />
    </>
  )
}
