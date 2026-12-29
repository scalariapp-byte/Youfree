import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { NetSwitch } from '../components/NetSwitch'
import { Sheet } from '../components/Sheet'
import { dropSite } from '../components/Sites'
import { isNative } from '../lib/nativeFetch'
import { darkNow, Social as Pane } from '../lib/social'
import { siteNet } from '../lib/sites'
import { useSettings, type MySite } from '../lib/storage'
import { toast } from '../lib/toast'

/** Un site ajouté par l'utilisateur, sous la barre de l'appli. */
export function SitePage() {
  const { id } = useParams()
  const site = useSettings().sites?.find((s) => s.id === id)
  return site ? <View key={site.id} site={site} /> : <p className="muted page">Ce site n’est plus dans ta liste.</p>
}

function View({ site }: { site: MySite }) {
  const nav = useNavigate()
  const native = isNative()
  const net = siteNet(site)
  const dark = darkNow(useSettings().theme)
  const box = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState(false)
  const [failed, setFailed] = useState(false)
  const rect = () => {
    const r = box.current!.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth }
  }
  const covered = menu || failed
  useEffect(() => {
    if (!native) return
    if (covered) return void Pane.hide()
    Pane.show({ ...rect(), net, url: site.url, open: false, dark, conf: { off: [], picks: [] } }).then(
      // Quitté pendant l'ouverture.
      () => void (box.current || Pane.hide()),
      (e: Error) => toast(e.message),
    )
  }, [native, covered, net, site.url, dark])
  useEffect(() => {
    if (!native) return
    void import('../lib/music').then((m) => m.pauseMusic())
    const fail = Pane.addListener('fail', (o) => o.net === net && setFailed(true))
    const place = () => box.current && void Pane.bounds(rect()).catch(() => {})
    const ro = new ResizeObserver(place)
    ro.observe(box.current!)
    ro.observe(document.documentElement)
    // Retour dans l'appli, sortie du plein écran : les barres du téléphone se remettent en place après coup.
    const back = () => !document.hidden && [0, 250, 800, 1600].forEach((ms) => setTimeout(place, ms))
    document.addEventListener('visibilitychange', back)
    window.addEventListener('resize', back)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('resize', back)
      ro.disconnect()
      void fail.then((h) => h.remove())
      void Pane.hide()
    }
  }, [net, native])
  const back = async () => {
    if (native && !failed && (await Pane.back({ net }).catch(() => ({ done: false }))).done) return
    if (history.state?.idx > 0) nav(-1)
    else nav('/', { replace: true })
  }
  return (
    <div className="so-page">
      <div className="so-top">
        <button className="so-back" onClick={() => void back()} aria-label="Retour">
          <Icon name="back" size={20} />
        </button>
        <NetSwitch at={net} />
        <button className="so-tune" onClick={() => setMenu(true)} aria-label={`Options de ${site.name}`}>
          <Icon name="settings" size={20} />
        </button>
      </div>
      <div className="so-box" ref={box}>
        {!native ? (
          <p className="muted">{site.name} s’ouvre seulement dans l’appli.</p>
        ) : failed ? (
          <div className="so-fail">
            <p>{site.name} ne répond pas. Vérifie ta connexion et le lien.</p>
            <button className="btn" onClick={() => setFailed(false)}>
              Réessayer
            </button>
          </div>
        ) : null}
      </div>
      <Sheet open={menu} onClose={() => setMenu(false)} title={site.name}>
        <button className="btn big" onClick={() => (setMenu(false), void Pane.go({ net, what: '', url: site.url }).catch((e: Error) => toast(e.message)))}>
          Revenir à l’accueil du site
        </button>
        <button className="btn big ghost" onClick={() => nav('/settings?pane=google', { state: { pushed: true } })}>
          Gérer mes sites
        </button>
        <button className="btn big ghost" onClick={() => (nav('/', { replace: true }), dropSite(site))}>
          Retirer ce site
        </button>
      </Sheet>
    </div>
  )
}
