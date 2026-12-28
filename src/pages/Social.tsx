import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { NetPicker, NetSwitch } from '../components/NetSwitch'
import { Sheet } from '../components/Sheet'
import { ZoneEditor } from '../components/ZoneEditor'
import { useZone } from '../lib/layout'
import { isNative } from '../lib/nativeFetch'
import { confOf, darkNow, guestPage, isAdapted, isNet, NETS, noteNet, pageOf, savePicks, Social as Pane, type Net } from '../lib/social'
import { diagnose, reportText, type Look } from '../lib/netscan'
import { useSettings, type SocialPick } from '../lib/storage'
import { connectTikTok, disconnectTikTok, useTikTok } from '../lib/tiktok'
import { copyText, toast } from '../lib/toast'

const BAR: Record<string, [icon: string, label: string]> = { foryou: ['home', 'Pour toi'], explore: ['search', 'Explorer'], following: ['subs', 'Suivis'], upload: ['plus', 'Publier'], messages: ['comment', 'Messages'], profile: ['user', 'Profil'] }

/** TikTok, Instagram ou Facebook, dans l'écran de l'appli. */
export function Social() {
  const { net } = useParams()
  return isNet(net) ? <Site key={net} net={net} /> : null
}

function Site({ net }: { net: Net }) {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const where = useLocation().key
  const asked = pageOf(net, params.get('p'))
  const s = useSettings()
  const me = useTikTok()
  const { keys } = useZone('tiktokBar')
  const [tune, setTune] = useState(false)
  const [picking, setPicking] = useState(false)
  const [choose, setChoose] = useState(false)
  const [failed, setFailed] = useState(false)
  const [logged, setLogged] = useState(true)
  const [busy, setBusy] = useState(false)
  const [guest, setGuest] = useState(() => localStorage.getItem('youfree:guest') ?? '')
  const [sure, setSure] = useState(false)
  const [diag, setDiag] = useState('')
  const [found, setFound] = useState<Look[] | null>(null)
  const halt = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const opened = useRef('')
  const adapted = isAdapted(net)
  const picks = (adapted && s.socialPicks?.[net]) || []
  const dark = darkNow(s.theme)
  const native = isNative()

  const rect = () => {
    const r = box.current!.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth }
  }
  const show = useCallback(async () => {
    const { logged: yes } = await Pane.state({ net })
    setLogged(yes)
    if (!box.current) return
    // Une page précise n'est ouverte qu'une fois : ensuite on retrouve le site là où on l'a laissé.
    const open = !!asked && opened.current !== where
    opened.current = where
    await Pane.show({ ...rect(), net, url: asked || (yes ? NETS[net].home : guestPage(net)), open, dark, conf: confOf(net) })
    // Quitté pendant l'ouverture.
    if (!box.current) await Pane.hide()
  }, [net, asked, where, dark])

  // La page du site est posée par-dessus l'appli : elle s'efface dès qu'une feuille s'ouvre.
  const covered = tune || choose || failed || busy || !!found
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
    // Connexion faite dans la page : l'appli le remarque.
    const t = setInterval(() => void Pane.state({ net }).then((r) => setLogged(r.logged)), 4000)
    return () => {
      clearInterval(t)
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
    if (native && !failed && (await Pane.back({ net }).catch(() => ({ done: false }))).done) return
    if (history.state?.idx > 0) nav(-1)
    else nav('/', { replace: true })
  }
  const login = async () => {
    if (net !== 'tiktok') return void Pane.go({ net, what: '', url: NETS[net].login }).catch((e: Error) => toast(e.message))
    setBusy(true)
    await connectTikTok().catch((e: Error) => toast(e.message))
    await Pane.go({ net, what: '', url: NETS.tiktok.home }).catch(() => {})
    setBusy(false)
  }
  const logout = async () => {
    if (!sure) return setSure(true)
    setSure(false)
    try {
      await (net === 'tiktok' ? disconnectTikTok() : Pane.logout({ net }))
      toast(`${NETS[net].name} : déconnecté`)
      setTune(false)
    } catch (e) {
      toast((e as Error).message)
    }
  }
  const go = (k: string) => {
    const url = k === 'upload' ? 'tiktokstudio/upload' : k === 'profile' ? (me?.id ? `@${me.id}` : 'profile') : k
    void Pane.go({ net, what: k === 'foryou' || k === 'explore' || k === 'following' || (k === 'profile' && !me?.id) ? k : '', url: pageOf(net, url) }).catch((e: Error) => toast(e.message))
  }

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
            <NetSwitch at={net} onEdit={() => setChoose(true)} />
            <button className="so-tune" onClick={() => setTune(true)} aria-label={`Boutons de ${NETS[net].name}`}>
              <Icon name="settings" size={20} />
            </button>
          </>
        )}
      </div>
      {native && (net === 'tiktok' || net === 'instagram') && !logged && !guest.includes(net) && !picking && !diag && (
        <div className="so-guest">
          <button className="so-login" onClick={() => void login()}>
            Se connecter à {NETS[net].name} pour aimer, suivre et commenter
          </button>
          <button className="so-login" onClick={() => (localStorage.setItem('youfree:guest', `${guest} ${net}`), setGuest(`${guest} ${net}`))}>
            Sans compte
          </button>
        </div>
      )}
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
        ) : null}
      </div>
      {net === 'tiktok' && keys.length > 0 && !picking && !diag && (
        <nav className="so-bar">
          {keys.map((k) => (
            <button key={k} onClick={() => go(k)}>
              <Icon name={BAR[k][0]} size={22} />
              <span>{BAR[k][1]}</span>
            </button>
          ))}
        </nav>
      )}
      <Sheet open={tune} onClose={() => (setTune(false), setSure(false))} title={NETS[net].name}>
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
        <ZoneEditor zone="nets" />
        {native && (net === 'tiktok' || net === 'instagram') && !logged && (
          <button className="btn big ghost" onClick={() => (setTune(false), void login())}>
            Se connecter à {NETS[net].name}
          </button>
        )}
        {logged && (
          <button className="link danger" onClick={() => void logout()}>
            {sure ? 'Confirmer la déconnexion' : `Déconnecter ${NETS[net].name}`}
          </button>
        )}
      </Sheet>
      <NetPicker open={choose} onClose={() => setChoose(false)} />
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
