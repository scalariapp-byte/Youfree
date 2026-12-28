import { useEffect, useState, type DependencyList } from 'react'

// Cache « instantané » : on affiche tout de suite la dernière réponse connue (mémoire,
// puis localStorage après un redémarrage), et on rafraîchit en arrière-plan si elle a vieilli.
const mem = new Map<string, { at: number; data: unknown }>()
const pending = new Map<string, Promise<unknown>>()
const LS = 'youfree:cache:'
const FRESH = 3 * 60_000
const WEEK = 7 * 86400_000
/** Avant cette ouverture de l'appli : montré tout de suite, mais toujours relu. */
const BOOT = Date.now()
const isFresh = (at: number) => at >= BOOT && Date.now() - at < FRESH

function load(key: string) {
  const m = mem.get(key)
  if (m) return m
  try {
    const raw = localStorage.getItem(LS + key)
    if (raw) {
      const v = JSON.parse(raw)
      if (!v || !Number.isFinite(v.at) || !('data' in v) || Date.now() - v.at > WEEK) return undefined
      // « Page suivante » d'une ouverture précédente : ce repère ne vaut plus rien.
      if (v.at < BOOT && v.data && typeof v.data === 'object' && 'next' in v.data) delete v.data.next
      mem.set(key, v)
      return v as { at: number; data: unknown }
    }
  } catch {
    /* ignore */
  }
  return undefined
}

const MAX_ENTRIES = 80

function store(key: string, data: unknown) {
  const v = { at: Date.now(), data }
  mem.set(key, v)
  if (mem.size > MAX_ENTRIES) mem.delete(mem.keys().next().value!)
  try {
    // Cache disque plafonné : on supprime les entrées les plus anciennes.
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(LS))
    if (keys.length >= MAX_ENTRIES) {
      keys
        .map((k) => [k, JSON.parse(localStorage.getItem(k) || '{"at":0}').at as number] as const)
        .sort((a, b) => a[1] - b[1])
        .slice(0, keys.length - MAX_ENTRIES + 10)
        .forEach(([k]) => localStorage.removeItem(k))
    }
    localStorage.setItem(LS + key, JSON.stringify(v))
  } catch {
    clearStored('')
  }
}

function clearStored(prefix: string) {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(LS + prefix))
      .forEach((k) => localStorage.removeItem(k))
  } catch {
    // Le cache en mémoire reste utilisable même sans accès au stockage.
  }
}

export function fetchCached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const current = pending.get(key)
  if (current) return current as Promise<T>
  // Une réponse en vol ne doit ni remplir un cache invalidé ni retirer sa remplaçante.
  const request: Promise<T> = Promise.resolve().then(fn).then((data) => {
    if (pending.get(key) === request) store(key, data)
    return data
  }).finally(() => {
    if (pending.get(key) === request) pending.delete(key)
  })
  pending.set(key, request)
  return request
}

/** Précharge une donnée (ex. au toucher d'une vignette) pour que la page s'ouvre instantanément. */
export function prefetch<T>(key: string, fn: () => Promise<T>) {
  const c = load(key)
  if (!c || !isFresh(c.at)) fetchCached(key, fn).catch(() => {})
}
/** Déjà connu par la liste (titre, chaîne…) : affiché pendant que la page complète arrive. */
export function seedCache(key: string, data: unknown) {
  if (!load(key)) mem.set(key, { at: 0, data })
}
/** À relire à la prochaine lecture (l'ancien reste affiché en attendant). */
export function expire(key: string) {
  pending.delete(key)
  const c = load(key)
  if (c) mem.set(key, { ...c, at: 0 })
}
/** Contenu supprimé : ne doit plus réapparaître. */
export function forget(prefix: string) {
  for (const k of [...mem.keys()]) if (k.startsWith(prefix)) mem.delete(k)
  for (const k of pending.keys()) if (k.startsWith(prefix)) pending.delete(k)
  clearStored(prefix)
}

export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList, key?: string) {
  const initial = key ? (load(key)?.data as T | undefined) : undefined
  const [state, setState] = useState<{ data?: T; error?: Error; /** Relecture ratée : `data` date de la dernière fois. */ old?: Error; loading: boolean; key?: string }>({ data: initial, loading: !initial, key })
  useEffect(() => {
    let alive = true
    const cached = key ? load(key) : undefined
    if (cached) setState({ data: cached.data as T, loading: false, key })
    else setState((s) => ({ data: key ? undefined : s.data, loading: true, key }))
    if (cached && isFresh(cached.at)) return
    ;(key ? fetchCached(key, fn) : Promise.resolve().then(fn)).then(
      (data) => alive && setState({ data, loading: false, key }),
      (error) => alive && setState(cached ? { data: cached.data as T, old: error, loading: false, key } : { error, loading: false, key }),
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ...deps])
  // Clé changée, effet pas encore passé : on ne montre pas la chaîne ou la vidéo précédente.
  return state.key === key ? state : { data: initial, loading: !initial, error: undefined, old: undefined }
}
