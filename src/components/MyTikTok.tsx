import { useState } from 'react'
import { Icon } from './Icon'
import { Avatar } from './Layout'
import { Sheet } from './Sheet'
import { connectTikTok, disconnectTikTok, freshCover, openTikTok, tikPlayer, useTikTok, type TikVideo } from '../lib/tiktok'
import { ago } from '../lib/format'
import { toast } from '../lib/toast'

const short = (n: string) => (/^\d+$/.test(n) ? new Intl.NumberFormat('fr-FR', { notation: 'compact' }).format(+n) : n)

/** Bibliothèque › Mon TikTok : profil, vidéos et gestion du compte. */
export function MyTikTok() {
  const me = useTikTok()
  const [busy, setBusy] = useState(false)
  const [play, setPlay] = useState<TikVideo | null>(null)
  const [ask, setAsk] = useState(false)
  const run = async (f: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    try {
      await f()
    } catch (e) {
      toast((e as Error).message)
    }
    setBusy(false)
  }
  if (!me)
    return (
      <div className="yt-connect">
        <h2>Ton TikTok, ici</h2>
        <p className="muted">Connecte-toi pour retrouver ton profil et tes vidéos, publier, modifier ton profil et voir tes statistiques. Chaque compte de l’appli peut avoir son propre TikTok.</p>
        <button className="btn big" disabled={busy} onClick={() => run(connectTikTok)}>
          {busy ? 'Connexion…' : 'Se connecter à TikTok'}
        </button>
        <p className="muted small-hint">La connexion se fait sur le vrai site de TikTok : Écrin ne lit pas ton mot de passe. Numéro de téléphone ou e-mail conseillés.</p>
      </div>
    )
  const tools: [string, string, string, string][] = [
    ['plus', 'Publier', 'tiktokstudio/upload', 'Publier sur TikTok'],
    ['user', 'Modifier le profil', me.id ? '@' + me.id : 'setting', 'Mon profil TikTok'],
    ['menu', 'Gérer les vidéos', 'tiktokstudio/content', 'Mes vidéos TikTok'],
    ['chart', 'Statistiques', 'tiktokstudio/analytics', 'Statistiques TikTok'],
    ['comment', 'Commentaires', 'tiktokstudio/comment', 'Commentaires TikTok'],
    ['play', 'Pour toi', 'foryou', 'TikTok'],
  ]
  return (
    <>
      <div className="my-head">
        <Avatar src={me.avatar} name={me.name} size={64} />
        <div className="sm-text">
          <strong>{me.name}</strong>
          <small>{me.id ? `@${me.id}` : 'Connecté · profil non lu, touche Actualiser'}</small>
          {me.followers && (
            <small>
              {short(me.followers)} abonnés · {short(me.likes) || 0} J’aime
            </small>
          )}
        </div>
      </div>
      {me.bio && <p className="tk-bio">{me.bio}</p>}
      <Tools list={tools.map(([icon, label, page, title]) => ({ icon, label, go: () => run(() => openTikTok(page, title)) }))} />
      {me.videos.length ? (
        <div className="shorts-grid">
          {me.videos.map((v) => (
            <Tile key={v.id} v={v} user={me.id} onPlay={() => setPlay(v)} />
          ))}
        </div>
      ) : (
        <p className="muted">Aucune vidéo lue sur ton profil. Si tu en as, touche « Actualiser ».</p>
      )}
      <div className="tk-foot">
        <button className="btn ghost" disabled={busy} onClick={() => run(connectTikTok)}>
          <Icon name="refresh" size={18} /> Actualiser
        </button>
        <button className="link danger" disabled={busy} onClick={() => (ask ? (setAsk(false), run(disconnectTikTok)) : setAsk(true))}>
          {ask ? 'Confirmer la déconnexion' : 'Déconnecter TikTok'}
        </button>
        <small className="muted">Lu {ago(me.at)}</small>
      </div>
      <Sheet open={!!play} onClose={() => setPlay(null)} title={play?.title || 'Vidéo TikTok'}>
        {play && (
          <>
            <iframe className="tk-player" src={tikPlayer(play.id)} title="Lecteur TikTok" allow="autoplay; fullscreen; encrypted-media" allowFullScreen />
            <button className="btn ghost big" onClick={() => run(() => openTikTok(`@${me.id}/${play.photo ? 'photo' : 'video'}/${play.id}`, 'TikTok'))}>
              Ouvrir sur TikTok (réglages, supprimer)
            </button>
          </>
        )}
      </Sheet>
    </>
  )
}

function Tile({ v, user, onPlay }: { v: TikVideo; user: string; onPlay: () => void }) {
  const [src, setSrc] = useState(v.cover)
  const [tried, setTried] = useState(false)
  const renew = () => {
    if (tried || !user) return setSrc('')
    setTried(true)
    freshCover(user, v.id).then(setSrc, () => setSrc(''))
  }
  return (
    <button className="short-card" onClick={onPlay} aria-label={v.title || 'Vidéo TikTok'}>
      {src && <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={renew} />}
      <span className="short-info">
        <span className="short-title">{v.title}</span>
        {v.views && <small>{v.views} vues</small>}
      </span>
    </button>
  )
}

/** Rangée d'actions de gestion d'un compte (YouTube, TikTok). */
export function Tools({ list }: { list: { icon: string; label: string; go: () => void }[] }) {
  return (
    <div className="own-tools">
      {list.map((t) => (
        <button key={t.label} onClick={t.go}>
          <Icon name={t.icon} size={22} />
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  )
}
