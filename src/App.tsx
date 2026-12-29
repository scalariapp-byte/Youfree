import { lazy, Suspense } from 'react'
import { HashRouter, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { Layout, useTheme } from './components/Layout'
import { Crash } from './components/Crash'
import { Home } from './pages/Home'
import { Welcome } from './pages/Welcome'
import { useSettings } from './lib/storage'
import { isAvailable } from './lib/youtube'

// Pages secondaires chargées à la demande : démarrage plus rapide.
const Watch = lazy(() => import('./pages/Watch').then((m) => ({ default: m.Watch })))
const Shorts = lazy(() => import('./pages/Shorts').then((m) => ({ default: m.Shorts })))
const Search = lazy(() => import('./pages/Search').then((m) => ({ default: m.Search })))
const Trending = lazy(() => import('./pages/Trending').then((m) => ({ default: m.Trending })))
const Channel = lazy(() => import('./pages/Channel').then((m) => ({ default: m.Channel })))
const Subscriptions = lazy(() => import('./pages/Subscriptions').then((m) => ({ default: m.Subscriptions })))
const Library = lazy(() => import('./pages/Library').then((m) => ({ default: m.Library })))
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })))
const Music = lazy(() => import('./pages/Music').then((m) => ({ default: m.Music })))
const Artist = lazy(() => import('./pages/Artist').then((m) => ({ default: m.Artist })))
const SitePage = lazy(() => import('./pages/Site').then((m) => ({ default: m.SitePage })))
const Play = lazy(() => import('./pages/Play').then((m) => ({ default: m.Play })))
const Social = lazy(() => import('./pages/Social').then((m) => ({ default: m.Social })))
const Diagnostic = lazy(() => import('./pages/Diagnostic').then((m) => ({ default: m.Diagnostic })))

// Précharge les pages dès que l'accueil est affiché.
setTimeout(() => [import('./pages/Watch'), import('./pages/Shorts'), import('./pages/Search')].forEach((p) => p.catch(() => {})), 1500)
setTimeout(() => [import('./pages/Social'), import('./pages/Library'), import('./pages/Subscriptions'), import('./pages/Music'), import('./pages/Channel')].forEach((p) => p.catch(() => {})), 2500)

/** Une page neuve par vidéo ou artiste : rien ne reste de l'élément précédent (titre, J'aime, suite…). */
function WatchPage() {
  return <Watch key={useParams().id} />
}
function ArtistPage() {
  return <Artist key={useParams().id} />
}
function Guard({ children }: { children: React.ReactNode }) {
  return <Crash at={useLocation().key}>{children}</Crash>
}

export default function App() {
  const { onboarded } = useSettings()
  useTheme()
  if (!onboarded && isAvailable()) return <Crash><Welcome /></Crash>
  return (
    <HashRouter>
      <Layout>
        <Guard>
        <Suspense fallback={<div className="page" />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/shorts" element={<Shorts />} />
            <Route path="/trending" element={<Trending />} />
            <Route path="/search" element={<Search />} />
            <Route path="/watch/:id" element={<WatchPage />} />
            <Route path="/channel/:id" element={<Channel />} />
            <Route path="/subscriptions" element={<Subscriptions />} />
            <Route path="/library" element={<Library />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/music" element={<Music />} />
            <Route path="/artist/:id" element={<ArtistPage />} />
            <Route path="/social/:net" element={<Social />} />
            <Route path="/social/site/:id" element={<SitePage />} />
            <Route path="/play" element={<Play />} />
            <Route path="/diagnostic" element={<Diagnostic />} />
            <Route path="*" element={<Home />} />
          </Routes>
        </Suspense>
        </Guard>
      </Layout>
    </HashRouter>
  )
}
