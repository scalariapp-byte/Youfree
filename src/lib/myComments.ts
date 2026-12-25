// Mes commentaires publiés (gardés sur le téléphone) : toujours affichés en haut de la liste.
import { useSyncExternalStore } from 'react'

export interface MyComment {
  text: string
  at: number
  /** Réponse à ce commentaire (sinon commentaire principal). */
  parent?: string
}
const KEY = 'youfree:myComments'
let data: Record<string, MyComment[]> = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') ?? {}
  } catch {
    return {}
  }
})()
const subs = new Set<() => void>()
const EMPTY: MyComment[] = []

export function addMyComment(videoId: string, c: MyComment) {
  data = { ...data, [videoId]: [c, ...(data[videoId] ?? [])].slice(0, 50) }
  // Seulement les 200 dernières vidéos commentées.
  const keys = Object.keys(data)
  if (keys.length > 200) delete data[keys[0]]
  try {
    localStorage.setItem(KEY, JSON.stringify(data))
  } catch {
    /* stockage plein : le commentaire est déjà publié, ce n'est pas un échec */
  }
  subs.forEach((f) => f())
}
export const useMyComments = (videoId: string) =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => data[videoId] ?? EMPTY,
  )
