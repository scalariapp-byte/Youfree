// Recherche vocale : dictée native d'Android, ou reconnaissance vocale du navigateur.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { isMac } from './nativeFetch'

const Native = registerPlugin<{ listen(o: { lang?: string; prompt?: string }): Promise<{ text: string }> }>('VoiceSearch')

type SR = { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: (e: { error: string }) => void; onend: () => void; start(): void }

export function voiceAvailable() {
  // Sur Mac, la dictée du système (touche micro) marche dans tous les champs.
  if (isMac) return false
  const w = window as unknown as Record<string, unknown>
  return Capacitor.isNativePlatform() || !!(w.SpeechRecognition || w.webkitSpeechRecognition)
}

/** Renvoie le texte dicté, '' si annulé. */
export async function listen(): Promise<string> {
  const lang = navigator.language || 'fr-FR'
  if (Capacitor.isNativePlatform()) {
    try {
      return (await Native.listen({ lang, prompt: 'Que voulez-vous regarder ?' })).text.trim()
    } catch (e) {
      if ((e as Error).message === 'CANCELLED') return ''
      throw e
    }
  }
  const w = window as unknown as Record<string, new () => SR>
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition
  if (!Ctor) throw new Error('Recherche vocale indisponible')
  return new Promise((res, rej) => {
    const r = new Ctor()
    let text = ''
    r.lang = lang
    r.interimResults = false
    r.onresult = (e) => (text = e.results[0]?.[0]?.transcript ?? '')
    r.onerror = (e) => (e.error === 'no-speech' || e.error === 'aborted' ? res('') : rej(new Error(e.error)))
    r.onend = () => res(text.trim())
    r.start()
  })
}
