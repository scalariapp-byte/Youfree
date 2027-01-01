import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { recheck, useAccount } from '../lib/google'
import { useZone } from '../lib/layout'
import { isAdapted, isNet, NETS, Social, type Net } from '../lib/social'
import { connectTikTok, disconnectTikTok, useTikTok } from '../lib/tiktok'
import { toast } from '../lib/toast'
import { GooglePane } from './GoogleAccount'
import { Icon } from './Icon'
import { ImportSheet } from './ImportSheet'
import { Avatar } from './Layout'
import { LinksPane } from './LinksPane'
import { SitesPane } from './Sites'
import { ZoneEditor } from './ZoneEditor'

/** Réglages › Comptes et réseaux : tout se connecte et se déconnecte ici. */
export function AccountsPane() {
  const nav = useNavigate()
  const acc = useAccount()
  const { order, keys } = useZone('nets')
  const nets = order.filter((k): k is Net => isNet(k) && keys.includes(k))
  const [imp, setImp] = useState(false)
  const [busy, setBusy] = useState(false)
  // `pushed` : « retour » ramène ici.
  const open = (to: string) => nav(to, { state: { pushed: true } })
  const check = async () => {
    setBusy(true)
    try {
      toast((await recheck()) ? 'Compte reconnu par YouTube' : 'Session fermée : reconnecte-toi')
    } catch (e) {
      toast((e as Error).message)
    }
    setBusy(false)
  }
  return (
    <div className="conns">
      <section>
        <h3>YouTube</h3>
        <GooglePane />
        {acc?.mode === 'web' && !acc.expired && (
          <div className="conn-acts">
            <button className="btn small" onClick={() => open('/library?tab=yt')}>
              Voir mon YouTube
            </button>
            <button className="btn ghost small" disabled={busy} onClick={() => void check()}>
              {busy ? 'Vérification…' : 'Vérifier la connexion'}
            </button>
          </div>
        )}
      </section>
      <section>
        <h3>Réseaux sociaux</h3>
        <ZoneEditor zone="nets" />
        {nets.map((n) => (
          <NetRow key={n} net={n} open={open} />
        ))}
      </section>
      <LinksPane />
      <SitesPane open={open} />
      <section>
        <h3>Spotify</h3>
        <div className="conn">
          <span className="conn-ico" style={{ background: '#1ed760', color: '#000' }}>
            <Icon name="music" size={20} />
          </span>
          <span className="sm-text">
            <strong>Spotify</strong>
            <small>Tes playlists et titres likés</small>
          </span>
          <button className="btn small" onClick={() => setImp(true)}>
            Récupérer
          </button>
        </div>
      </section>
      <p className="muted small-hint">Chaque connexion se fait sur le vrai site : Youfree ne lit pas tes mots de passe. Plusieurs comptes ? Touche ta photo en haut de l’écran, puis « Ajouter un compte ».</p>
      <ImportSheet open={imp} onClose={() => setImp(false)} />
    </div>
  )
}

function NetRow({ net, open }: { net: Net; open: (to: string) => void }) {
  const tk = useTikTok()
  const { name, color, path, login } = NETS[net]
  const [logged, setLogged] = useState(false)
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const read = () => Social.state({ net }).then((r) => setLogged(r.logged), () => setLogged(false))
  // Relu quand le compte TikTok change : la connexion se fait dans une fenêtre à part.
  useEffect(() => void read(), [net, tk]) // eslint-disable-line react-hooks/exhaustive-deps
  const me = net === 'tiktok' ? tk : null
  // Ces sites-là ne disent pas à l'appli si on y est connecté.
  const blind = !isAdapted(net)
  const on = !blind && (logged || !!me)
  const run = async (f: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    try {
      await f()
      await read()
    } catch (e) {
      toast((e as Error).message)
    }
    setBusy(false)
  }
  const connect = () => (net === 'tiktok' ? void run(connectTikTok) : open(`/social/${net}?p=${encodeURIComponent(new URL(login).pathname)}`))
  const leave = () => (sure ? (setSure(false), void run(async () => (await (net === 'tiktok' ? disconnectTikTok() : Social.logout({ net })), toast(`${name} : déconnecté`)))) : setSure(true))
  return (
    <div className="conn">
      {me?.avatar ? (
        <Avatar src={me.avatar} name={me.name} size={40} />
      ) : (
        <span className="conn-ico" style={{ background: color, color: '#fff' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={path} />
          </svg>
        </span>
      )}
      <span className="sm-text">
        <strong>{name}</strong>
        <small>{on ? (me?.name ?? 'Connecté') : blind ? 'Connexion sur le site' : 'Non connecté'}</small>
      </span>
      {(on || blind) && (
        <button className="link" disabled={busy} onClick={leave}>
          {sure ? 'Confirmer' : 'Déconnecter'}
        </button>
      )}
      <button className="btn small" disabled={busy} onClick={() => (on || blind ? open(net === 'tiktok' && me ? '/library?tab=tk' : `/social/${net}`) : connect())}>
        {busy ? '…' : on || blind ? 'Ouvrir' : 'Se connecter'}
      </button>
    </div>
  )
}

/** Page d'un compte pas encore connecté : la connexion se fait dans les réglages. */
export function GoConnect({ title, children }: { title: string; children: string }) {
  const nav = useNavigate()
  return (
    <div className="yt-connect">
      <h2>{title}</h2>
      <p className="muted">{children}</p>
      <button className="btn big" onClick={() => nav('/settings?pane=google', { state: { pushed: true } })}>
        Se connecter dans les réglages
      </button>
    </div>
  )
}
