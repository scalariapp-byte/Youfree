import { useEffect, useState } from 'react'
import { canTele, openTele, searchTvs, setTvVolume, startTele, stopTele, useTele, type Tv } from '../lib/tele'
import { Icon } from './Icon'
import { Sheet } from './Sheet'

/** Choix de la télé et volume. Une seule feuille pour toute l'appli, ouverte par `openTele`. */
export function TeleSheet() {
  const t = useTele()
  const [open, setOpen] = useState(false)
  const [tvs, setTvs] = useState<Tv[] | null>(null)
  useEffect(() => {
    const f = () => {
      // La page d'un réseau est posée par-dessus l'appli et cacherait la feuille.
      if (location.hash.startsWith('#/social')) location.hash = '#/'
      setOpen(true)
    }
    window.addEventListener('youfree:tv', f)
    return () => window.removeEventListener('youfree:tv', f)
  }, [])
  useEffect(() => {
    if (!open || t.id) return
    let on = true
    setTvs(null)
    // Recherche tant que la feuille est ouverte : macOS peut demander l'autorisation entre-temps.
    void (async () => {
      while (on) {
        const l = await searchTvs().catch(() => [])
        if (on) setTvs((old) => (l.length || !old ? l : old))
        await new Promise((r) => setTimeout(r, 1500))
      }
    })()
    return () => void (on = false)
  }, [open, t.id])
  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={t.id ? `Son sur ${t.name}` : 'Son sur la télé'}>
      {t.id ? (
        <div className="tele">
          <p className="muted">{t.note || 'Lance une musique ou une vidéo : le son sort sur la télé. Certaines vidéos y affichent aussi leur image.'}</p>
          <label className="tele-vol">
            <Icon name="volume" size={20} />
            <input type="range" min={0} max={1} step={0.02} value={t.volume} onChange={(e) => setTvVolume(Number(e.target.value))} aria-label="Volume de la télé" />
          </label>
          <button className="btn big ghost" onClick={() => void stopTele()}>
            Remettre le son sur le Mac
          </button>
        </div>
      ) : (
        <div className="tele">
          {tvs?.map((x) => (
            <button key={x.id} className="btn big ghost" disabled={!!t.busy} onClick={() => void startTele(x)}>
              <Icon name="tv" size={18} /> {x.name}
              {t.busy === x.id ? ' · Connexion…' : ''}
            </button>
          ))}
          <p className="muted">
            {!tvs ? 'Recherche des télés…' : tvs.length ? 'Chromecast et Google TV du même Wi-Fi.' : 'Aucune télé trouvée pour l’instant. Allume-la et vérifie qu’elle est sur le même Wi-Fi. Si macOS l’a demandé, autorise Youfree dans Réglages Système › Confidentialité et sécurité › Réseau local.'}
          </p>
        </div>
      )}
    </Sheet>
  )
}
export function TeleButton({ pill }: { pill?: boolean }) {
  const t = useTele()
  if (!canTele) return null
  return (
    <button className={`${pill ? 'pill' : 'icon-btn'} ${t.id ? 'tele-on' : ''}`} onClick={openTele} aria-label={t.id ? `Son sur ${t.name}` : 'Son sur la télé'} title="Son sur la télé">
      <Icon name="tv" size={pill ? 18 : 20} />
      {pill && ' TV'}
    </button>
  )
}
