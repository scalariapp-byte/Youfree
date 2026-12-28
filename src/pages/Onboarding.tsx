import { Logo } from '../components/Layout'
import { APK } from '../lib/update'


/** Affiché dans un navigateur : Youfree fonctionne dans l'application Android. */
export function Onboarding() {
  return (
    <div className="page onboarding">
      <Logo />
      <h1>YouTube, sans pubs ni distractions.</h1>
      <ul className="pitch">
        <li>Sans compte, sans clé, sans pub : le téléphone fait tout.</li>
        <li>Accueil chronologique, Shorts, recherche instantanée.</li>
        <li>Historique et abonnements gardés sur ton appareil.</li>
      </ul>
      <a className="btn" href={APK}>
        Télécharger l’application Android
      </a>
    </div>
  )
}
