// Temps d'écran : temps passé chaque jour (dont Shorts), limites, rappel de pause, heure du coucher.
// Profil enfant : filtre famille forcé, réglages verrouillés par un code.
import { getSettings, saveSettings } from './storage'

export interface DayUsage {
  total: number // secondes
  shorts: number
}
const KEY = 'youfree:usage'
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function getUsage(): Record<string, DayUsage> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}
export const today = (): DayUsage => getUsage()[day()] ?? { total: 0, shorts: 0 }

/** 7 derniers jours, du plus ancien au plus récent. */
export function lastWeek() {
  const u = getUsage()
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 864e5)
    return { label: d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', ''), ...(u[day(d)] ?? { total: 0, shorts: 0 }) }
  })
}

export function addUsage(sec: number, shorts: boolean) {
  const u = getUsage()
  const k = day()
  const t = u[k] ?? { total: 0, shorts: 0 }
  t.total += sec
  if (shorts) t.shorts += sec
  u[k] = t
  // Garde 30 jours.
  for (const old of Object.keys(u).sort().slice(0, -30)) delete u[old]
  localStorage.setItem(KEY, JSON.stringify(u))
}

export const fmtDur = (sec: number) => {
  const m = Math.round(sec / 60)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}

/** Minutes supplémentaires accordées aujourd'hui (« Encore 10 min »). */
const BONUS = 'youfree:usageBonus'
export function bonus(kind: 'daily' | 'shorts'): number {
  try {
    const b = JSON.parse(localStorage.getItem(BONUS) || '{}')
    return b.day === day() ? (b[kind] ?? 0) : 0
  } catch {
    return 0
  }
}
export function addBonus(kind: 'daily' | 'shorts', min: number) {
  let b: Record<string, unknown> = {}
  try {
    b = JSON.parse(localStorage.getItem(BONUS) || '{}')
  } catch {
    /* ignore */
  }
  if (b.day !== day()) b = { day: day() }
  b[kind] = ((b[kind] as number) ?? 0) + min
  localStorage.setItem(BONUS, JSON.stringify(b))
}

/** Quelle limite est dépassée maintenant ? */
export function overLimit(onShorts: boolean): 'daily' | 'shorts' | 'bedtime' | null {
  const s = getSettings()
  const t = today()
  if (s.dailyLimit && t.total >= (s.dailyLimit + bonus('daily')) * 60) return 'daily'
  if (onShorts && s.shortsLimit && t.shorts >= (s.shortsLimit + bonus('shorts')) * 60) return 'shorts'
  if (s.bedtime && inBedtime(s.bedtime) && !bonus('daily')) return 'bedtime'
  return null
}

/** Entre l'heure du coucher et 6 h du matin. */
export function inBedtime(hhmm: string, now = new Date()) {
  const [h, m] = hhmm.split(':').map(Number)
  if (Number.isNaN(h)) return false
  const cur = now.getHours() * 60 + now.getMinutes()
  const bed = h * 60 + (m || 0)
  const wake = 6 * 60
  return bed > wake ? cur >= bed || cur < wake : cur >= bed && cur < wake
}

// ---- Code du profil enfant
export async function hashPin(pin: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('youtmusic:' + pin))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
export async function checkPin(pin: string) {
  const { kidPin } = getSettings()
  return !kidPin || (await hashPin(pin)) === kidPin
}
export async function enableKid(pin: string) {
  saveSettings({ kidMode: true, kidPin: await hashPin(pin) })
}
