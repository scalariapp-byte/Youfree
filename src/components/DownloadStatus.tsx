import { cancelQueue, pauseQueue, resumeQueue, useQueue } from '../lib/offline'
import { Icon } from './Icon'

/** Téléchargements en file : avancement, pause, reprise, arrêt. */
export function DownloadStatus() {
  const q = useQueue()
  if (!q) return null
  const done = q.total - q.left
  return (
    <div className="imp-status">
      <div>
        <strong>
          Téléchargement : {done} / {q.total}
        </strong>
        <small>{q.why || 'Garde l’appli ouverte. Fermée, elle reprendra où elle en est.'}</small>
        <i>
          <b style={{ width: `${(done / q.total) * 100}%` }} />
        </i>
      </div>
      <button className="btn small" onClick={() => (q.why ? void resumeQueue() : pauseQueue())}>
        {q.why ? 'Reprendre' : 'Pause'}
      </button>
      <button className="icon-btn small" onClick={() => confirm(`Arrêter ? ${q.left} titre(s) ne seront pas téléchargés.`) && cancelQueue()} aria-label="Arrêter les téléchargements">
        <Icon name="close" size={16} />
      </button>
    </div>
  )
}
