import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { InstaHome } from '../components/InstaHome'
import { NetSearch } from '../components/NetSearch'
import { NetSwitch } from '../components/NetSwitch'
import { Sheet } from '../components/Sheet'
import { ZoneEditor } from '../components/ZoneEditor'
import { useZone } from '../lib/layout'
import { isNative } from '../lib/nativeFetch'
import { confOf, darkNow, guestPage, isAdapted, isNet, NETS, noteGuest, noteNet, pageOf, savePicks, searchPath, Social as Pane, type Net } from '../lib/social'
import { diagnose, reportText, type Look } from '../lib/netscan'
import { getSettings, useSettings, type SocialPick } from '../lib/storage'
import { takeKept } from '../lib/kept'
import { useTikTok } from '../lib/tiktok'
import { copyText, toast } from '../lib/toast'

type Item = [icon: string, label: string]
const BAR: Record<string, Record<string, Item>> = {
  tiktok: { foryou: ['home', 'Pour toi'], explore: ['search', 'Explorer'], following: ['subs', 'Suivis'], upload: ['plus', 'Publier'], messages: ['comment', 'Messages'], profile: ['user', 'Profil'], saved: ['heart', 'Enregistrés'] },
  instagram: { home: ['home', 'Accueil'], messages: ['comment', 'Messages'], reels: ['shorts', 'Reels'], search: ['search', 'Recherche'], profile: ['user', 'Profil'], saved: ['heart', 'Enregistrés'] },
}
/** Ce qui marche sans compte. */
const OPEN = ['foryou', 'explore', 'home', 'reels', 'search']

/** TikTok, Instagram ou Facebook, dans l'écran de l'appli. */
export function Social() {
  const { net } = useParams()
  return isNet(net) ? <Site key={net} net={net} /> : null
}

function Site({ net }: { net: Net }) {
  const nav = useNavigate()
  const native = isNative()
  const [params] = useSearchParams()
  const where = useLocation().key
  const find = params.get('q')
  // Sans compte sur Instagram : l'accueil est celui de l'appli ; `dest` est la page ouverte depuis lui.
  const [dest, setDest] = useState({ path: '', n: 0 })
  const s = useSettings()
  const me = useTikTok()
  const tb = useZone('tiktokBar').keys
  const ib = useZone('instagramBar').keys
  const { has } = useZone('instagram')
  const [tune, setTune] = useState(false)
  const [picking, setPicking] = useState(false)
  const [seek, setSeek] = useState(false)
  const [cur, setCur] = useState(params.get('p') || find ? '' : net === 'tiktok' ? 'foryou' : 'home')
  const [failed, setFailed] = useState(false)
  const [logged, setLogged] = useState(true)
  const asked = pageOf(net, dest.path || params.get('p') || (find ? searchPath(net, find, logged) : ''))
  const home = native && net === 'instagram' && !logged && !asked
  const [diag, setDiag] = useState('')
  const [found, setFound] = useState<Look[] | null>(null)
  const halt = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const opened = useRef('')
  const adapted = isAdapted(net)
  const picks = (adapted && s.socialPicks?.[net]) || []
  const dark = darkNow(s.theme)

  const rect = () => {
    const r = box.current!.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth }
  }
  const show = useCallback(async () => {
    const { logged: yes } = await Pane.state({ net })
    noteGuest(net, !yes)
    // La page à ouvrir dépend du compte : on repart avec la bonne réponse.
    if (yes !== logged) return setLogged(yes)
    if (!box.current) return
    if (net === 'instagram' && !yes && !asked) {
      await Pane.hide()
      // Les Reels se préparent, sans bruit, pendant qu'on est sur l'accueil.
      if (!getSettings().dataSaver) void Pane.preload({ ...rect(), net, url: guestPage(net), dark, conf: confOf(net) }).catch(() => {})
      return
    }
    // Une page précise n'est ouverte qu'une fois : ensuite on retrouve le site là où on l'a laissé.
    const now = `${where} ${dest.n}`
    let open = !!asked && opened.current !== now
    opened.current = now
    // Déjà préparés pendant l'accueil : rien à recharger.
    if (open && !yes && dest.path === 'reels/') open = !(await Pane.scan({ net, what: 'at' }).catch(() => ({ json: '' }))).json.startsWith('/reels/')
    await Pane.show({ ...rect(), net, url: asked || (yes ? NETS[net].home : guestPage(net)), open, dark, conf: confOf(net) })
    // Quitté pendant l'ouverture.
    if (!box.current) await Pane.hide()
  }, [net, asked, where, dest.n, dest.path, logged, dark])

  // La page du site est posée par-dessus l'appli : elle s'efface dès qu'une feuille s'ouvre.
  const covered = tune || seek || failed || !!found
  useEffect(() => {
    if (!native) return
    if (covered) return void Pane.hide()
    show().catch((e: Error) => toast(e.message))
  }, [native, covered, show])
  useEffect(() => {
    if (!native) return
    noteNet(net)
    void import('../lib/music').then((m) => m.pauseMusic())
    const fail = Pane.addListener('fail', (o) => o.net === net && setFailed(true))
    // La page peut déjà être retirée quand la taille change : rien à placer.
    const ro = new ResizeObserver(() => box.current && void Pane.bounds(rect()).catch(() => {}))
    ro.observe(box.current!)
    ro.observe(document.documentElement)
    // Connexion faite dans la page, publication gardée sans compte : l'appli le remarque.
    let was: boolean | null = null
    let at = ''
    const place = () => box.current && void Pane.bounds(rect()).catch(() => {})
    const look = async () => {
      if (document.hidden) return
      const { logged: yes } = await Pane.state({ net })
      if (was !== yes) {
        noteGuest(net, !yes)
        if (was !== null) void Pane.config({ net, conf: confOf(net) }).catch(() => {})
        was = yes
        setLogged(yes)
      }
      if (box.current && at !== (at = JSON.stringify(rect()))) place()
      if (!yes) await drain()
    }
    const drain = async () => {
      if (net !== 'tiktok' && net !== 'instagram') return
      const { json } = await Pane.scan({ net, what: 'kept' })
      if (takeKept(net, json)) void Pane.config({ net, conf: confOf(net) }).catch(() => {})
    }
    const t = setInterval(() => void look().catch(() => {}), 1500)
    // Retour dans l'appli : les barres du téléphone se remettent en place après coup, la page suit.
    const back = () => !document.hidden && [0, 250, 800, 1600].forEach((ms) => setTimeout(place, ms))
    document.addEventListener('visibilitychange', back)
    window.addEventListener('resize', back)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('resize', back)
      void drain().catch(() => {})
      ro.disconnect()
      void fail.then((h) => h.remove())
      void Pane.hide()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [net, native])

  const endPick = async (save: boolean) => {
    setPicking(false)
    const { json } = await Pane.pick({ net, on: false }).catch(() => ({ json: '[]' }))
    let got: SocialPick[] = []
    try {
      got = JSON.parse(json)
    } catch {
      /* page rechargée entre-temps */
    }
    if (adapted && save && Array.isArray(got) && got.length) {
      savePicks(net, [...picks, ...got])
      toast(`${got.length} retiré${got.length > 1 ? 's' : ''}. Pour remettre : ⚙ en haut`)
    }
    await Pane.config({ net, conf: confOf(net) }).catch(() => {})
  }
  const inspect = async (here: boolean) => {
    if (!adapted) return
    setTune(false)
    halt.current = false
    setDiag('Diagnostic…')
    // La feuille se ferme, la page revient à l'écran.
    await new Promise((r) => setTimeout(r, 900))
    try {
      const l = await diagnose(net, { here, dark, logged, off: confOf(net).off, stop: () => halt.current || !box.current, step: (n, i, all) => setDiag(all > 1 ? `Diagnostic ${i}/${all} : ${n}` : 'Diagnostic de cette page') })
      if (box.current && l.length) setFound(l)
    } catch (e) {
      toast((e as Error).message)
    }
    setDiag('')
  }
  // Demandé depuis la page Diagnostic.
  useEffect(() => {
    if (native && adapted && params.get('diag')) void inspect(false)
    return () => void (halt.current = true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const back = async () => {
    if (diag) return void (halt.current = true)
    if (picking) return endPick(false)
    if (native && !failed && !home) {
      // Instagram sans compte : de la page ouverte depuis l'accueil, on revient à l'accueil.
      const start = net === 'instagram' && !logged && dest.path
      const at = start ? (await Pane.scan({ net, what: 'at' }).catch(() => ({ json: '' }))).json : ''
      if (start && at.startsWith('/' + (start === 'reels/' ? start : start.split('?')[0]))) return (setCur('home'), setDest({ path: '', n: dest.n }))
      if ((await Pane.back({ net }).catch(() => ({ done: false }))).done) return
    }
    if (history.state?.idx > 0) nav(-1)
    else nav('/', { replace: true })
  }
  /** Une page du site, ouverte dans l'appli. */
  const visit = (path: string) => path && setDest((d) => ({ path, n: d.n + 1 }))
  const go = (k: string) => {
    if (k === 'saved') return nav('/library?tab=saved', { state: { pushed: true } })
    if (net === 'instagram' && !logged && k === 'search') return setSeek(true)
    setCur(k)
    if (net === 'instagram' && !logged) return k === 'home' ? (params.get('p') || find ? nav('/social/instagram', { replace: true }) : undefined, setDest((d) => ({ path: '', n: d.n }))) : visit('reels/')
    const url = net === 'instagram' ? { home: '', reels: 'reels/', search: 'explore/', messages: 'direct/inbox/', profile: 'u/profile/' }[k]! : k === 'upload' ? 'tiktokstudio/upload' : k === 'profile' ? (me?.id ? `@${me.id}` : 'profile') : k
    // Le lien de la page d'abord : elle change sans se recharger. Sinon l'adresse.
    void Pane.go({ net, what: k === 'upload' ? '' : k, url: url ? pageOf(net, url) : NETS[net].home }).catch((e: Error) => toast(e.message))
  }
  const bar = net === 'tiktok' ? tb : net === 'instagram' ? ib.filter((k) => !['reels', 'search', 'messages'].includes(k) || has(k)) : []
  const shown = logged ? bar : bar.length ? [...bar.filter((k) => OPEN.includes(k)), 'saved'] : []

  return (
    <div className="so-page">
      <div className="so-top">
        <button className="so-back" onClick={() => void back()} aria-label="Retour">
          <Icon name="back" size={20} />
        </button>
        {picking ? (
          <>
            <span className="so-hint">Touche un bouton pour le retirer</span>
            <button className="btn small ghost" onClick={() => void endPick(false)}>
              Annuler
            </button>
            <button className="btn small" onClick={() => void endPick(true)}>
              Terminé
            </button>
          </>
        ) : diag ? (
          <>
            <span className="so-hint">{diag}</span>
            <button className="btn small ghost" onClick={() => (halt.current = true)}>
              Arrêter
            </button>
          </>
        ) : (
          <>
            <button className="net-find" onClick={() => setSeek(true)} aria-label="Rechercher">
              <Icon name="search" size={21} />
            </button>
            <NetSwitch at={net} />
            <button className="so-tune" onClick={() => setTune(true)} aria-label={`Boutons de ${NETS[net].name}`}>
              <Icon name="settings" size={20} />
            </button>
          </>
        )}
      </div>
      <div className="so-box" ref={box}>
        {!native ? (
          <p className="muted">{NETS[net].name} s’ouvre seulement dans l’appli Android.</p>
        ) : failed ? (
          <div className="so-fail">
            <p>{NETS[net].name} ne répond pas. Vérifie ta connexion internet.</p>
            <button className="btn" onClick={() => setFailed(false)}>
              Réessayer
            </button>
          </div>
        ) : home ? (
          <InstaHome onOpen={(p) => (setCur(p === 'reels/' ? 'reels' : ''), visit(p))} onSearch={() => setSeek(true)} />
        ) : null}
      </div>
      {shown.length > 0 && !picking && !diag && (
        <nav className="so-bar">
          {shown.map((k) => (
            <button key={k} className={cur === k ? 'on' : ''} aria-current={cur === k ? 'page' : undefined} onClick={() => go(k)}>
              <Icon name={BAR[net][k][0]} size={24} />
              <span>{BAR[net][k][1]}</span>
            </button>
          ))}
        </nav>
      )}
      <Sheet open={tune} onClose={() => setTune(false)} title={NETS[net].name}>
        {adapted && <button
          className="btn big"
          onClick={() => {
            setTune(false)
            setPicking(true)
            // La page revient à l'écran avant d'écouter les touchers.
            setTimeout(() => void Pane.pick({ net, on: true }).catch(() => setPicking(false)), 350)
          }}
        >
          Retirer un bouton en le touchant
        </button>}
        {picks.length > 0 && (
          <div className="so-picks">
            <label>Retirés au toucher (touche pour remettre)</label>
            <div className="zone-chips">
              {picks.map((p) => (
                <button key={p.sel} className="zone-chip off" onClick={() => adapted && savePicks(net, picks.filter((x) => x.sel !== p.sel))}>
                  {p.name || 'Bouton'} <span aria-hidden>↺</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {native && adapted && (
          <div className="so-picks">
            <label>Diagnostic : cherche ce qui est coupé, caché, vide ou lent</label>
            <button className="btn big" onClick={() => void inspect(false)}>
              Tout vérifier sur {NETS[net].name}
            </button>
            <button className="btn big ghost" onClick={() => void inspect(true)}>
              Vérifier seulement cette page
            </button>
          </div>
        )}
        {adapted && <ZoneEditor zone={net} />}
        {net === 'tiktok' && <ZoneEditor zone="tiktokBar" />}
        {net === 'instagram' && <ZoneEditor zone="instagramBar" />}
        <button className="btn big ghost" onClick={() => nav('/settings?pane=google', { state: { pushed: true } })}>
          Comptes et réseaux (Réglages)
        </button>
      </Sheet>
      <NetSearch key={seek ? 'o' : 'f'} open={seek} at={net} logged={logged} onClose={() => setSeek(false)} onPick={(p) => (setCur(''), visit(p))} />
      <Sheet open={!!found} onClose={() => setFound(null)} title={`Diagnostic ${NETS[net].name}`}>
        {found && (
          <div className="so-diag">
            <p className="muted">{found.some((l) => l.bad.length) ? `${found.reduce((n, l) => n + l.bad.length, 0)} problème(s) trouvé(s).` : 'Aucun problème trouvé.'} Le rapport ne contient ni nom, ni message, ni publication.</p>
            {found.map((l) => (
              <section key={l.name}>
                <h4>
                  {l.bad.length ? '⚠️' : l.info.startsWith('pas testé') ? '–' : '✅'} {l.name}
                </h4>
                {l.bad.length > 0 && (
                  <ul>
                    {l.bad.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                )}
                {l.info.startsWith('pas testé') && <p className="muted">{l.info}</p>}
              </section>
            ))}
            <button className="btn big" onClick={() => void copyText(reportText(net, found, logged), 'Rapport copié')}>
              Copier le rapport
            </button>
          </div>
        )}
      </Sheet>
    </div>
  )
}
