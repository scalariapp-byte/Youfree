import { Link } from 'react-router-dom'

export function ErrorBox({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="notice error" role="status">
      <strong>Impossible de charger</strong>
      <p>{/failed to fetch|networkerror|load failed/i.test(error.message) ? "Connexion impossible. Vérifie ton réseau puis réessaie." : error.message}</p>
      {onRetry && <button className="btn small" onClick={onRetry}>Réessayer</button>}
      <p>
        <Link to="/diagnostic">Lancer le diagnostic</Link>
      </p>
    </div>
  )
}

/** Affiché quand une liste revient vide (plutôt qu'une page blanche). */
export function Empty({ children }: { children?: React.ReactNode }) {
  return (
    <div className="empty">
      {children ?? 'Aucune vidéo trouvée.'} <Link to="/diagnostic">Lancer le diagnostic</Link>
    </div>
  )
}
