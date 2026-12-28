import { prefetchSearch } from '../lib/searchCache'
import { airedKinds } from '../lib/aired'
import { RotateHelper } from './RotateHelper'
import { MiniVideo } from './MiniVideo'
import { listen, voiceAvailable } from '../lib/voice'
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAllSubs } from '../lib/useSubs'
import { getSettings, saveSettings, useSettings } from '../lib/storage'
import { Icon } from './Icon'
import { AccountButton } from './AccountSheet'
import { UpdateBanner } from './UpdateBanner'
import { MusicBar } from './MusicBar'
import { TeleSheet } from './TeleSheet'
import { canTele } from '../lib/tele'
import { ShareSheet } from './ShareSheet'
import { isAvailable, suggest } from '../lib/youtube'
import { useZone } from '../lib/layout'
import { NetSwitch } from './NetSwitch'
import { useDiscreet } from './Discreet'
import { useScrollMemory } from '../lib/scrollMemory'

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="logo" aria-label="Accueil Youfree">
      <img className="logo-icon" src={`${import.meta.env.BASE_URL}favicon.svg`} width="32" height="32" alt="" />
      {!compact && <span>Youfree</span>}
    </Link>
  )
}

/** Applique le thème choisi (sombre par défaut) sur <html>. */
export function useTheme() {
  const { theme, accent, density, textScale, animations, radius, tabLabels, background } = useSettings()
  useEffect(() => {
    const d = document.documentElement
    d.style.fontSize = `${textScale}%`
    d.dataset.anim = animations ? 'on' : 'off'
    d.dataset.radius = radius
    d.dataset.labels = tabLabels ? 'on' : 'off'
    d.dataset.bg = background
  }, [textScale, animations, radius, tabLabels, background])
  useEffect(() => {
    const st = document.documentElement.style
    st.setProperty('--accent', accent)
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16))
    st.setProperty('--accent-text', 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#191322' : '#ffffff')
    document.documentElement.dataset.density = density
  }, [accent, density])
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'system') delete root.dataset.theme
    else root.dataset.theme = theme
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const bar = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches)
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'oled' ? '#000000' : dark ? '#101019' : '#faf8f4')
    }
    bar()
    mq.addEventListener('change', bar)
    return () => mq.removeEventListener('change', bar)
  }, [theme])
}

const RECENT = 'youfree:recentSearches'
export const getRecent = (): string[] => {
  try {
    const entries = JSON.parse(localStorage.getItem(RECENT) || '[]')
    return Array.isArray(entries) ? entries.filter((v): v is string => typeof v === 'string' && !!v.trim() && !v.includes('\uFFFD')).slice(0, 12) : []
  } catch {
    return []
  }
}
const clearRecent = () => localStorage.removeItem(RECENT)
const addRecent = (q: string) => {
  if (getSettings().saveSearches === false) return
  try {
    localStorage.setItem(RECENT, JSON.stringify([q, ...getRecent().filter((x) => x !== q)].slice(0, 12)))
  } catch {
    /* ignore */
  }
}

function SearchBar({ onDone, autoFocus }: { onDone?: () => void; autoFocus?: boolean }) {
  const [params] = useSearchParams()
  const { pathname } = useLocation()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [open, setOpen] = useState(false)
  const [sugg, setSugg] = useState<string[]>([])
  const [sel, setSel] = useState(-1)
  const nav = useNavigate()
  const ref = useRef<HTMLInputElement>(null)
  // Recherche lancée ailleurs (hashtag touché, retour) : la barre affiche la recherche en cours.
  const pq = params.get('q')
  useEffect(() => {
    if (pq !== null) setQ(pq)
    else if (pathname === '/search') setQ('')
  }, [pq, pathname])
  useEffect(() => {
    if (autoFocus) ref.current?.focus()
  }, [autoFocus])
  // Suggestions pendant la frappe (anti-rebond 120 ms).
  useEffect(() => {
    setSel(-1)
    setSugg([])
    if (!q.trim()) return
    let ok = true // réponse arrivée après une autre frappe : ignorée
    const t = setTimeout(() => suggest(q).then((l) => ok && setSugg([...new Set(l)]), () => ok && setSugg([])), 120)
    // Recherche lancée en avance : à la validation, les résultats sont déjà là.
    const p = setTimeout(() => prefetchSearch(q), 450)
    return () => ((ok = false), clearTimeout(t), clearTimeout(p))
  }, [q])

  const [listening, setListening] = useState(false)
  const listenRef = useRef(false)
  const [, redraw] = useState(0)
  const go = (v: string) => {
    v = v.trim()
    if (!v) return
    prefetchSearch(v)
    const short = v.match(/shorts\/([\w-]{11})/)
    const m = v.match(/(?:youtu\.be\/|v=|embed\/|live\/)([\w-]{11})/)
    if (!short && !m) addRecent(v)
    setQ(v)
    setOpen(false)
    // Toujours dans tout YouTube, même tapée depuis « Films »… : la catégorie se choisit ensuite dans les filtres.
    nav(short ? `/shorts?v=${short[1]}` : m ? `/watch/${m[1]}` : `/search?q=${encodeURIComponent(v)}`)
    ref.current?.blur()
    onDone?.()
  }
  const list = q.trim() ? [...getRecent().filter((r) => r.toLowerCase().startsWith(q.toLowerCase()) && r !== q).slice(0, 3), ...sugg.filter((x) => x !== q)].slice(0, 10) : getRecent()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    go(list[sel] ?? q)
  }
  return (
    <form className="search" onSubmit={submit} role="search">
      <Icon name="search" size={18} />
      <input
        ref={ref}
        value={q}
        onChange={(e) => (setQ(e.target.value), setOpen(true))}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => {
          // La croix rend la main au champ : la recherche reste ouverte.
          if (document.activeElement === ref.current) return
          setOpen(false)
          if (autoFocus && !listenRef.current) onDone?.()
        }, 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') (e.preventDefault(), setSel((i) => Math.min(i + 1, list.length - 1)))
          if (e.key === 'ArrowUp') (e.preventDefault(), setSel((i) => Math.max(i - 1, -1)))
          if (e.key === 'Escape') setOpen(false)
        }}
        placeholder="Rechercher ou coller un lien"
        aria-label="Rechercher"
        enterKeyHint="search"
        autoComplete="off"
      />
      {q && (
        <button type="button" className="icon-btn small" onClick={() => (setQ(''), ref.current?.focus())} aria-label="Effacer">
          <Icon name="close" size={16} />
        </button>
      )}
      {!q && voiceAvailable() && (
        <button
          type="button"
          className={`icon-btn small mic-btn ${listening ? 'on' : ''}`}
          aria-label="Recherche vocale"
          onClick={async () => {
            setListening((listenRef.current = true))
            try {
              const t = await listen()
              if (t) go(t)
            } catch (e) {
              window.dispatchEvent(new CustomEvent('youfree:toast', { detail: (e as Error).message }))
            } finally {
              setListening((listenRef.current = false))
            }
          }}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>
        </button>
      )}
      {open && (list.length > 0 || !q.trim()) && (
        <ul className="suggest">
          {!q.trim() && (
            <li className="suggest-cats" onMouseDown={(e) => e.preventDefault()}>
              {airedKinds(getSettings().lang).map(([k, l]) => (
                <button
                  type="button"
                  key={k}
                  className="chip"
                  onClick={() => {
                    setOpen(false)
                    nav(`/search?cat=${k}`)
                    ref.current?.blur()
                    onDone?.()
                  }}
                >
                  {l}
                </button>
              ))}
            </li>
          )}
          {list.map((x, i) => (
            <li key={x} className={i === sel ? 'sel' : ''} onMouseDown={(e) => (e.preventDefault(), go(x))}>
              <Icon name={getRecent().includes(x) ? 'history' : 'search'} size={16} />
              <span>{x}</span>
            </li>
          ))}
          {!q.trim() && list.length > 0 && (
            <li className="suggest-tools" onMouseDown={(e) => e.preventDefault()}>
              <button type="button" onClick={() => (clearRecent(), redraw((n) => n + 1))}>Effacer</button>
              <button
                type="button"
                onClick={() => {
                  clearRecent()
                  saveSettings({ saveSearches: false })
                  window.dispatchEvent(new CustomEvent('youfree:toast', { detail: 'Recherches plus enregistrées. Pour changer : Réglages › Mes données' }))
                }}
              >
                Ne plus enregistrer
              </button>
            </li>
          )}
        </ul>
      )}
    </form>
  )
}

const NAV = [
  { to: '/', icon: 'home', label: 'Accueil', end: true },
  { to: '/shorts', icon: 'shorts', label: 'Shorts' },
  { to: '/music', icon: 'music', label: 'Musique' },
  { to: '/subscriptions', icon: 'subs', label: 'Abonnements' },
  { to: '/library', icon: 'library', label: 'Bibliothèque' },
]

export function Layout({ children }: { children: ReactNode }) {

  const { all } = useAllSubs()
  const { showShorts } = useSettings()
  const [searching, setSearching] = useState(false)
  useDiscreet()
  useScrollMemory()
  const { pathname, search } = useLocation()
  // La recherche affichée reste écrite dans la barre : on la relit et on la corrige d'un toucher.
  const asked = pathname === '/search' ? (new URLSearchParams(search).get('q') ?? '') : ''
  const immersive = pathname.startsWith('/shorts')
  const { tabs } = useSettings()
  const nav = [NAV[0], ...[...new Set(tabs)].map((t) => NAV.find((n) => n.to === t)).filter((n): n is (typeof NAV)[number] => !!n && n.to !== '/')].filter((n) => showShorts || n.to !== '/shorts')

  // Accueil : le choix du réseau prend la place exacte qu'il a dans TikTok et les autres ; la recherche est en haut à gauche, au même endroit partout.
  const { keys: nets } = useZone('nets')
  const switcher = pathname === '/' && isAvailable() && nets.length > 0
  const fakeSearch = (
    <button className="search-fake mobile-only" onClick={() => setSearching(true)} aria-label="Rechercher">
      <Icon name="search" size={17} />
      <span className={asked ? 'asked' : ''}>{asked || 'Rechercher'}</span>
    </button>
  )
  const wideSearch = (
    <div className="search-desktop">
      <SearchBar />
    </div>
  )

  useEffect(() => setSearching(false), [pathname])
  // « Rechercher une vidéo » demandé par une page : le champ s'ouvre, prêt à écrire.
  useEffect(() => {
    const on = () => {
      const wide = document.querySelector<HTMLInputElement>('.search-desktop input')
      if (wide?.offsetParent) wide.focus()
      else setSearching(true)
    }
    window.addEventListener('youfree:find', on)
    return () => window.removeEventListener('youfree:find', on)
  }, [])
  // Onglet choisi au démarrage.
  const navigate = useNavigate()
  const { startTab } = useSettings()
  useEffect(() => {
    if (pathname === '/' && startTab !== '/') navigate(startTab, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Réglages : pas de barre du haut (recherche vidéo, bouton Réglages) ; la page a sa propre recherche.
  return (
    <div className={`app ${immersive ? 'immersive' : ''} ${pathname === '/settings' ? 'no-topbar' : ''} ${pathname.startsWith('/social') ? 'social' : ''}`}>
      <header className={`topbar ${searching ? 'searching' : switcher ? 'with-nets' : ''}`}>
        {searching ? (
          <>
            <SearchBar autoFocus onDone={() => setSearching(false)} />
          </>
        ) : (
          <>
            {switcher ? (
              <>
                <button className="net-find mobile-only" onClick={() => setSearching(true)} aria-label="Rechercher">
                  <Icon name="search" size={21} />
                </button>
                <NetSwitch at="youtube" />
              </>
            ) : (
              <>
                {/^\/(watch|channel|artist)\//.test(pathname) && (
                  <button className="icon-btn page-back" onClick={() => ((history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate('/'))} aria-label="Retour" title="Retour">
                    <Icon name="back" size={22} />
                  </button>
                )}
                {fakeSearch}{wideSearch}
              </>
            )}
            <div className="topbar-actions">
              <AccountButton />
            </div>
          </>
        )}
      </header>

      <nav aria-label="Navigation principale" className="sidebar">
        {nav.map((n) => (
          <Fragment key={n.to}>
            <NavLink aria-label={n.label} to={n.to} end={n.end} viewTransition>
              <Icon name={n.icon} /> <span>{n.label}</span>
            </NavLink>
            {n.to === '/' && (
              // Reste allumé dans une catégorie ouverte depuis l'onglet.
              <NavLink to="/films" className={({ isActive }) => (isActive || (pathname === '/search' && new URLSearchParams(search).has('cat')) ? 'active' : '')} viewTransition>
                <Icon name="tv" /> <span>Films et séries</span>
              </NavLink>
            )}
          </Fragment>
        ))}
        <NavLink to="/settings">
          <Icon name="settings" /> <span>Réglages</span>
        </NavLink>
        <NavLink to="/trending">
          <Icon name="trend" /> <span>Tendances</span>
        </NavLink>
        {all.length > 0 && (
          <>
            <h4>Chaînes</h4>
            {all.slice(0, 50).map((c) => (
              <NavLink key={c.id} to={`/channel/${c.id}`} className="chan">
                <Avatar src={c.thumbnail} name={c.title} size={24} />
                <span className="ellipsis">{c.title}</span>
              </NavLink>
            ))}
          </>
        )}
      </nav>

      <main className="content">
        {switcher && <div className="home-search">{wideSearch}</div>}
        {children}
      </main>

      <div className="update-float">
        <UpdateBanner />
      </div>
      <MiniVideo />
      <RotateHelper />
      <MusicBar />
      {canTele && <TeleSheet />}
      <ShareSheet />
      <Toast />
      <nav aria-label="Onglets" className="tabbar dock">
        {nav.map((n) => (
          <NavLink aria-label={n.label} key={n.to} to={n.to} end={n.end} viewTransition>
            <Icon name={n.icon} size={24} />
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

/** Petits messages temporaires (événement « youfree:toast »). */
function Toast() {
  const [msg, setMsg] = useState('')
  useEffect(() => {
    let t: number | undefined
    const on = (e: Event) => {
      setMsg((e as CustomEvent<string>).detail)
      clearTimeout(t)
      t = window.setTimeout(() => setMsg(''), 4000)
    }
    window.addEventListener('youfree:toast', on)
    return () => window.removeEventListener('youfree:toast', on)
  }, [])
  return msg ? <div className="toast" onClick={() => setMsg('')}>{msg}</div> : null
}

/** Avatar de chaîne : image si connue, sinon initiale sur une couleur stable. */
export function Avatar({ src, name, size = 36 }: { src?: string; name: string; size?: number }) {
  const [broken, setBroken] = useState('')
  if (src && broken !== src)
    return <img className="avatar" src={src} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(src)} />
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360
  return (
    <span className="avatar initial" style={{ width: size, height: size, background: `hsl(${h} 45% 38%)`, fontSize: size * 0.42 }}>
      {([...name.trim()][0] ?? '?').toUpperCase()}
    </span>
  )
}
