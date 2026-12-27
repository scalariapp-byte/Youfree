import { DEVICE } from '../lib/nativeFetch'
import { useState } from 'react'
import { Icon } from './Icon'
import { removeOffline, saveOffline, useOffline } from '../lib/offline'
import type { Track } from '../lib/innertube'

export /** Bouton hors ligne d'un titre : télécharger, progression, ou enregistré (toucher pour retirer). */
function OfflineBtn({ t }: { t: Track }) {
  const off = useOffline()
  const p = off.progress[t.id]
  const [err, setErr] = useState('')
  if (p !== undefined) return <span className="dl-pct">{p}%</span>
  if (off.saved[t.id])
    return (
      <button className="icon-btn small on" onClick={() => confirm(`Retirer ce titre du ${DEVICE} ?`) && removeOffline(t.id)} aria-label="Enregistré hors ligne">
        <Icon name="check" size={18} />
      </button>
    )
  return (
    <button className="icon-btn small" title={err} onClick={() => saveOffline(t).then(() => window.dispatchEvent(new CustomEvent('youfree:toast', { detail: `« ${t.title} » enregistré sur le ${DEVICE}` })), (e) => (setErr(e.message), window.dispatchEvent(new CustomEvent('youfree:toast', { detail: e.message }))))} aria-label="Télécharger pour écouter hors ligne">
      <Icon name="download" size={18} />
    </button>
  )
}

