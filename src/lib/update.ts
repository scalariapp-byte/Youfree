// Vérification des mises à jour : automatique (si activée) ou manuelle depuis les paramètres.
import { useSyncExternalStore } from 'react'
import { registerPlugin } from '@capacitor/core'
import { localFetch, isMac, isNative } from './nativeFetch'
import { getSettings } from './storage'
import { toast } from './toast'

export const BUILD = Number(import.meta.env.VITE_BUILD ?? 0)
const TAG = isMac ? 'macos-latest' : 'android-latest'
const API = `https://api.github.com/repos/scalariapp-byte/Youfree/releases/tags/${TAG}`
const FILES = `https://github.com/scalariapp-byte/Youfree/releases/download/${TAG}`
/** Fichier d'installation de cet appareil. */
export const APK = `${FILES}/${isMac ? 'Ecrin-mac.dmg' : 'youfree.apk'}`

let state = { latest: 0, notes: '', checking: false, checkedAt: 0, error: '', step: '', failed: false }
const subs = new Set<() => void>()
const set = (p: Partial<typeof state>) => ((state = { ...state, ...p }), subs.forEach((f) => f()))
export const useUpdate = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state)

const VERSION = `${FILES}/version.json`

export async function checkUpdate() {
  if (!isNative()) return set({ error: 'Disponible dans l’application Android' })
  set({ checking: true, error: '' })
  try {
    // Fichier de version publié avec l'APK (pas de limite de requêtes), sinon API GitHub.
    let latest = 0
    let notes = ''
    try {
      const v = JSON.parse(await (await localFetch(`${VERSION}?t=${Date.now()}`)).text())
      latest = Number(v.build) || 0
      notes = String(v.notes ?? '')
    } catch {
      const body = String(JSON.parse(await (await localFetch(`${API}?t=${Date.now()}`, { headers: { Accept: 'application/vnd.github+json' } })).text()).body ?? '')
      latest = Number(body.match(/build\s+(\d+)/i)?.[1] ?? 0)
      notes = (body.split('\n').find((l) => l.startsWith('Nouveautés')) ?? '').replace(/^Nouveautés\s*:\s*/, '')
    }
    if (!latest) throw new Error('réponse vide')
    set({ latest, notes, checkedAt: Date.now() })
  } catch {
    set({ error: 'Vérification impossible (réseau)' })
  } finally {
    set({ checking: false })
  }
}

type MajPlugin = {
  install(): Promise<{ build: number }>
  addListener(e: 'progress', f: (p: { step: 'download' | 'install'; percent: number }) => void): Promise<{ remove(): Promise<void> }>
}
const Maj = registerPlugin<MajPlugin>('Maj')

/** Mac : télécharge, remplace l'appli et la relance (macos/maj.mjs). */
export async function installUpdate() {
  if (state.step) return
  set({ step: 'Préparation…', failed: false })
  const heard = await Maj.addListener('progress', (p) => set({ step: p.step === 'download' ? `${p.percent} %` : 'Installation…' }))
  try {
    await Maj.install()
    set({ step: 'Redémarrage…' })
  } catch (e) {
    set({ step: '', failed: true })
    toast((e as Error)?.message || 'Mise à jour impossible')
  } finally {
    void heard.remove()
  }
}

export function startAutoUpdate() {
  // Automatique : au plus une vérification toutes les 10 minutes.
  const auto = () => getSettings().autoUpdate && Date.now() - state.checkedAt > 10 * 60_000 && !state.checking && checkUpdate()
  auto()
  document.addEventListener('visibilitychange', () => !document.hidden && auto())
  setInterval(auto, 30 * 60_000)
}
