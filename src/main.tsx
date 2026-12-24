import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './lib/log'
import { startAutoUpdate } from './lib/update'
import { seedBlacklist } from './lib/topics'
import { warmUp } from './lib/youtube'
import '@fontsource-variable/inter/opsz.css'
import './styles.css'

// Cache des pages vidé à chaque ouverture (réglages, historique, abonnements et traductions conservés).
try {
  Object.keys(localStorage)
    .filter((k) => k.startsWith('youfree:cache:') || k === 'youfree:homeLast')
    .forEach((k) => localStorage.removeItem(k))
  sessionStorage.clear()
} catch {
  /* stockage indisponible */
}
seedBlacklist()
warmUp()
startAutoUpdate()
import('./lib/likes').then((m) => m.startLikes())
import('./lib/google').then((g) => g.upgradeAccount())
import('./lib/notify').then((n) => n.startNotifications())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Geste / bouton retour : ferme la fenêtre ouverte, sinon page précédente, sinon met l'appli en arrière-plan (ne la quitte pas).
import('@capacitor/app').then(({ App: CapApp }) =>
  CapApp.addListener('backButton', () => {
    const sheet = document.querySelector<HTMLElement>('.sheet-back')
    if (sheet) return sheet.click()
    const np = document.querySelector<HTMLElement>('.np-close')
    if (np) return np.click()
    if (location.hash && location.hash !== '#/' && history.length > 1) history.back()
    else CapApp.minimizeApp()
  }),
).catch(() => {})

// Liens du widget (youtmusic://…) et sauvegarde automatique.
import('./lib/device').then((d) => {
  d.listenDeepLinks()
  setTimeout(() => d.autoBackup().catch(() => {}), 15000)
})
