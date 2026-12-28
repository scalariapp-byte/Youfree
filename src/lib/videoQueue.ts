// File de téléchargement des vidéos (films, saisons) : une à la fois, reprise à la réouverture de l'appli.
import { useSyncExternalStore } from 'react'
import { download, listQualities, stopDownload } from './download'
import { DEVICE, isNative } from './nativeFetch'
import { onMobileData } from './offline'
import { log } from './log'

interface Item {
  id: string
  title: string
  height: number
}
export interface VideoQueue {
  list: Item[]
  total: number
  fails: number
  /** Demandée en Wi-Fi : elle attend le Wi-Fi. */
  wifi: boolean
}
export interface VideoQueueState extends VideoQueue {
  p: number
  step: string
  /** En pause : pourquoi. Vide : en cours. */
  why: string
}
const KEY = 'youfree:videoQueue'
const DONE = 'youfree:videoDone'
let queue: VideoQueue | null = null
let p = 0
let step = ''
let why = ''
let turn = 0
let running = false
let shown: VideoQueueState | null = null
let done: Record<string, number> = (() => {
  try {
    const d = JSON.parse(localStorage.getItem(DONE) || '{}')
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {}
  } catch {
    return {}
  }
})()
const subs = new Set<() => void>()
const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f))
const tell = (detail: string) => void window.dispatchEvent(new CustomEvent('youfree:toast', { detail }))
function show() {
  shown = queue ? { ...queue, p, step, why } : null
  subs.forEach((f) => f())
}
function keep() {
  try {
    if (queue) localStorage.setItem(KEY, JSON.stringify(queue))
    else localStorage.removeItem(KEY)
    localStorage.setItem(DONE, JSON.stringify(done))
  } catch {
    /* stockage plein : la file continue tant que l'appli est ouverte */
  }
}
export const useVideoQueue = () => useSyncExternalStore(sub, () => shown)
export const useDownloaded = () => useSyncExternalStore(sub, () => done)

/** Taille approximative, en Go (débits habituels de YouTube). */
export const roughSize = (seconds: number, height: number) => (seconds * (height >= 1080 ? 2.6 : height >= 720 ? 1.4 : height >= 480 ? 0.75 : 0.45)) / 8 / 1000

export function queueVideos(videos: { id: string; title: string }[], height: number) {
  if (!isNative()) return tell('Téléchargement possible seulement dans l’application')
  const have = new Set(queue?.list.map((x) => x.id))
  const add = videos.filter((v) => !have.has(v.id)).map((v) => ({ id: v.id, title: v.title, height }))
  if (!add.length) return
  const wifi = !onMobileData()
  queue = queue ? { list: [...queue.list, ...add], total: queue.total + add.length, fails: queue.fails, wifi: queue.wifi && wifi } : { list: add, total: add.length, fails: 0, wifi }
  keep()
  show()
  void resumeVideos()
}
function pause(reason: string) {
  why = reason
  running = false
  turn++
  p = 0
  stopDownload()
  show()
}
export const pauseVideos = () => queue && pause('En pause')
export function cancelVideos() {
  queue = null
  pause('')
  keep()
  show()
}
export async function resumeVideos() {
  if (running || !queue) return
  if (!navigator.onLine) return pause('Pas de connexion internet')
  if (queue.wifi && onMobileData()) return pause('En attente du Wi-Fi')
  running = true
  why = ''
  const me = ++turn
  let last = ''
  while (me === turn && queue?.list.length) {
    const it: Item = queue.list[0]
    p = 0
    step = 'Préparation'
    show()
    let error = ''
    try {
      const all = await listQualities(it.id)
      if (me !== turn) return
      // La qualité demandée, sinon la meilleure en dessous, sinon la plus petite.
      const q = all.find((x) => x.height <= it.height) ?? all[all.length - 1]
      await download(it.id, it.title, q, (n, s) => {
        if (me !== turn) return
        p = n
        step = s
        show()
      })
    } catch (e) {
      error = (e as Error).message
    }
    if (me !== turn || !queue) return
    if (error) {
      log('file vidéo', `${it.id} : ${error}`)
      // La vidéo n'y est pour rien : elle reste dans la file, en pause.
      if (!navigator.onLine) return pause('Pas de connexion internet')
      if (/ENOSPC|No space/i.test(error)) return pause(`Mémoire du ${DEVICE} pleine`)
      if (/dossier/i.test(error)) return pause('Le dossier choisi n’est plus accessible')
      last = error
    } else done = { ...done, [it.id]: Date.now() }
    queue = { ...queue, list: queue.list.filter((x) => x.id !== it.id), fails: queue.fails + (error ? 1 : 0) }
    keep()
    if (queue.list.length && queue.wifi && onMobileData()) return pause('En attente du Wi-Fi')
  }
  if (me !== turn || !queue) return
  running = false
  const { total, fails } = queue
  queue = null
  keep()
  show()
  const ok = total - fails
  tell(fails ? `${fails} vidéo${fails > 1 ? 's' : ''} non téléchargée${fails > 1 ? 's' : ''} : ${last}` : `${ok} vidéo${ok > 1 ? 's' : ''} enregistrée${ok > 1 ? 's' : ''} sur le ${DEVICE}`)
}
/** À l'ouverture de l'appli : la file coupée reprend (la vidéo en cours repart du début). */
export async function startVideoQueue() {
  if (!isNative() || queue) return
  try {
    const q = JSON.parse(localStorage.getItem(KEY) || 'null') as VideoQueue | null
    const list = (Array.isArray(q?.list) ? q.list : []).filter((x) => /^[\w-]{11}$/.test(x?.id ?? '') && typeof x.title === 'string' && x.height > 0)
    if (!list.length) return
    queue = { list, total: Math.max(Number(q!.total) || 0, list.length), fails: Number(q!.fails) || 0, wifi: q!.wifi !== false }
  } catch {
    return
  }
  show()
  await resumeVideos()
}
const back = () => {
  if (queue && !running && (why === 'Pas de connexion internet' || why === 'En attente du Wi-Fi')) void resumeVideos()
}
window.addEventListener('online', back)
;(navigator as { connection?: EventTarget }).connection?.addEventListener?.('change', back)
