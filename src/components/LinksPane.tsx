import { useEffect, useState } from 'react'
import { linksState, openLinksSettings, type LinksState } from '../lib/device'
import { isMac, isNative } from '../lib/nativeFetch'
import { toast } from '../lib/toast'

/** Réglages › Comptes et réseaux › Liens : ceux reçus dans WhatsApp, SMS… s'ouvrent dans l'appli. */
export function LinksPane() {
  const [st, setSt] = useState<LinksState | null>(null)
  const phone = isNative() && !isMac
  useEffect(() => {
    if (!phone) return
    const read = () => void (document.hidden || linksState().then(setSt, () => {}))
    read()
    // De retour des réglages du téléphone : l'état est relu.
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [phone])
  if (isMac)
    return (
      <section>
        <h3>Liens reçus</h3>
        <p className="muted small-hint">Copie un lien YouTube, TikTok, Instagram ou Facebook, puis appuie ici sur ⌘O (menu Aller › Ouvrir le lien copié). Tu peux aussi le coller dans la recherche. macOS envoie les liens touchés au navigateur par défaut.</p>
      </section>
    )
  if (!phone || !st) return null
  const go = (pkg?: string) => void openLinksSettings(pkg).catch((e: Error) => toast(e.message))
  const all = st.total > 0 && st.on === st.total
  return (
    <section>
      <h3>Liens reçus (WhatsApp, SMS…)</h3>
      <div className="conn">
        <span className="sm-text">
          <strong>Ouvrir les liens dans Youfree</strong>
          <small>{!st.choose ? 'Touche un lien, puis choisis Youfree et « Toujours »' : all ? 'Activé pour tous les liens' : st.on ? `Activé pour ${st.on} adresses sur ${st.total}` : 'Pas encore activé'}</small>
        </span>
        {st.choose && (
          <button className={`btn small ${all ? 'ghost' : ''}`} onClick={() => go()}>
            {all ? 'Modifier' : 'Activer'}
          </button>
        )}
      </div>
      {st.choose && !all && <p className="muted small-hint">Sur la page qui s’ouvre : active « Ouvrir les liens compatibles », touche « Ajouter un lien », coche tout, puis « Ajouter ».</p>}
      {st.choose &&
        st.apps.map((a) => (
          <div key={a.pkg} className="conn">
            <span className="sm-text">
              <strong>Appli {a.name} installée</strong>
              <small>Elle garde ses liens pour elle</small>
            </span>
            <button className="btn ghost small" onClick={() => go(a.pkg)}>
              Ouvrir
            </button>
          </div>
        ))}
      {st.choose && st.apps.length > 0 && <p className="muted small-hint">Pour lui reprendre ses liens : « Ouvrir », puis désactive « Ouvrir les liens compatibles ». L’appli continue de marcher.</p>}
      <p className="muted small-hint">Sans rien régler : appui long sur le lien ou bouton « Partager », puis Youfree.</p>
    </section>
  )
}
