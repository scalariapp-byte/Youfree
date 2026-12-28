import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { Crash } from './components/Crash'
import './lib/log'
import { isMac } from './lib/nativeFetch'
import { startAutoUpdate } from './lib/update'
import { seedBlacklist } from './lib/topics'
import { resumeSwitch } from './lib/profiles'
import { warmUp } from './lib/youtube'
import '@fontsource-variable/inter/opsz.css'
import '@fontsource-variable/bricolage-grotesque/wght.css'
import './styles.css'
import './design.css'

// Les pages de la dernière fois restent affichées pendant que les nouvelles arrivent (voir useAsync) : plus d'attente à l'ouverture.
try {
  sessionStorage.clear()
} catch {
  /* stockage indisponible */
}
void resumeSwitch()
seedBlacklist()
warmUp()
startAutoUpdate()
import('./lib/likes').then((m) => m.startLikes())
import('./lib/google')
  .then((g) => g.upgradeAccount())
  .then(() => import('./lib/sync'))
  .then((m) => m.syncIfDue())
  .catch(() => {})
import('./lib/ahead').then((a) => a.startAhead())
// L'accueil passe d'abord ; les Shorts se préparent juste après.
setTimeout(() => void import('./lib/shortsStock').then((m) => m.warmShorts()).catch(() => {}), 2500)
import('./lib/notify').then((n) => n.startNotifications())
// Musique restée en route après la fermeture de la fenêtre : on la reprend ici.
import('./lib/background').then((b) => b.resumeFromClosed())
import('./lib/importer').then((i) => i.startImports())
// Téléchargements interrompus par la fermeture de l'appli.
import('./lib/offline').then((o) => o.startQueue())
import('./lib/videoQueue').then((q) => q.startVideoQueue())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Crash>
      <App />
    </Crash>
  </StrictMode>,
)

// Geste / bouton retour : ferme la fenêtre ouverte, sinon page précédente, sinon met l'appli en arrière-plan (ne la quitte pas).
import('@capacitor/app').then(({ App: CapApp }) =>
  CapApp.addListener('backButton', () => {
    // Plein écran : « retour » en sort d'abord (il quittait la vidéo).
    if (document.fullscreenElement) return void document.exitFullscreen().catch(() => {})
    const sheet = document.querySelector<HTMLElement>('.sheet-back')
    if (sheet) return sheet.click()
    // TikTok, Instagram, Facebook : « retour » recule d'abord dans leur page.
    const so = document.querySelector<HTMLElement>('.so-back')
    if (so) return so.click()
    // Recherche ouverte : elle se ferme.
    const typing = document.querySelector<HTMLElement>('.topbar.searching input')
    if (typing) return typing.blur()
    const np = document.querySelector<HTMLElement>('.np-close')
    if (np) return np.click()
    // Écran de bienvenue : étape précédente.
    if (document.querySelector('.welcome')) {
      const back = document.querySelector<HTMLElement>('.welcome-nav .btn.ghost')
      return back ? back.click() : void CapApp.minimizeApp()
    }
    if (location.hash && location.hash !== '#/' && history.length > 1) history.back()
    else CapApp.minimizeApp()
  }),
).catch(() => {})

if (isMac) document.documentElement.dataset.os = 'mac'
if (isMac) import('./lib/clavier').then((k) => k.startKeys())

// Liens du widget (youtmusic://…) et sauvegarde automatique.
import('./lib/device').then((d) => {
  d.listenDeepLinks()
  setTimeout(() => d.autoBackup().catch(() => {}), 15000)
})
