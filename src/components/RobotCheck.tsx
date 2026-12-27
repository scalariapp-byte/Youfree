import { DEVICE } from '../lib/nativeFetch'
import { useSyncExternalStore } from 'react'
import { botState, onBotState, verifyHuman } from '../lib/potoken'
import { saveSettings, useSettings } from '../lib/storage'

/** Bouton « Je ne suis pas un robot » : vérification YouTube passée par l'appli. */
export function RobotCheck({ compact = false }: { compact?: boolean }) {
  const st = useSyncExternalStore(onBotState, botState)
  const { antiBot } = useSettings()
  if (compact && st.status === 'ok') return null
  return (
    <div className={`robot-check ${st.status}`}>
      <div className="robot-row">
        <span className="robot-box" aria-hidden>
          {st.status === 'ok' ? '✓' : st.status === 'checking' ? <span className="spinner small" /> : ''}
        </span>
        <span className="sm-text">
          <strong>Je ne suis pas un robot</strong>
          <small>
            {st.message ||
              `YouTube vérifie que c’est un vrai ${DEVICE}. Touche pour lancer la vérification : elle débloque musique, téléchargements et meilleures qualités.`}
          </small>
        </span>
        <button className="btn" disabled={st.status === 'checking'} onClick={() => (antiBot === false && saveSettings({ antiBot: true }), verifyHuman(true))}>
          {st.status === 'ok' ? 'Revérifier' : st.status === 'checking' ? '…' : 'Vérifier'}
        </button>
      </div>
    </div>
  )
}
