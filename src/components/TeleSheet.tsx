import { useEffect, useState } from 'react'
import { castToTv } from '../lib/device'
import { isMac } from '../lib/nativeFetch'
import { canTele, openTele, searchTvs, setTvPicture, setTvVolume, startTele, stopTele, tvPicture, useTele, type Tv } from '../lib/tele'
import { toast } from '../lib/toast'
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
    <Sheet open={open} onClose={() => setOpen(false)} title={t.id ? `Sur ${t.name}` : 'Regarder sur la télé'}>
      {t.id ? (
        <div className="tele">
          <p className="muted">{t.note || 'Lance une vidéo, un Short ou une musique : la télé la joue.'}</p>
          <div className="segmented">
            <button className={tvPicture() ? 'on' : ''} onClick={() => setTvPicture(true)}>
              Image et son
            </button>
            <button className={tvPicture() ? '' : 'on'} onClick={() => setTvPicture(false)}>
              Son seulement
            </button>
          </div>
          <label className="tele-vol">
            <Icon name="volume" size={20} />
            <input type="range" min={0} max={1} step={0.02} value={t.volume} onChange={(e) => setTvVolume(Number(e.target.value))} aria-label="Volume de la télé" />
          </label>
          <button className="btn big ghost" onClick={() => void stopTele()}>
            Arrêter sur la télé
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
            {!tvs ? 'Recherche des télés…' : tvs.length ? 'Chromecast et Google TV du même Wi-Fi.' : 'Aucune télé trouvée pour l’instant. Allume-la et vérifie qu’elle est sur le même Wi-Fi, sans VPN ici.' + (isMac ? ' Si macOS l’a demandé, autorise Youfree dans Réglages Système › Confidentialité et sécurité › Réseau local.' : '')}
          </p>
          {!isMac && (
            <button className="btn ghost" onClick={() => void castToTv().catch((e) => toast((e as Error).message))}>
              Télé absente de la liste ? Recopier l’écran
            </button>
          )}
        </div>
      )}
    </Sheet>
  )
}
export function TeleButton({ pill }: { pill?: boolean }) {
  const t = useTele()
  if (!canTele) return null
  return (
    <button className={`${pill ? 'pill' : 'icon-btn'} ${t.id ? 'tele-on' : ''}`} onClick={openTele} aria-label={t.id ? `Sur ${t.name}` : 'Regarder sur la télé'} title="Regarder sur la télé">
      <Icon name="tv" size={pill ? 18 : 20} />
      {pill && ' TV'}
    </button>
  )
}
