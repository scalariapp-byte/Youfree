// Abonnements, J'aime, « Plus tard » et playlists : l'appli suit le compte YouTube connecté.
// - YouTube → appli : tout seul, à la connexion puis de temps en temps ; ajouts et retraits compris ;
// - appli → YouTube : seulement quand l'utilisateur le demande (« Envoyer », « Tout supprimer »).
import { useSyncExternalStore } from 'react'
import { accountNow, readSubs, withAccount, YtError, ytPlaylists } from './google'
import { getLiked, getLocalSubs, getPlaylists, getSettings, getWatchLater, replaceList, saveSettings, updatePlaylist, upsertPlaylist, type LocalChannel, type LocalPlaylist, type PlaylistTrack, type StoredVideo } from './storage'
import { cancelLikes, likeBase, likesWaiting, setLikeBase } from './likes'
import { toast } from './toast'
import { forget } from './useAsync'

export type Kind = 'subs' | 'likes' | 'lists'
/** Ce que YouTube contenait à la dernière lecture : sépare « ajouté là-bas » de « retiré ici ». */
interface Base {
  who: string
  at: number
  subs: string[]
  later: string[]
  lists: Record<string, string[]>
}
interface Job {
  who: string
  act: 'wipe' | 'send'
  kind: Kind
  ids: string[]
  done: number
  failed: number
  tried: string[]
}
interface Undo {
  subs?: LocalChannel[]
  likes?: StoredVideo[]
  lists?: LocalPlaylist[]
}
const load = <T extends object>(k: string, d: T): T => {
  try {
    const v = JSON.parse(localStorage.getItem('youfree:' + k) || 'null')
    return v && typeof v === 'object' && Array.isArray(v) === Array.isArray(d) ? { ...d, ...v } : d
  } catch {
    return d
  }
}
const save = (k: string, v: unknown) => {
  try {
    localStorage.setItem('youfree:' + k, JSON.stringify(v))
  } catch {
    /* stockage plein : la synchro recommencera */
  }
}
const EMPTY: Base = { who: '', at: 0, subs: [], later: [], lists: {} }
let base = load('sync', EMPTY)
let undo: Undo = load('undo', {} as Undo)
let jobs: Job[] = Object.values(load('jobs', {} as Record<string, Job>)).filter((j) => j && Array.isArray(j.ids) && Array.isArray(j.tried))
let busy = false
let paused = ''
let running = false

interface State {
  busy: boolean
  at: number
  job: Job | null
  paused: string
  undo: Undo
}
const snap = (): State => ({ busy, at: base.at, job: jobs[0] ?? null, paused, undo })
let state = snap()
const subs = new Set<() => void>()
const emit = () => {
  state = snap()
  subs.forEach((f) => f())
}
export const useSync = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  )
const setBase = (b: Partial<Base>) => save('sync', (base = { ...base, ...b }))
const setJobs = (j: Job[]) => (save('jobs', { ...(jobs = j) }), emit())
const whoNow = () => {
  const a = accountNow()
  const who = a?.mode === 'web' && !a.expired ? a.channelId || a.handle || a.name : ''
  // Identifiant de la chaîne trouvé après coup : c'est toujours le même compte.
  if (who && a?.channelId) {
    const was = (w: string) => !!w && w !== who && (w === a.handle || (!a.handle && w === a.name))
    if (was(base.who)) setBase({ who })
    if (jobs.some((j) => was(j.who))) jobs = jobs.map((j) => (was(j.who) ? { ...j, who } : j))
  }
  return who
}

/**
 * Trois listes comparées : la dernière lecture de YouTube, YouTube maintenant, l'appli.
 * Retiré dans l'appli : ne revient pas. Retiré sur YouTube : part aussi d'ici, sauf si la lecture est incomplète ou vide.
 */
export function merge(was: string[], remote: string[], before: string[], now: string[], complete: boolean) {
  const w = new Set(was), r = new Set(remote), b = new Set(before), n = new Set(now)
  const drop = complete && remote.length ? now.filter((id) => w.has(id) && b.has(id) && !r.has(id)) : []
  return {
    add: new Set(remote.filter((id) => !n.has(id) && !w.has(id) && !b.has(id))),
    // Gros retrait d'un coup : plus souvent une lecture ratée qu'un choix. On garde, « Tout supprimer » est là pour ça.
    drop: new Set(drop.length > Math.max(20, now.length * 0.3) ? [] : drop),
  }
}
const ids = (l: { id: string }[]) => l.map((x) => x.id)
const video = (v: StoredVideo): StoredVideo => ({ id: v.id, title: v.title, channelId: v.channelId, channelTitle: v.channelTitle, thumbnail: v.thumbnail, durationSec: v.durationSec })
const track = (v: StoredVideo): PlaylistTrack => ({ id: v.id, title: v.title, artist: v.channelTitle, thumbnail: v.thumbnail })
const full = async (id: string, max?: number) => (await import('./innertube')).playlistFull(id, max)

export interface Report {
  subs: number
  likes: number
  lists: number
}
/** Reprend le contenu du compte YouTube. Une partie illisible n'empêche pas les autres. */
export async function sync(): Promise<Report> {
  const who = whoNow()
  if (!who) throw new Error('Connecte d’abord ton compte YouTube')
  if (busy) throw new Error('Synchronisation déjà en cours')
  // Opérations d'un autre compte : elles ne reprendront pas ici.
  if (jobs.some((j) => j.who !== who)) setJobs(jobs.filter((j) => j.who === who))
  if (jobs.length) throw new Error('Attends la fin de l’opération en cours')
  if (base.who !== who) setBase({ ...EMPTY, who })
  busy = true
  emit()
  const got: Report = { subs: 0, likes: 0, lists: 0 }
  let failure: unknown
  let read = 0
  // Compte changé ou suppression lancée pendant la lecture : ce résultat ne vaut plus.
  const stale = () => whoNow() !== who || jobs.length > 0
  const part = async (f: () => Promise<void>) => {
    if (stale()) return
    try {
      await f()
      read++
    } catch (e) {
      failure = e
    }
  }
  try {
    await part(async () => {
      const before = ids(getLocalSubs())
      const { list, complete } = await readSubs()
      if (stale()) return
      const m = merge(base.subs, ids(list), before, ids(getLocalSubs()), complete)
      const fresh = new Map(list.map((c) => [c.id, c]))
      if (m.add.size || m.drop.size) replaceList('subs', [...getLocalSubs().filter((c) => !m.drop.has(c.id)).map((c) => fresh.get(c.id) ?? c), ...list.filter((c) => m.add.has(c.id))])
      if (m.drop.size) saveSettings({ notifyChannels: getSettings().notifyChannels.filter((x) => !m.drop.has(x)) })
      setBase({ subs: complete ? ids(list) : [...new Set([...base.subs, ...ids(list)])] })
      got.subs = list.length
    })
    await part(async () => {
      const before = ids(getLiked()), was = likeBase()
      const r = await full('LL', 2000)
      if (stale()) return
      const wait = new Set(likesWaiting())
      const m = merge(was, ids(r.videos), before, ids(getLiked()), r.complete)
      const add = r.videos.filter((v) => m.add.has(v.id) && !wait.has(v.id)).map(video)
      const keep = getLiked().filter((v) => !m.drop.has(v.id) || wait.has(v.id))
      if (add.length || keep.length !== getLiked().length) replaceList('liked', [...add, ...keep])
      setLikeBase(r.complete ? ids(r.videos) : [...new Set([...ids(r.videos), ...was])])
      got.likes = r.videos.length
    })
    await part(async () => {
      const before = ids(getWatchLater())
      const r = await full('WL')
      if (stale()) return
      const m = merge(base.later, ids(r.videos), before, ids(getWatchLater()), r.complete)
      if (m.add.size || m.drop.size) replaceList('watchLater', [...r.videos.filter((v) => m.add.has(v.id)).map(video), ...getWatchLater().filter((v) => !m.drop.has(v.id))])
      setBase({ later: r.complete ? ids(r.videos) : [...new Set([...base.later, ...ids(r.videos)])] })
    })
    await part(async () => {
      const lists = (await ytPlaylists()).filter((p) => p.id !== 'WL').slice(0, 100)
      for (const p of lists) {
        if (stale()) return
        const src = `yt:${p.id}`
        const mine = () => getPlaylists().find((x) => x.src === src)
        const was = base.lists[p.id]
        // Supprimée dans l'appli : elle ne revient pas.
        if (was && !mine()) continue
        const before = ids(mine()?.tracks ?? [])
        const r = await full(p.id).catch(() => null)
        if (!r || stale()) continue
        const m = merge(was ?? [], ids(r.videos), before, ids(mine()?.tracks ?? []), r.complete)
        if (m.drop.size) updatePlaylist(mine()!.id, { tracks: mine()!.tracks.filter((t) => !m.drop.has(t.id)) })
        if (r.videos.length && (m.add.size || !mine())) upsertPlaylist(src, p.title, r.videos.filter((v) => m.add.has(v.id)).map(track))
        setBase({ lists: { ...base.lists, [p.id]: r.complete ? ids(r.videos) : [...new Set([...(was ?? []), ...ids(r.videos)])] } })
        got.lists++
      }
    })
    if (!read && failure) throw failure
    if (whoNow() === who && !failure) setBase({ at: Date.now() })
    import('./log').then((l) => l.log('compte', `Synchro : ${got.subs} abonnements, ${got.likes} J’aime, ${got.lists} playlists${failure ? ` (incomplet : ${(failure as Error).message})` : ''}`))
    return got
  } finally {
    busy = false
    emit()
  }
}
/** Au lancement : reprend une opération coupée, sinon synchronise si la dernière fois date. */
export async function syncIfDue() {
  if (!whoNow()) return
  if (jobs.some((j) => j.who === whoNow())) return void run()
  if (base.who === whoNow() && Date.now() - base.at < 3 * 3600_000) return
  await sync().catch(() => {})
}
/** Oublie ce qui a été retiré dans l'appli : tout ce qui est sur YouTube revient. */
export async function resync() {
  setBase({ subs: [], later: [], lists: {} })
  setLikeBase([])
  return sync()
}

// ---------- Présent dans l'appli, absent de YouTube
export function onlyHere() {
  if (!base.at || base.who !== whoNow()) return { subs: [], likes: [], lists: [] }
  const s = new Set(base.subs), l = new Set([...likeBase(), ...likesWaiting()])
  return {
    subs: ids(getLocalSubs()).filter((id) => /^UC[\w-]{22}$/.test(id) && !s.has(id)),
    likes: ids(getLiked()).filter((id) => !l.has(id)),
    lists: getPlaylists().filter((p) => !p.src && p.tracks.length).map((p) => p.id),
  }
}
export function sendAll() {
  const o = onlyHere()
  const who = whoNow()
  // Les plus anciens d'abord : l'ordre des J'aime est gardé sur YouTube.
  const add = (['subs', 'likes', 'lists'] as Kind[]).filter((k) => o[k].length).map((kind): Job => ({ who, act: 'send', kind, ids: kind === 'likes' ? [...o[kind]].reverse() : o[kind], done: 0, failed: 0, tried: [] }))
  setJobs([...jobs, ...add])
  void run()
}

// ---------- Tout supprimer
const LISTS = { subs: 'subs', likes: 'liked', lists: 'playlists' } as const
const known = (k: Kind) => (k === 'subs' ? base.subs : k === 'likes' ? likeBase() : Object.keys(base.lists))
export const knownOnYouTube = (k: Kind) => (base.who && base.who === whoNow() ? known(k).length : 0)
export function wipe(kind: Kind, onYouTube: boolean) {
  const now = kind === 'subs' ? getLocalSubs() : kind === 'likes' ? getLiked() : getPlaylists()
  // Copie gardée : « Remettre » redonne la liste.
  if (now.length) save('undo', (undo = { ...undo, [kind]: now }))
  const who = whoNow()
  const linked = !!who && base.who === who
  const first = known(kind)
  if (kind === 'subs') saveSettings({ notifyChannels: [] })
  if (kind === 'likes') cancelLikes()
  replaceList(LISTS[kind], [])
  if (onYouTube && who) {
    forget('yt:')
    if (!linked) setBase({ ...EMPTY, who })
    setJobs([...jobs.filter((j) => j.kind !== kind), { who, act: 'wipe', kind, ids: linked ? [...first] : [], done: 0, failed: 0, tried: [] }])
    void run()
  } else {
    // YouTube pas encore lu en entier : noté comme déjà vu, pour que la prochaine lecture ne ramène pas ces éléments.
    if (who && !base.at) {
      if (kind === 'subs') setBase({ who, subs: [...new Set([...base.subs, ...ids(now)])] })
      if (kind === 'likes') setLikeBase([...new Set([...likeBase(), ...ids(now)])])
    }
    setJobs(jobs.filter((j) => !(j.kind === kind && j.act === 'send')))
  }
}
export function restore(kind: Kind) {
  const old = undo[kind]
  if (!old) return
  // La suppression en cours sur YouTube s'arrête là.
  setJobs(jobs.filter((j) => !(j.kind === kind && j.act === 'wipe')))
  if (kind === 'lists') {
    const have = new Set(ids(getPlaylists()))
    // Supprimée de YouTube : redevient une playlist de l'appli.
    const back = (old as LocalPlaylist[]).filter((p) => !have.has(p.id)).map((p) => (p.src?.startsWith('yt:') && base.who && !(p.src.slice(3) in base.lists) ? { ...p, src: undefined } : p))
    replaceList('playlists', [...getPlaylists(), ...back])
  } else if (kind === 'likes') {
    const have = new Set(ids(getLiked()))
    replaceList('liked', [...getLiked(), ...(old as StoredVideo[]).filter((x) => !have.has(x.id))])
  } else {
    const have = new Set(ids(getLocalSubs()))
    replaceList('subs', [...getLocalSubs(), ...(old as LocalChannel[]).filter((x) => !have.has(x.id))])
  }
  if (!base.at) {
    if (kind === 'subs') setBase({ subs: [] })
    if (kind === 'likes') setLikeBase([])
  }
  const { [kind]: _gone, ...rest } = undo
  void _gone
  save('undo', (undo = rest))
  emit()
}

// ---------- Opérations longues : une à la fois, doucement, reprises après une coupure
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function remoteIds(kind: Kind) {
  if (kind === 'subs') return ids((await readSubs()).list)
  if (kind === 'likes') return ids((await full('LL', 2000)).videos)
  return ids(await ytPlaylists()).filter((id) => id !== 'WL')
}
/** Repris dans l'appli pendant la suppression (nouveau J'aime, nouvel abonnement) : on n'y touche pas. */
const wanted = (kind: Kind, id: string) => (kind === 'subs' ? getLocalSubs().some((c) => c.id === id) : kind === 'likes' ? getLiked().some((v) => v.id === id) : getPlaylists().some((p) => p.src === `yt:${id}`))
async function one(j: Job, id: string) {
  if (j.act === 'wipe' && wanted(j.kind, id)) return
  const call = (path: string, body: object) => withAccount((y) => y.actions.execute(path, { ...body, parse: false }))
  if (j.act === 'wipe') {
    if (j.kind === 'subs') {
      await withAccount((y) => y.interact.unsubscribe(id))
      setBase({ subs: base.subs.filter((x) => x !== id) })
    } else if (j.kind === 'likes') {
      await call('/like/removelike', { target: { videoId: id } })
      setLikeBase(likeBase().filter((x) => x !== id))
    } else {
      // La mienne est supprimée ; celle d'un autre est seulement retirée de ma liste.
      await call('/playlist/delete', { playlistId: id }).catch((e) => {
        if (isPause(e)) throw e
        return call('/like/removelike', { target: { playlistId: id } })
      })
      const { [id]: _gone, ...rest } = base.lists
      void _gone
      setBase({ lists: rest })
    }
    return
  }
  if (j.kind === 'subs') {
    if (!getLocalSubs().some((c) => c.id === id)) return
    await withAccount((y) => y.interact.subscribe(id))
    setBase({ subs: [...new Set([...base.subs, id])] })
  } else if (j.kind === 'likes') {
    if (!getLiked().some((v) => v.id === id)) return
    await call('/like/like', { target: { videoId: id } })
    setLikeBase([...new Set([id, ...likeBase()])])
  } else {
    const p = getPlaylists().find((x) => x.id === id)
    if (!p || p.src) return
    const all = ids(p.tracks)
    const r = await withAccount((y) => y.playlist.create(p.name, all.slice(0, 100), 'PRIVATE'))
    const made = r.playlist_id
    if (!made) throw new Error('playlist non créée')
    // Reliée tout de suite : une coupure ne la crée pas deux fois.
    updatePlaylist(id, { src: `yt:${made}` })
    setBase({ lists: { ...base.lists, [made]: all.slice(0, 100) } })
    for (let i = 100; i < all.length; i += 100) {
      await withAccount((y) => y.playlist.addVideos(made, all.slice(i, i + 100)))
      setBase({ lists: { ...base.lists, [made]: all.slice(0, i + 100) } })
    }
  }
}
/** Réseau coupé, session refusée, YouTube débordé : on s'arrête sans rien perdre. */
const isPause = (e: unknown) => {
  const s = e instanceof YtError ? e.status : -1
  return s === 0 || s === 401 || s === 409 || s === 429 || s >= 500
}
export async function run() {
  if (running) return
  running = true
  paused = ''
  let refused = 0
  emit()
  try {
    while (jobs.length) {
      // Relue à chaque tour : « Arrêter » ou « Remettre » la retire.
      const j = jobs[0]
      if (j.who !== whoNow()) {
        paused = 'Reconnecte le compte YouTube concerné pour continuer'
        break
      }
      try {
        if (!j.ids.length) {
          // Liste vidée : YouTube est relu, il en reste peut-être.
          const left = j.act === 'wipe' ? (await remoteIds(j.kind)).filter((id) => !j.tried.includes(id) && !wanted(j.kind, id)) : []
          if (jobs[0] !== j) continue
          if (left.length) {
            setJobs([{ ...j, ids: left }, ...jobs.slice(1)])
            continue
          }
          const what = { subs: 'abonnements', likes: 'J’aime', lists: 'playlists' }[j.kind]
          toast(`YouTube : ${j.done} ${what} ${j.act === 'wipe' ? 'supprimés' : 'envoyés'}${j.failed ? `, ${j.failed} refusé${j.failed > 1 ? 's' : ''}` : ''}`)
          forget('yt:')
          setJobs(jobs.slice(1))
          continue
        }
        const id = j.ids[0]
        let ok = 1
        await one(j, id).catch((e) => {
          if (isPause(e)) throw e
          ok = 0
        })
        if (jobs[0] !== j) continue
        setJobs([{ ...j, ids: j.ids.slice(1), tried: [...j.tried, id], done: j.done + ok, failed: j.failed + 1 - ok }, ...jobs.slice(1)])
        refused = ok ? 0 : refused + 1
        // Refus à la chaîne : YouTube freine, insister ne ferait qu'empirer.
        if (refused >= 8) {
          paused = 'YouTube refuse plusieurs demandes de suite, réessaie plus tard'
          break
        }
        await wait(350)
      } catch (e) {
        paused = e instanceof YtError && e.status ? e.message : 'connexion internet coupée'
        break
      }
    }
  } finally {
    running = false
    emit()
  }
}
window.addEventListener('online', () => void syncIfDue())
document.addEventListener('visibilitychange', () => !document.hidden && void syncIfDue())
export const stopJob = () => {
  paused = ''
  setJobs(jobs.slice(1))
  void run()
}
